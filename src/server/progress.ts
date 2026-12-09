// ABOUTME: 游戏化进度引擎：单词映射、自动四维评分、TOPIK 等级、XP/连续打卡/徽章统计。

import type { Db } from './db';
import { addDaysKey, levelFromXp } from './srs';
import { getActivityCalendar, getStreak, getTotalXp, nowIso, todayKey } from './db';
import { isRecord, parseExamples, type Mastery, type SkillDTO, type SkillTrendDTO, type StatsDTO, type TopikLevelDTO, type WordDTO } from '../contracts/domain';
import { blendScore, computeMastery, computeRawScores, parseTrendPoints } from './assessment-math';

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function integer(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'bigint') return Number(value);
  return fallback;
}

export function mapWord(row: unknown): WordDTO {
  const record = isRecord(row) ? row : {};
  const mastery = text(record.mastery, 'new');
  return {
    id: integer(record.id),
    term: text(record.term),
    romanization: text(record.romanization),
    origin: text(record.origin),
    explanation: text(record.explanation),
    examples: parseExamples(parseJsonUnknown(record.examples_json)),
    mastery: mastery === 'learning' || mastery === 'mastered' ? mastery : 'new',
    dueDate: text(record.due_date),
    reps: integer(record.reps),
    intervalDays: integer(record.interval_days),
  };
}

function parseJsonUnknown(value: unknown): unknown {
  if (typeof value !== 'string') return [];
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

export function listWords(db: Db, masteryFilter: Mastery | null): WordDTO[] {
  const rows = masteryFilter
    ? db.prepare('SELECT * FROM word WHERE mastery = ? ORDER BY created_at DESC, id DESC').all(masteryFilter) as unknown[]
    : db.prepare('SELECT * FROM word ORDER BY created_at DESC, id DESC').all() as unknown[];
  return rows.map(mapWord);
}

export function countByMastery(db: Db): Record<Mastery, number> {
  const rows = db.prepare('SELECT mastery, COUNT(*) AS total FROM word GROUP BY mastery').all() as unknown[];
  const result: Record<Mastery, number> = { new: 0, learning: 0, mastered: 0 };
  for (const row of rows) {
    const record = isRecord(row) ? row : {};
    const key = text(record.mastery);
    if (key === 'new' || key === 'learning' || key === 'mastered') {
      result[key] = integer(record.total);
    }
  }
  return result;
}

export function reviewDueCount(db: Db, today: string): number {
  const row = db.prepare('SELECT COUNT(*) AS total FROM word WHERE due_date <= ?').get(today);
  return integer(isRecord(row) ? row.total : 0);
}

/** 系统自动评分：依据课程完成、挖空正确率、复习量、测评、练习对话与连续打卡平滑更新韩语四维分。 */
export function recomputeAutoSkill(db: Db): SkillDTO {
  const today = todayKey();
  const completedRow = db.prepare('SELECT COUNT(*) AS total FROM daily_lesson WHERE completed_at IS NOT NULL').get();
  const lessonsCompleted = integer(isRecord(completedRow) ? completedRow.total : 0);

  const clozeRows = db.prepare('SELECT cloze_correct, cloze_total FROM daily_lesson WHERE cloze_total > 0').all() as unknown[];
  let clozeAcc = 0;
  if (clozeRows.length > 0) {
    const sum = clozeRows.reduce<number>((acc, row) => {
      const record = isRecord(row) ? row : {};
      return acc + integer(record.cloze_correct) / Math.max(1, integer(record.cloze_total));
    }, 0);
    clozeAcc = sum / clozeRows.length;
  }

  const reviewRow = db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(correct), 0) AS correct FROM review_log').get();
  const reviews = integer(isRecord(reviewRow) ? reviewRow.total : 0);
  const testRow = db.prepare('SELECT COUNT(*) AS total FROM test_record').get();
  const tests = integer(isRecord(testRow) ? testRow.total : 0);
  // 练习模块（韩语导师聊天/语音/附件）的用户输出轮次，纳入自动评分，覆盖全部学习活动。
  const practiceRow = db.prepare("SELECT COUNT(*) AS total FROM practice_message WHERE role = 'user'").get();
  const practiceTurns = integer(isRecord(practiceRow) ? practiceRow.total : 0);
  const streak = getStreak(db, today);
  const counts = countByMastery(db);
  const touchedWords = counts.learning + counts.mastered;

  const raw = computeRawScores({
    lessonsCompleted,
    touchedWords,
    clozeAccuracy: clozeAcc,
    reviews,
    tests,
    practiceTurns,
    streak,
  });

  const existing = db.prepare('SELECT * FROM language_skill WHERE lang_code = ?').get('ko');
  const previous = existing
    ? ((): SkillDTO => {
        const record = isRecord(existing) ? existing : {};
        return {
          langCode: 'ko',
          label: text(record.label, '한국어 / Korean'),
          listening: integer(record.listening, 10),
          reading: integer(record.reading, 10),
          writing: integer(record.writing, 8),
          speaking: integer(record.speaking, 8),
          source: 'auto',
          updatedAt: nowIso(),
        };
      })()
    : { langCode: 'ko', label: '한국어 / Korean', listening: 10, reading: 10, writing: 8, speaking: 8, source: 'auto', updatedAt: nowIso() };

  const updated: SkillDTO = {
    ...previous,
    listening: blendScore(previous.listening, raw.listening, 0.4),
    reading: blendScore(previous.reading, raw.reading, 0.4),
    writing: blendScore(previous.writing, raw.writing, 0.4),
    speaking: blendScore(previous.speaking, raw.speaking, 0.4),
    source: 'auto',
    updatedAt: nowIso(),
  };
  db.prepare(`
    INSERT INTO language_skill(lang_code, label, listening, reading, writing, speaking, source, updated_at)
    VALUES ('ko', ?, ?, ?, ?, ?, 'auto', ?)
    ON CONFLICT(lang_code) DO UPDATE SET
      label = excluded.label, listening = excluded.listening, reading = excluded.reading,
      writing = excluded.writing, speaking = excluded.speaking, source = 'auto', updated_at = excluded.updated_at
  `).run(updated.label, updated.listening, updated.reading, updated.writing, updated.speaking, updated.updatedAt);
  return updated;
}

