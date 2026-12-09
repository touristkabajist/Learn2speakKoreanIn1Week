// ABOUTME: 测评增强纯函数测试：TOPIK 掌握度计算与四维趋势解析，不访问数据库。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blendScore, computeMastery, computeRawScores, parseTrendPoints } from '../src/server/assessment-math.ts';

test('掌握度：mastered 全计、learning 半计、new 不计', () => {
  const mastery = computeMastery({ new: 4, learning: 18, mastered: 12 });
  // effective = 12 + 18*0.5 = 21；rate = 21/34 ≈ 0.62
  assert.equal(mastery.effectiveWords, 21);
  assert.ok(Math.abs(mastery.masteryRate - 0.62) < 0.01);
});

test('掌握率为空词汇时安全归零', () => {
  const mastery = computeMastery({ new: 0, learning: 0, mastered: 0 });
  assert.deepEqual(mastery, { effectiveWords: 0, masteryRate: 0 });
});

test('趋势解析：从 result_json 还原四维得分率', () => {
  const rows = [
    {
      taken_at: '2026-12-01T03:00:00.000Z',
      correct_count: 4,
      question_count: 7,
      result_json: JSON.stringify({
        dimensions: [
          { dimension: 'listening', correct: 1, total: 1, pct: 1 },
          { dimension: 'reading', correct: 1, total: 2, pct: 0.5 },
          { dimension: 'writing', correct: 1, total: 2, pct: 0.5 },
          { dimension: 'speaking', correct: 1, total: 2, pct: 0.5 },
        ],
      }),
    },
    {
      taken_at: '2026-12-08T03:00:00.000Z',
      correct_count: 6,
      question_count: 8,
      result_json: JSON.stringify({
        dimensions: [
          { dimension: 'listening', correct: 2, total: 2, pct: 1 },
          { dimension: 'reading', correct: 2, total: 2, pct: 1 },
          { dimension: 'writing', correct: 1, total: 2, pct: 0.5 },
          { dimension: 'speaking', correct: 1, total: 2, pct: 0.5 },
        ],
      }),
    },
  ];
  const points = parseTrendPoints(rows);
  assert.equal(points.length, 2);
  assert.deepEqual(
    { l: points[0].listening, r: points[0].reading, c: points[0].correct, t: points[0].total },
    { l: 100, r: 50, c: 4, t: 7 },
  );
  assert.equal(points[1].writing, 50);
  assert.equal(points[1].speaking, 50);
});

test('趋势解析：损坏 JSON 安全降级为零分点而非抛错', () => {
  const points = parseTrendPoints([
    { taken_at: '2026-12-08T03:00:00.000Z', correct_count: 0, question_count: 6, result_json: '{broken' },
  ]);
  assert.equal(points.length, 1);
  assert.deepEqual(
    [points[0].listening, points[0].reading, points[0].writing, points[0].speaking],
    [0, 0, 0, 0],
  );
});

test('趋势解析：空输入返回空序列', () => {
  assert.deepEqual(parseTrendPoints([]), []);
});
test('自动评分 raw 公式：练习轮次对四维都有贡献且口语权重最高', () => {
  const base = {
    lessonsCompleted: 1, touchedWords: 6, clozeAccuracy: 0.5,
    reviews: 2, tests: 1, practiceTurns: 0, streak: 1,
  };
  const withoutPractice = computeRawScores(base);
  const withPractice = computeRawScores({ ...base, practiceTurns: 5 });
  // 5 轮练习的精确系数贡献：R +2.0, W +4.0, L +2.5, S +6.0
  assert.equal(withPractice.reading - withoutPractice.reading, 2);
  assert.equal(withPractice.writing - withoutPractice.writing, 4);
  assert.equal(withPractice.listening - withoutPractice.listening, 2.5);
  assert.equal(withPractice.speaking - withoutPractice.speaking, 6);
  // 口语维度练习贡献最大，符合“对话练习优先训练表达”的设计
  const deltas = [
    withPractice.reading - withoutPractice.reading,
    withPractice.writing - withoutPractice.writing,
    withPractice.listening - withoutPractice.listening,
    withPractice.speaking - withoutPractice.speaking,
  ];
  assert.equal(Math.max(...deltas), deltas[3]);
});

test('blendScore 平滑：单次证据按权重融入且钳制在 0-100', () => {
  assert.equal(blendScore(10, 0, 0.35), 7); // 全错时保留 65% 历史分
  assert.equal(blendScore(10, 100, 0.35), 42); // 全对时新证据只占 35%
  assert.equal(blendScore(95, 200, 0.4), 100); // 超界钳制
  assert.equal(blendScore(5, -20, 0.4), 0);
});
