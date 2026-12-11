// ABOUTME: 每日课程路由：当天挖空课程生成、归档式重新生成（旧版本快照入历史表）、当日历史回看、挖空评分与结课。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import {
  isLessonCompletion,
  isLessonRegenerateInput,
  isRecord,
  normalizeAnswer,
  type ClozeItemDTO,
  type LessonDTO,
  type LessonHistoryDTO,
  type LessonHistoryEntryDTO,
  type LessonHistoryWordDTO,
  type SkillDTO,
  type WordDTO,
} from '../contracts/domain';
import { addActivity, ensureKoreanSkill, getSettings, getTotalXp, listSkills, nowIso, todayKey, type Db } from './db';
import { generateLesson, resolveModelId, type GeneratedLesson, type LessonContext } from './llm-service';
import { createTokenLedger } from './token-ledger';
import { mapWord, recomputeAutoSkill } from './progress';

const USER_REQUEST_MAX = 500;

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

function parseJsonArray(value: unknown): unknown[] {
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapCloze(value: unknown): ClozeItemDTO[] {
  return parseJsonArray(value).flatMap(item => {
    if (!isRecord(item)) return [];
    const blankId = typeof item.blankId === 'string' ? item.blankId : '';
    const sentence = typeof item.sentence === 'string' ? item.sentence : '';
    const answer = typeof item.answer === 'string' ? item.answer : '';
    const hint = typeof item.hint === 'string' ? item.hint : '';
    return blankId && sentence && answer ? [{ blankId, sentence, answer, hint }] : [];
  });
}

export function mapLesson(db: Db, row: unknown): LessonDTO {
  const record = isRecord(row) ? row : {};
  const id = Number(record.id ?? 0);
  const status = record.status === 'fallback' || record.status === 'failed' ? record.status : 'ready';
  const wordRows = db.prepare('SELECT * FROM word WHERE lesson_id = ? ORDER BY id ASC').all(id) as unknown[];
  return {
    id,
    lessonDate: String(record.lesson_date ?? ''),
    topic: String(record.topic ?? ''),
    sourceStyle: String(record.source_style ?? ''),
    passage: String(record.passage ?? ''),
    cloze: mapCloze(record.cloze_json),
    words: wordRows.map(mapWord) as WordDTO[],
    status,
    model: String(record.model ?? ''),
    errorCode: String(record.error_code ?? ''),
    completed: record.completed_at !== null && record.completed_at !== undefined,
    xpEarned: Number(record.xp_earned ?? 0),
    clozeCorrect: Number(record.cloze_correct ?? 0),
    clozeTotal: Number(record.cloze_total ?? 0),
    createdAt: String(record.created_at ?? ''),
  };
}

/** 解析 words_json 快照；结构不合法或空数组返回 []，由调用方回退到 word 表 JOIN。 */
function parseHistoryWords(value: unknown): LessonHistoryWordDTO[] {
  if (typeof value !== 'string' || value.length === 0) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap(item => {
      if (!isRecord(item) || typeof item.term !== 'string' || item.term.length === 0) return [];
      const examples = Array.isArray(item.examples)
        ? item.examples.flatMap(example => {
            if (!isRecord(example)) return [];
            const korean = typeof example.korean === 'string' ? example.korean : '';
            const translation = typeof example.translation === 'string' ? example.translation : '';
            const note = typeof example.note === 'string' ? example.note : '';
            return korean ? [{ korean, translation, note }] : [];
          })
        : [];
      return [{
        term: item.term,
        romanization: typeof item.romanization === 'string' ? item.romanization : '',
        origin: typeof item.origin === 'string' ? item.origin : '',
        explanation: typeof item.explanation === 'string' ? item.explanation : '',
        examples,
      }];
    });
  } catch {
    return [];
  }
}

/** 旧版本数据（words_json 为空）的回退：从 SRS word 表还原词条快照并剥离调度字段。 */
function snapshotWordsFromDb(db: Db, lessonId: number): LessonHistoryWordDTO[] {
  const rows = db.prepare('SELECT * FROM word WHERE lesson_id = ? ORDER BY id ASC').all(lessonId) as unknown[];
  return rows.map(row => {
    const word = mapWord(row) as WordDTO;
    return {
      term: word.term,
      romanization: word.romanization,
      origin: word.origin,
      explanation: word.explanation,
      examples: word.examples,
    };
  });
}

function historyWordsOf(db: Db, record: Record<string, unknown>): LessonHistoryWordDTO[] {
  const snapshot = parseHistoryWords(record.words_json);
  if (snapshot.length > 0) return snapshot;
  const id = Number(record.id ?? 0);
  return id > 0 ? snapshotWordsFromDb(db, id) : [];
}

