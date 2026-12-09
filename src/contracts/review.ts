// ABOUTME: 复习模块契约：到期/全量队列 DTO、当日回看摘要与输入校验；WordDTO 仅类型引用，无运行时循环依赖。

import type { WordDTO } from './domain';
import { isRecord } from './primitives.ts';

export interface ReviewSubmitDTO {
  wordId: number;
  rating: number;
}

/** 复习范围：due=遗忘曲线到期队列，all=资产库全部词条（低熟悉度优先）。 */
export type ReviewScope = 'due' | 'all';

export interface ReviewQueueDTO {
  words: WordDTO[];
  today: string;
  scope: ReviewScope;
  /** 资产库词条总数。 */
  total: number;
  /** 当日到期词条数。 */
  dueCount: number;
}

export interface ReviewRoundEntryDTO {
  word: WordDTO;
  rating: number;
  correct: boolean;
  reviewedAt: string;
}

export interface ReviewRoundSummaryDTO {
  day: string;
  entries: ReviewRoundEntryDTO[];
  total: number;
  correct: number;
  /** 四档评分计数，下标 0-3 对应 again/hard/good/easy。 */
  byRating: number[];
}

export function isReviewSubmit(value: unknown): value is ReviewSubmitDTO {
  if (!isRecord(value)) return false;
  return typeof value.wordId === 'number' && Number.isInteger(value.wordId) &&
    typeof value.rating === 'number' && value.rating >= 0 && value.rating <= 3;
}

/** 复习范围容错解析，非法值回退到期队列。 */
export function normalizeReviewScope(value: unknown): ReviewScope {
  return value === 'all' ? 'all' : 'due';
}
