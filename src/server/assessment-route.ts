// ABOUTME: 测评与统计路由：四维镭射数据、TOPIK 等级、每周主动测评（含听力 TTS）、单词本与游戏化统计。

import type { WorkbenchResources } from '../../sdk/resources.mjs';
import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import {
  clampScore,
  isRecord,
  isTestSubmit,
  normalizeAnswer,
  type Dimension,
  type Mastery,
  type SkillDTO,
  type TestDTO,
  type TestQuestionDTO,
} from '../contracts/domain';
import {
  addActivity,
  ensureKoreanSkill,
  getJsonSetting,
  getSettings,
  getTotalXp,
  listSkills,
  mapSkill,
  nowIso,
  setSetting,
  todayKey,
  type Db,
} from './db';
import { buildLessonContext } from './lesson-route';
import { generateWeeklyTest, resolveModelId } from './llm-service';
import { createTokenLedger } from './token-ledger';
import { buildSkillTrend, buildStats, listWords, topikLevel } from './progress';
import { synthesizeListeningAudio } from './speech-service';

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

interface ActiveTest {
  at: string;
  questions: TestQuestionDTO[];
  model: string;
  fallback: boolean;
}

const DIMENSIONS: readonly Dimension[] = ['listening', 'reading', 'writing', 'speaking'];

// 主动测评权重 0.35：单次小测不主导能力分，历史积累占 65%，降低随机波动。
function blendScore(previous: number, pct: number): number {
  return clampScore(Math.round(previous * 0.65 + pct * 100 * 0.35));
}

export function registerAssessmentRoute(app: WorkbenchServer, resources: WorkbenchResources): void {
  app.route('GET', '/api/assessment', ({ database }) => {
    const db: Db = database;
    ensureKoreanSkill(db);
    const koreanRow = db.prepare('SELECT * FROM language_skill WHERE lang_code = ?').get('ko');
    const koreanSkill = koreanRow ? mapSkill(koreanRow) : ensureKoreanSkill(db);
    const testRows = db.prepare('SELECT id, taken_at, question_count, correct_count, model FROM test_record ORDER BY taken_at DESC LIMIT 20').all() as unknown[];
    return {
      skills: listSkills(db),
      topik: topikLevel(db),
      trend: buildSkillTrend(db, koreanSkill),
      tests: testRows.map(row => {
        const record = isRecord(row) ? row : {};
        return {
          id: Number(record.id ?? 0),
          takenAt: String(record.taken_at ?? ''),
          questionCount: Number(record.question_count ?? 0),
          correctCount: Number(record.correct_count ?? 0),
          model: String(record.model ?? ''),
        };
      }),
    };
  });

  app.route('GET', '/api/stats', ({ database }) => {
    const db: Db = database;
    const lastTestAt = getJsonSetting<string | null>(db, 'last_test_at', null);
    return buildStats(db, lastTestAt);
  });

  app.route('GET', '/api/words', ({ database, url }) => {
    const db: Db = database;
    const requested = url.searchParams.get('mastery');
    const mastery: Mastery | null = requested === 'new' || requested === 'learning' || requested === 'mastered' ? requested : null;
    return { words: listWords(db, mastery) };
  });

  app.route('POST', '/api/test/start', async ({ database, host }) => {
    const db: Db = database;
    const settings = getSettings(db);
    const { modelId } = await resolveModelId(host, settings.modelId);
    const ctx = buildLessonContext(db);
    const termRows = db.prepare('SELECT term FROM word ORDER BY created_at DESC, id DESC LIMIT 24').all() as unknown[];
    const recentTerms = termRows.map(row => (isRecord(row) ? String(row.term ?? '') : '')).filter(Boolean);
    const topicRows = db.prepare('SELECT topic FROM daily_lesson ORDER BY lesson_date DESC LIMIT 5').all() as unknown[];
    const recentTopics = topicRows.map(row => (isRecord(row) ? String(row.topic ?? '') : '')).filter(Boolean);
    const test: TestDTO = await generateWeeklyTest(host, modelId, ctx, recentTerms, recentTopics, createTokenLedger(db));
    // 听力题 TTS：语音模型不可用时逐题降级为 audioPath=null，不阻断测评。
    await synthesizeListeningAudio(host, resources, test.questions);
    const active: ActiveTest = { at: nowIso(), questions: test.questions, model: test.model, fallback: test.fallback };
    setSetting(db, 'active_test', active);
    return test;
  });

  app.route('POST', '/api/test/submit', ({ body, database }) => {
    if (!isTestSubmit(body)) throw invalid('测评答案格式不正确', 'TEST_INPUT_INVALID');
    const db: Db = database;
    const active = getJsonSetting<ActiveTest | null>(db, 'active_test', null);
    if (!active || !Array.isArray(active.questions) || active.questions.length === 0) {
      throw invalid('没有进行中的周测，请先开始测评', 'TEST_NOT_STARTED');
    }

    const answers = new Map(body.answers.map(item => [item.questionId, item.answer]));
    const details = active.questions.map(question => {
      const given = answers.get(question.id) ?? '';
      const correct = normalizeAnswer(given) === normalizeAnswer(question.answer);
      return { id: question.id, dimension: question.dimension, correct, given, answer: question.answer };
    });

    const dimensions = DIMENSIONS.map(dimension => {
      const items = details.filter(item => item.dimension === dimension);
      const correctCount = items.filter(item => item.correct).length;
      return {
        dimension,
        correct: correctCount,
        total: items.length,
        pct: items.length === 0 ? 0 : correctCount / items.length,
      };
    });

    const koreanRow = db.prepare('SELECT * FROM language_skill WHERE lang_code = ?').get('ko');
    const current = koreanRow ? mapSkill(koreanRow) : ensureKoreanSkill(db);
    const pctOf = (dimension: Dimension): number => dimensions.find(item => item.dimension === dimension)?.pct ?? 0;
    const updated: SkillDTO = {
      ...current,
      listening: blendScore(current.listening, pctOf('listening')),
      reading: blendScore(current.reading, pctOf('reading')),
      writing: blendScore(current.writing, pctOf('writing')),
      speaking: blendScore(current.speaking, pctOf('speaking')),
      source: 'test',
      updatedAt: nowIso(),
    };
    db.prepare(`
      INSERT INTO language_skill(lang_code, label, listening, reading, writing, speaking, source, updated_at)
      VALUES ('ko', ?, ?, ?, ?, ?, 'test', ?)
      ON CONFLICT(lang_code) DO UPDATE SET
        label = excluded.label, listening = excluded.listening, reading = excluded.reading,
        writing = excluded.writing, speaking = excluded.speaking, source = 'test', updated_at = excluded.updated_at
    `).run(updated.label, updated.listening, updated.reading, updated.writing, updated.speaking, updated.updatedAt);

    const correctTotal = details.filter(item => item.correct).length;
    const xpGain = 60 + correctTotal * 15;
    const stamp = nowIso();
    db.prepare(`
      INSERT INTO test_record(kind, taken_at, question_count, correct_count, result_json, xp_earned, model, request_id)
      VALUES ('weekly', ?, ?, ?, ?, ?, ?, '')
    `).run(stamp, details.length, correctTotal, JSON.stringify({ dimensions, details }), xpGain, active.model);
    addActivity(db, todayKey(), 'xp', xpGain);
    addActivity(db, todayKey(), 'tests', 1);
    setSetting(db, 'last_test_at', stamp);
    setSetting(db, 'active_test', null);
    return { correct: correctTotal, total: details.length, dimensions, skill: updated, xpGain, totalXp: getTotalXp(db) };
  });
}