function mapHistoryEntry(db: Db, row: unknown, isActive: boolean): LessonHistoryEntryDTO {
  const record = isRecord(row) ? row : {};
  const id = Number(record.id ?? 0);
  const status = record.status === 'fallback' || record.status === 'failed' ? record.status : 'ready';
  return {
    key: `${isActive ? 'active' : 'history'}:${id}`,
    id,
    lessonDate: String(record.lesson_date ?? ''),
    topic: String(record.topic ?? ''),
    sourceStyle: String(record.source_style ?? ''),
    passage: String(record.passage ?? ''),
    cloze: mapCloze(record.cloze_json),
    words: historyWordsOf(db, record),
    status,
    model: String(record.model ?? ''),
    errorCode: String(record.error_code ?? ''),
    completed: isActive && record.completed_at !== null && record.completed_at !== undefined,
    createdAt: String(record.created_at ?? ''),
    isActive,
    userRequest: String(record.user_request ?? ''),
  };
}

export function buildLessonContext(db: Db, userRequest?: string): LessonContext {
  const today = todayKey();
  const korean = ensureKoreanSkill(db);
  const settings = getSettings(db);
  const profileRow = db.prepare('SELECT * FROM profile WHERE id = 1').get();
  const profile = isRecord(profileRow) ? profileRow : {};
  const nativeLabel = typeof profile.native_label === 'string' && profile.native_label.length > 0 ? profile.native_label : '中文';
  const knownLanguages = listSkills(db)
    .filter(skill => skill.langCode !== 'ko')
    .map(skill => skill.label);
  const topicRows = db.prepare('SELECT topic FROM daily_lesson ORDER BY lesson_date DESC LIMIT 7').all() as unknown[];
  const pastTopics = topicRows.map(row => (isRecord(row) ? String(row.topic ?? '') : '')).filter(Boolean);
  return {
    today,
    nativeLabel,
    knownLanguages,
    korean,
    corpusSources: settings.corpusSources,
    corpusNote: settings.corpusNote,
    pastTopics,
    userRequest: userRequest || undefined,
  };
}

