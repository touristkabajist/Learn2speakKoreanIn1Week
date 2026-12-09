// ABOUTME: 每周测评结构测试：离线备用题库固定 8 题、四维各 2 题、听力题携带纯韩语 listenText，不访问 Host。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fallbackTest } from '../src/server/fallback-content.ts';
import { WEEKLY_TEST_QUESTION_COUNT, type Dimension } from '../src/contracts/domain.ts';

const DIMENSIONS: readonly Dimension[] = ['listening', 'reading', 'writing', 'speaking'];

test('离线备用周测固定 8 题且四个维度各 2 题', () => {
  const { questions } = fallbackTest();
  assert.equal(questions.length, WEEKLY_TEST_QUESTION_COUNT);
  for (const dimension of DIMENSIONS) {
    assert.equal(questions.filter(item => item.dimension === dimension).length, 2);
  }
});

test('每道题都有 id、题干与正确答案，选择题选项不少于 3 个且含正确答案；口语题为无选项自由作答', () => {
  const { questions } = fallbackTest();
  for (const question of questions) {
    assert.ok(question.id.length > 0);
    assert.ok(question.prompt.length > 0);
    assert.ok(question.answer.length > 0);
    if (question.choices) {
      assert.ok(question.choices.length >= 3);
      assert.ok(question.choices.includes(question.answer));
    }
  }
  for (const question of questions.filter(item => item.dimension === 'speaking')) {
    assert.equal(question.choices, null);
  }
  for (const question of questions.filter(item => item.dimension === 'listening')) {
    assert.ok(question.choices !== null && question.choices.length >= 3);
  }
});

test('听力题携带纯韩语 listenText 且音频路径初始为空，其他维度 listenText 为 null', () => {
  const { questions } = fallbackTest();
  for (const question of questions) {
    assert.equal(question.audioPath, null);
    if (question.dimension === 'listening') {
      assert.ok(question.listenText !== null && question.listenText.length > 0);
      assert.match(question.listenText as string, /[가-힣]/);
    } else {
      assert.equal(question.listenText, null);
    }
  }
});
