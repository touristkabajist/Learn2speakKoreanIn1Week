// ABOUTME: 遗忘曲线复习路由：到期队列、四档评分提交与 SRS 状态推进。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import { isRecord, isReviewSubmit, type SkillDTO, type WordDTO } from '../contracts/domain';
import { addActivity, getTotalXp, nowIso, todayKey, type Db } from './db';
import { scheduleReview, type Rating } from './srs';
import { mapWord, recomputeAutoSkill } from './progress';

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

export function registerReviewRoute(app: WorkbenchServer): void {
  app.route('GET', '/api/review/queue', ({ database }) => {
    const db: Db = database;
    const today = todayKey();
    const rows = db.prepare('SELECT * FROM word WHERE due_date <= ? ORDER BY due_date ASC, id ASC LIMIT 20').all(today) as unknown[];
    return { words: rows.map(mapWord) as WordDTO[], today };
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