const TOPIK_BANDS: Array<{ min: number; max: number; code: string; name: string }> = [
  { min: 0, max: 1500, code: 'pre-topik', name: '入门预备（TOPIK 1 以下）' },
  { min: 1500, max: 4000, code: 'topik-1-2', name: '初级 TOPIK 1–2（约 1,500–3,000 词）' },
  { min: 4000, max: 8000, code: 'topik-3-4', name: '中级 TOPIK 3–4（约 4,000–6,000 词）' },
  { min: 8000, max: 20000, code: 'topik-5-6', name: '高级 TOPIK 5–6（约 8,000–12,000 词）' },
  { min: 20000, max: Number.POSITIVE_INFINITY, code: 'near-native', name: '接近母语/专业水平（20,000+ 词综合掌握）' },
];

export function topikLevel(db: Db): TopikLevelDTO {
  const counts = countByMastery(db);
  const wordCount = counts.new + counts.learning + counts.mastered;
  const mastery = computeMastery(counts);
  const band = TOPIK_BANDS.find(item => wordCount >= item.min && wordCount < item.max) ?? TOPIK_BANDS[0];
  const span = Number.isFinite(band.max) ? band.max - band.min : null;
  return {
    band: band.code,
    bandName: band.name,
    wordCount,
    rangeMin: band.min,
    rangeMax: Number.isFinite(band.max) ? band.max : 0,
    nextThreshold: span === null ? null : band.max,
    progress: span === null ? 1 : Math.min(1, Math.max(0, (wordCount - band.min) / span)),
    newWords: counts.new,
    learningWords: counts.learning,
    masteredWords: counts.mastered,
    effectiveWords: mastery.effectiveWords,
    masteryRate: mastery.masteryRate,
  };
}

export function buildSkillTrend(db: Db, current: SkillDTO): SkillTrendDTO {
  const rows = db.prepare('SELECT taken_at, correct_count, question_count, result_json FROM test_record ORDER BY taken_at ASC LIMIT 20').all() as unknown[];
  return { points: parseTrendPoints(rows), current };
}

const BADGE_IDS = ['first_lesson', 'streak_3', 'streak_7', 'words_10', 'words_50', 'first_test', 'xp_500'] as const;

export function buildStats(db: Db, lastTestAt: string | null): StatsDTO {
  const today = todayKey();
  const xp = getTotalXp(db);
  const { level, progress } = levelFromXp(xp);
  const streak = getStreak(db, today);
  const counts = countByMastery(db);
  const lessonRow = db.prepare('SELECT COUNT(*) AS total FROM daily_lesson WHERE completed_at IS NOT NULL').get();
  const lessonsDone = integer(isRecord(lessonRow) ? lessonRow.total : 0);
  const testRow = db.prepare('SELECT COUNT(*) AS total FROM test_record').get();
  const testsDone = integer(isRecord(testRow) ? testRow.total : 0);
  const activeDaysRow = db.prepare('SELECT COUNT(*) AS total FROM activity_day WHERE xp > 0').get();
  const daysActive = integer(isRecord(activeDaysRow) ? activeDaysRow.total : 0);
  const weeklyTestDue = !lastTestAt || addDaysKey(lastTestAt.slice(0, 10), 7) <= today;
  const badgeState: Record<string, boolean> = {
    first_lesson: lessonsDone > 0,
    streak_3: streak >= 3,
    streak_7: streak >= 7,
    words_10: counts.mastered >= 10,
    words_50: counts.mastered >= 50,
    first_test: testsDone > 0,
    xp_500: xp >= 500,
  };
  return {
    xp,
    level,
    levelProgress: progress,
    streak,
    daysActive,
    wordsNew: counts.new,
    wordsLearning: counts.learning,
    wordsMastered: counts.mastered,
    reviewDue: reviewDueCount(db, today),
    weeklyTestDue,
    lastTestAt,
    calendar: getActivityCalendar(db, today, 35),
    badges: BADGE_IDS.map(id => ({ id, earned: badgeState[id] })),
  };
}
