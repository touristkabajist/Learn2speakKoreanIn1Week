// ABOUTME: 复习队列纯逻辑：熟悉度优先级排序与当日复习回看聚合，不访问数据库或 Host，可独立单测。

import type { Mastery, ReviewRoundEntryDTO, WordDTO } from '../contracts/domain';

/** 熟悉度排名：未学最优先，学习中次之，已掌握最后；同级按重复次数少、到期早、id 小依次兜底。 */
const MASTERY_RANK: Record<Mastery, number> = {
  new: 0,
  learning: 1,
  mastered: 2,
};

function compareWords(a: WordDTO, b: WordDTO): number {
  const rankDiff = MASTERY_RANK[a.mastery] - MASTERY_RANK[b.mastery];
  if (rankDiff !== 0) return rankDiff;
  if (a.reps !== b.reps) return a.reps - b.reps;
  if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
  return a.id - b.id;
}

/** 资产库全量复习排序：熟悉程度低的单词优先，保证薄弱词条先出现。 */
export function sortWordsByFamiliarity(words: WordDTO[]): WordDTO[] {
  return [...words].sort(compareWords);
}

/** 到期过滤：dueDate 为 YYYY-MM-DD 键，字典序比较与日期顺序一致。 */
export function filterDueWords(words: WordDTO[], today: string): WordDTO[] {
  return words.filter(word => word.dueDate <= today);
}

/** 当日复习回看聚合：总条数、答对数与四档评分计数（下标 0-3 = again/hard/good/easy）。 */
export function summarizeReviewDay(entries: Array<Pick<ReviewRoundEntryDTO, 'rating' | 'correct'>>): {
  total: number;
  correct: number;
  byRating: number[];
} {
  const byRating = [0, 0, 0, 0];
  let correct = 0;
  for (const entry of entries) {
    const index = Math.min(3, Math.max(0, Math.round(entry.rating)));
    byRating[index] += 1;
    if (entry.correct) correct += 1;
  }
  return { total: entries.length, correct, byRating };
}
