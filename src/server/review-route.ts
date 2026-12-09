// ABOUTME: 遗忘曲线复习路由：到期/全量队列（低熟悉度优先）、四档评分提交与当日复习回看摘要。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import {
  isRecord,
  isReviewSubmit,
  normalizeReviewScope,
  type ReviewQueueDTO,
  type ReviewRoundEntryDTO,
  type ReviewRoundSummaryDTO,
  type SkillDTO,
  type WordDTO,
} from '../contracts/domain';
import { addActivity, getTotalXp, nowIso, todayKey, type Db } from './db';
import { scheduleReview, type Rating } from './srs';
import { mapWord, recomputeAutoSkill } from './progress';
import { filterDueWords, sortWordsByFamiliarity, summarizeReviewDay } from './review-queue';

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function registerReviewRoute(app: WorkbenchServer): void {
  app.route('GET', '/api/review/queue', ({ database, url }) => {
    const db: Db = database;
    const today = todayKey();
    const scope = normalizeReviewScope(url.searchParams.get('scope'));
    const rows = db.prepare('SELECT * FROM word ORDER BY id ASC').all() as unknown[];
    const allWords = rows.map(mapWord) as WordDTO[];
    const dueWords = filterDueWords(allWords, today);
    // 到期队列按到期时间优先（时间敏感），全量资产复习按熟悉程度从低到高排列。
    const words = scope === 'all'
      ? sortWordsByFamiliarity(allWords)
      : [...dueWords].sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.id - b.id));
    const payload: ReviewQueueDTO = {
      words,
      today,
      scope,
      total: allWords.length,
      dueCount: dueWords.length,
    };
    return payload;
  });

  app.route('GET', '/api/review/round-summary', ({ database, url }) => {
    const db: Db = database;
    const requested = url.searchParams.get('day') ?? todayKey();
    if (!DAY_KEY_PATTERN.test(requested)) throw invalid('日期格式不正确', 'REVIEW_DAY_INVALID');
    const rows = db.prepare(`
      SELECT rl.id AS log_id, rl.rating AS log_rating, rl.correct AS log_correct,
             rl.reviewed_at AS log_reviewed_at, w.*
      FROM review_log rl
      JOIN word w ON w.id = rl.word_id
      WHERE substr(rl.reviewed_at, 1, 10) = ?
      ORDER BY rl.reviewed_at ASC, rl.id ASC
    `).all(requested) as unknown[];

    const entries: ReviewRoundEntryDTO[] = rows.map(row => {
      const record = isRecord(row) ? row : {};
      return {
        word: mapWord(record) as WordDTO,
        rating: Number(record.log_rating ?? 0),
        correct: Number(record.log_correct ?? 0) === 1,
        reviewedAt: String(record.log_reviewed_at ?? ''),
      };
    });
    const summary = summarizeReviewDay(entries.map(entry => ({ rating: entry.rating, correct: entry.correct })));
    const payload: ReviewRoundSummaryDTO = { day: requested, entries, ...summary };
    return payload;
  });

  app.route('POST', '/api/review/submit', ({ body, database }) => {
    if (!isReviewSubmit(body)) throw invalid('复习评分格式不正确', 'REVIEW_INPUT_INVALID');
    const db: Db = database;
    const row = db.prepare('SELECT * FROM word WHERE id = ?').get(body.wordId);
    if (!row || !isRecord(row)) throw invalid('单词不存在', 'WORD_NOT_FOUND');

    const rating = Math.min(3, Math.max(0, Math.round(body.rating))) as Rating;
    const today = todayKey();
    const update = scheduleReview(
      {
        ease: Number(row.ease ?? 2.5),
        intervalDays: Number(row.interval_days ?? 0),
        reps: Number(row.reps ?? 0),
        lapses: Number(row.lapses ?? 0),
      },
      rating,
      today,
    );

    db.prepare(`
      UPDATE word
      SET ease = ?, interval_days = ?, reps = ?, lapses = ?, due_date = ?, mastery = ?, last_reviewed_at = ?
      WHERE id = ?
    `).run(
      update.ease,
      update.intervalDays,
      update.reps,
      update.lapses,
      update.dueDate,
      update.mastery,
      nowIso(),
      body.wordId,
    );
    db.prepare('INSERT INTO review_log(word_id, rating, correct, reviewed_at) VALUES (?, ?, ?, ?)')
      .run(body.wordId, rating, update.correct ? 1 : 0, nowIso());

    const xpGain = rating === 0 ? 4 : 10;
    addActivity(db, today, 'xp', xpGain);
    addActivity(db, today, 'reviews', 1);
    const updated = db.prepare('SELECT * FROM word WHERE id = ?').get(body.wordId);
    const skill: SkillDTO = recomputeAutoSkill(db);
    return { word: mapWord(updated) as WordDTO, xpGain, correct: update.correct, totalXp: getTotalXp(db), skill };
  });
}
