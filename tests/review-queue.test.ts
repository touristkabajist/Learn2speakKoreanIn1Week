// ABOUTME: 复习队列纯逻辑测试：熟悉度优先级排序、到期过滤与当日回看聚合，不访问数据库或 Host。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WordDTO } from '../src/contracts/domain.ts';
import { filterDueWords, sortWordsByFamiliarity, summarizeReviewDay } from '../src/server/review-queue.ts';

function word(partial: Partial<WordDTO> & Pick<WordDTO, 'id' | 'term' | 'mastery'>): WordDTO {
  return {
    romanization: 'romanization',
    origin: 'origin',
    explanation: 'explanation',
    examples: [],
    dueDate: '2026-12-09',
    reps: 0,
    intervalDays: 0,
    ...partial,
  };
}

test('全量复习按熟悉程度从低到高排列：new 优先于 learning 优先于 mastered', () => {
  const words = [
    word({ id: 1, term: '마스터', mastery: 'mastered' }),
    word({ id: 2, term: '뉴', mastery: 'new' }),
    word({ id: 3, term: '러닝', mastery: 'learning' }),
  ];
  const sorted = sortWordsByFamiliarity(words);
  assert.deepEqual(sorted.map(item => item.mastery), ['new', 'learning', 'mastered']);
  // 不修改输入数组
  assert.equal(words[0].term, '마스터');
});

test('同级熟悉度按重复次数少者优先，再次按到期日与 id 兜底', () => {
  const words = [
    word({ id: 1, term: 'a', mastery: 'learning', reps: 3, dueDate: '2026-12-20' }),
    word({ id: 2, term: 'b', mastery: 'learning', reps: 1, dueDate: '2026-12-15' }),
    word({ id: 3, term: 'c', mastery: 'learning', reps: 1, dueDate: '2026-12-10' }),
    word({ id: 4, term: 'd', mastery: 'learning', reps: 1, dueDate: '2026-12-10' }),
  ];
  const ids = sortWordsByFamiliarity(words).map(item => item.id);
  assert.deepEqual(ids, [3, 4, 2, 1]);
});

test('到期过滤只保留 dueDate 不晚于当日的词条', () => {
  const words = [
    word({ id: 1, term: 'due-today', mastery: 'new', dueDate: '2026-12-09' }),
    word({ id: 2, term: 'due-earlier', mastery: 'new', dueDate: '2026-12-01' }),
    word({ id: 3, term: 'future', mastery: 'new', dueDate: '2026-12-10' }),
  ];
  const due = filterDueWords(words, '2026-12-09');
  assert.deepEqual(due.map(item => item.id), [1, 2]);
});

test('当日回看聚合统计总数、答对数与四档评分分布', () => {
  const summary = summarizeReviewDay([
    { rating: 0, correct: false },
    { rating: 2, correct: true },
    { rating: 3, correct: true },
    { rating: 2, correct: true },
  ]);
  assert.deepEqual(summary, { total: 4, correct: 3, byRating: [1, 0, 2, 1] });
});

test('空回看输入返回零值且评分桶长度固定为 4', () => {
  const summary = summarizeReviewDay([]);
  assert.deepEqual(summary, { total: 0, correct: 0, byRating: [0, 0, 0, 0] });
});

test('越界评分被钳制到 0-3 桶位，不产生越界写入', () => {
  const summary = summarizeReviewDay([
    { rating: 9, correct: true },
    { rating: -2, correct: false },
  ]);
  assert.equal(summary.byRating[3], 1);
  assert.equal(summary.byRating[0], 1);
  assert.equal(summary.total, 2);
});
