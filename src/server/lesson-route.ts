// ABOUTME: 每日课程路由：登录后实时生成当天挖空课程、重新生成、挖空评分与结课。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import {
  isLessonCompletion,
  isRecord,
  normalizeAnswer,
  type ClozeItemDTO,
  type LessonDTO,
  type SkillDTO,
  type WordDTO,
} from '../contracts/domain';
import { addActivity, ensureKoreanSkill, getSettings, getTotalXp, listSkills, nowIso, todayKey, type Db } from './db';
import { generateLesson, resolveModelId, type GeneratedLesson, type LessonContext } from './llm-service';
import { mapWord, recomputeAutoSkill } from './progress';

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

export function buildLessonContext(db: Db): LessonContext {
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
  };
}

function persistGeneratedLesson(db: Db, generated: GeneratedLesson, today: string): number {
  const stamp = nowIso();
  const result = db.prepare(`
    INSERT INTO daily_lesson(lesson_date, topic, source_style, passage, cloze_json, status, model, request_id, error_code, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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

async function createTodayLesson(db: Db, host: WorkbenchServer['host']): Promise<LessonDTO> {
  const today = todayKey();
  const settings = getSettings(db);
  const { modelId } = await resolveModelId(host, settings.modelId);
  const generated = await generateLesson(host, modelId, buildLessonContext(db));
  const lessonId = persistGeneratedLesson(db, generated, today);
  const row = db.prepare('SELECT * FROM daily_lesson WHERE id = ?').get(lessonId);
  return mapLesson(db, row);
}

export function registerLessonRoute(app: WorkbenchServer): void {
  app.route('GET', '/api/lesson/today', async ({ database, host }) => {
    const db: Db = database;
    const today = todayKey();
    const existing = db.prepare('SELECT * FROM daily_lesson WHERE lesson_date = ?').get(today);
    if (existing) return mapLesson(db, existing);
    return createTodayLesson(db, host);
  });

  app.route('POST', '/api/lesson/regenerate', async ({ database, host }) => {
    const db: Db = database;
    const today = todayKey();
    const existing = db.prepare('SELECT * FROM daily_lesson WHERE lesson_date = ?').get(today);
    if (existing && isRecord(existing) && existing.completed_at !== null && existing.completed_at !== undefined) {
      throw invalid('今天的课程已完成，不能重新生成', 'LESSON_ALREADY_COMPLETED');
    }
    if (existing) {
      const id = Number(isRecord(existing) ? existing.id : 0);
      db.prepare('DELETE FROM daily_lesson WHERE id = ?').run(id);
    }
    return createTodayLesson(db, host);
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
