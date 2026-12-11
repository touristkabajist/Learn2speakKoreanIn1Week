// ABOUTME: 练习模块纯函数测试：5 轮焦点检测、决策分值提取、导师提示词构造，不访问数据库。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTutorSystemPrompt, isFocusCheckTurn, noulScore } from '../src/server/practice-utils.ts';

test('焦点检测只在每 5 个用户轮次触发', () => {
  assert.equal(isFocusCheckTurn(0), false);
  assert.equal(isFocusCheckTurn(1), false);
  assert.equal(isFocusCheckTurn(4), false);
  assert.equal(isFocusCheckTurn(5), true);
  assert.equal(isFocusCheckTurn(10), true);
  assert.equal(isFocusCheckTurn(15), true);
  assert.equal(isFocusCheckTurn(7), false);
  assert.equal(isFocusCheckTurn(-5), false);
  assert.equal(isFocusCheckTurn(5.5), false);
});

test('noul 分值从多种返回形态中稳妥提取，异常时失败放行', () => {
  assert.equal(noulScore(0.2), 0.2);
  assert.equal(noulScore({ noul: 0.1 }), 0.1);
  assert.equal(noulScore({ score: 0.8 }), 0.8);
  assert.equal(noulScore({ value: 0 }), 0);
  assert.equal(noulScore(null), 1);
  assert.equal(noulScore('unknown'), 1);
  assert.equal(noulScore({ other: 1 }), 1);
});

test('导师系统提示词包含母语、界面语言与韩语教学约束', () => {
  const prompt = buildTutorSystemPrompt('中文', 'zh-CN', {
    langCode: 'ko', label: '한국어', listening: 40, reading: 45, writing: 30, speaking: 25, source: 'auto', updatedAt: '',
  });
  assert.match(prompt, /中文/);
  assert.match(prompt, /zh-CN/);
  assert.match(prompt, /Korean-language tutor/);
  assert.match(prompt, /follow-up question/);
  const beginnerPrompt = buildTutorSystemPrompt('English', 'en', null);
  assert.match(beginnerPrompt, /zero|零基础/);
});

test('导师系统提示词在提供课程偏好时注入来源标签与补充偏好，缺省时不追加', () => {
  const prompt = buildTutorSystemPrompt('中文', 'zh-CN', null, {
    sources: ['drama', 'topik', 'unknown-source'],
    note: '想要更多日常对话',
  });
  assert.match(prompt, /Learning content preferences/);
  assert.match(prompt, /韩语肥皂剧\/韩剧/);
  assert.match(prompt, /TOPIK 真题/);
  assert.match(prompt, /unknown-source/);
  assert.match(prompt, /想要更多日常对话/);

  const empty = buildTutorSystemPrompt('中文', 'zh-CN', null, { sources: [], note: '   ' });
  assert.doesNotMatch(empty, /Learning content preferences/);
  const legacy = buildTutorSystemPrompt('中文', 'zh-CN', null);
  assert.doesNotMatch(legacy, /Learning content preferences/);
});