function persistGeneratedLesson(db: Db, generated: GeneratedLesson, today: string, userRequest: string): number {
  const stamp = nowIso();
  const result = db.prepare(`
    INSERT INTO daily_lesson(lesson_date, topic, source_style, passage, cloze_json, status, model, request_id, error_code, words_json, user_request, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    today,
    generated.topic,
    generated.sourceStyle,
    generated.passage,
    JSON.stringify(generated.cloze),
    generated.status,
    generated.model,
    generated.requestId,
    generated.errorCode,
    JSON.stringify(generated.words),
    userRequest,
    stamp,
  );
  const lessonId = Number(result.lastInsertRowid);
  for (const word of generated.words) {
    db.prepare(`
      INSERT INTO word(lesson_id, term, romanization, origin, explanation, examples_json, due_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(term) DO UPDATE SET
        lesson_id = excluded.lesson_id,
        romanization = excluded.romanization,
        origin = excluded.origin,
        explanation = excluded.explanation,
        examples_json = excluded.examples_json
    `).run(
      lessonId,
      word.term,
      word.romanization,
      word.origin,
      word.explanation,
      JSON.stringify(word.examples),
      today,
      stamp,
    );
  }
  return lessonId;
}

async function createTodayLesson(db: Db, host: WorkbenchServer['host'], userRequest?: string): Promise<LessonDTO> {
  const today = todayKey();
  const settings = getSettings(db);
  const { modelId } = await resolveModelId(host, settings.modelId);
  const generated = await generateLesson(host, modelId, buildLessonContext(db, userRequest), createTokenLedger(db));
  const lessonId = persistGeneratedLesson(db, generated, today, userRequest ?? '');
  const row = db.prepare('SELECT * FROM daily_lesson WHERE id = ?').get(lessonId);
  return mapLesson(db, row);
}

/** 重新生成前把当前活跃课程整行快照归档；words_json 缺失时从 word 表还原，保证历史自包含。 */
function archiveActiveLesson(db: Db, row: unknown): void {
  const record = isRecord(row) ? row : {};
  const id = Number(record.id ?? 0);
  const rawWordsJson = typeof record.words_json === 'string' ? record.words_json : '';
  const wordsJson = rawWordsJson && rawWordsJson !== '[]'
    ? rawWordsJson
    : JSON.stringify(snapshotWordsFromDb(db, id));
  db.prepare(`
    INSERT INTO daily_lesson_history(
      lesson_date, topic, source_style, passage, cloze_json, words_json,
      status, model, request_id, error_code, user_request, archived_at, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    String(record.lesson_date ?? ''),
    String(record.topic ?? ''),
    String(record.source_style ?? ''),
    String(record.passage ?? ''),
    String(record.cloze_json ?? '[]'),
    wordsJson,
    String(record.status ?? 'ready'),
    String(record.model ?? ''),
    String(record.request_id ?? ''),
    String(record.error_code ?? ''),
    String(record.user_request ?? ''),
    nowIso(),
    String(record.created_at ?? nowIso()),
  );
}

export function registerLessonRoute(app: WorkbenchServer): void {
  app.route('GET', '/api/lesson/today', async ({ database, host }) => {
    const db: Db = database;
    const today = todayKey();
    const existing = db.prepare('SELECT * FROM daily_lesson WHERE lesson_date = ?').get(today);
    if (existing) return mapLesson(db, existing);
    return createTodayLesson(db, host);
  });

  // 归档式重新生成：当前课程快照进 daily_lesson_history 后再生成新版本，历史可回看、不破坏 SRS 词表。
  app.route('POST', '/api/lesson/regenerate', async ({ body, database, host }) => {
    if (!isLessonRegenerateInput(body)) throw invalid('重新生成请求字段类型不正确', 'LESSON_INPUT_INVALID');
    const wish = (typeof body.userRequest === 'string' ? body.userRequest : '').trim().slice(0, USER_REQUEST_MAX);
    const db: Db = database;
    const today = todayKey();
    const existing = db.prepare('SELECT * FROM daily_lesson WHERE lesson_date = ?').get(today);
    if (existing && isRecord(existing) && existing.completed_at !== null && existing.completed_at !== undefined) {
      throw invalid('今天的课程已完成，不能重新生成', 'LESSON_ALREADY_COMPLETED');
    }
    if (existing) {
      archiveActiveLesson(db, existing);
      const id = Number(isRecord(existing) ? existing.id : 0);
      db.prepare('DELETE FROM daily_lesson WHERE id = ?').run(id);
    }
    return createTodayLesson(db, host, wish || undefined);
  });

  // 当日课程历史：归档版本按生成顺序在前，活跃课程始终在最后。
  app.route('GET', '/api/lesson/history', ({ database }) => {
    const db: Db = database;
    const today = todayKey();
    const archivedRows = db.prepare('SELECT * FROM daily_lesson_history WHERE lesson_date = ? ORDER BY id ASC').all(today) as unknown[];
    const activeRow = db.prepare('SELECT * FROM daily_lesson WHERE lesson_date = ?').get(today);
    const lessons: LessonHistoryEntryDTO[] = archivedRows.map(row => mapHistoryEntry(db, row, false));
    if (activeRow) lessons.push(mapHistoryEntry(db, activeRow, true));
    const dto: LessonHistoryDTO = { lessons };
    return dto;
  });

  app.route('POST', '/api/lesson/complete', async ({ body, database }) => {
    if (!isLessonCompletion(body)) throw invalid('挖空答案格式不正确', 'LESSON_INPUT_INVALID');
    const db: Db = database;
    const today = todayKey();
    const row = db.prepare('SELECT * FROM daily_lesson WHERE lesson_date = ?').get(today);
    if (!row) throw invalid('今天还没有可完成的课程', 'LESSON_NOT_FOUND');
    const lesson = mapLesson(db, row);
    if (lesson.completed) {
      return { idempotent: true, xpGain: 0, correct: lesson.clozeCorrect, total: lesson.clozeTotal, totalXp: getTotalXp(db) };
    }

    const answers = new Map(body.clozeAnswers.map(item => [item.blankId, item.answer]));
    let correct = 0;
    for (const item of lesson.cloze) {
      const submitted = answers.get(item.blankId) ?? '';
      if (normalizeAnswer(submitted) === normalizeAnswer(item.answer)) correct += 1;
    }
    const total = lesson.cloze.length;
    const xpGain = 40 + correct * 8;
    const stamp = nowIso();
    db.prepare(`
      UPDATE daily_lesson
      SET completed_at = ?, cloze_correct = ?, cloze_total = ?, xp_earned = ?
      WHERE id = ?
    `).run(stamp, correct, total, xpGain, lesson.id);
    addActivity(db, today, 'xp', xpGain);
    addActivity(db, today, 'lessons', 1);
    const skill: SkillDTO = recomputeAutoSkill(db);
    return { idempotent: false, xpGain, correct, total, totalXp: getTotalXp(db), skill };
  });
}
