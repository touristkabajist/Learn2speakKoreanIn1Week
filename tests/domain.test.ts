// ABOUTME: 跨端契约与 SRS 纯逻辑测试，不访问正式数据库或 Host 能力。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  clampScore,
  countAnsweredQuestions,
  isClassifyInput,
  isDeviceSettingsPatch,
  isLessonCompletion,
  isMediaUploadInput,
  isNativeClassify,
  isOnboardingInput,
  isPracticeChatInput,
  isReviewSubmit,
  isSettingsPatch,
  isTestSubmit,
  MAX_UPLOAD_BYTES,
  normalizeAnswer,
  normalizeDeviceSettings,
  normalizeReviewScope,
  normalizeVolume,
  volumeFactor,
} from '../src/contracts/domain.ts';
import { levelFromXp, masteryFrom, scheduleReview } from '../src/server/srs.ts';

test('引导输入支持自由文本或已确认母语两种形态', () => {
  assert.equal(isOnboardingInput({ nativeText: '中文', otherText: '' }), true);
  assert.equal(isOnboardingInput({ nativeCode: 'ja', nativeLabel: '日本語', otherText: '英语四级' }), true);
  assert.equal(isOnboardingInput({ otherText: '' }), false);
  assert.equal(isOnboardingInput({ nativeCode: 'ja', otherText: '' }), false);
  assert.equal(isOnboardingInput(null), false);
});

test('母语分类与练习聊天输入校验', () => {
  assert.equal(isClassifyInput({ text: '我母语是日语' }), true);
  assert.equal(isClassifyInput({ text: '   ' }), false);
  assert.equal(isPracticeChatInput({ message: '안녕하세요' }), true);
  assert.equal(isPracticeChatInput({ message: '' }), false);
  assert.equal(isPracticeChatInput({
    message: '',
    attachments: [{ resourceId: 'practice-media', relativePath: 'a.png', name: 'a.png', mime: 'image/png', kind: 'image' }],
  }), true);
  assert.equal(isPracticeChatInput({
    message: '',
    attachments: [{ resourceId: 'practice-media', relativePath: 'a.png', name: 'a.png', mime: 'image/png', kind: 'video' }],
  }), false);
  assert.equal(isNativeClassify({ kind: 'single', candidates: [{ code: 'ja', label: '日本語', uiLocale: 'ja' }], evidence: 'ok' }), true);
  assert.equal(isNativeClassify({ kind: 'weird', candidates: [], evidence: 'ok' }), false);
  assert.equal(isNativeClassify({ kind: 'unknown', candidates: [{ code: 'xx', label: 'X', uiLocale: 'fr' }], evidence: 'ok' }), true);
  assert.equal(isNativeClassify({ kind: 'unknown', candidates: [{ code: 'xx', label: 'X', uiLocale: 'pt' }], evidence: 'ok' }), false);
});

test('多媒体上传输入受大小与结构约束', () => {
  const ok = { fileName: 'a.webm', mimeType: 'audio/webm', sizeBytes: 1024, dataBase64: 'AAA=' };
  assert.equal(isMediaUploadInput(ok), true);
  assert.equal(isMediaUploadInput({ ...ok, sizeBytes: 0 }), false);
  assert.equal(isMediaUploadInput({ ...ok, sizeBytes: MAX_UPLOAD_BYTES + 1 }), false);
  assert.equal(isMediaUploadInput({ ...ok, dataBase64: '' }), false);
  assert.equal(isMediaUploadInput(null), false);
});

test('设置补丁只接受合法界面语言与语料数组', () => {
  assert.equal(isSettingsPatch({ uiLanguage: 'en' }), true);
  assert.equal(isSettingsPatch({ uiLanguage: 'ko' }), true);
  assert.equal(isSettingsPatch({ uiLanguage: 'pt' }), false);
  assert.equal(isSettingsPatch({ corpusSources: ['topik', 1] }), false);
  assert.equal(isSettingsPatch({ modelId: null }), true);
});

test('答案归一化忽略大小写与多余空白', () => {
  assert.equal(normalizeAnswer('  학교  '), '학교');
  assert.equal(normalizeAnswer('Hello World'), 'hello world');
});

test('挖空与测评提交结构校验', () => {
  assert.equal(isLessonCompletion({ clozeAnswers: [{ blankId: 'c1', answer: '학교' }] }), true);
  assert.equal(isLessonCompletion({ clozeAnswers: [] }), true);
  assert.equal(isLessonCompletion({}), false);
  assert.equal(isReviewSubmit({ wordId: 3, rating: 2 }), true);
  assert.equal(isReviewSubmit({ wordId: 3, rating: 9 }), false);
  assert.equal(isTestSubmit({ answers: [{ questionId: 'q1', answer: '공부' }] }), true);
});

test('分数钳制在 0-100 整数区间', () => {
  assert.equal(clampScore(-5), 0);
  assert.equal(clampScore(120), 100);
  assert.equal(clampScore(42.4), 42);
});

test('SRS 忘记会重置重复次数并安排次日复习', () => {
  const update = scheduleReview({ ease: 2.5, intervalDays: 7, reps: 3, lapses: 0 }, 0, '2026-12-08');
  assert.equal(update.correct, false);
  assert.equal(update.reps, 0);
  assert.equal(update.intervalDays, 1);
  assert.equal(update.dueDate, '2026-12-09');
  assert.equal(update.lapses, 1);
  assert.equal(update.mastery, 'learning');
});

test('SRS 良好评级按 1 天、3 天、ease 倍间隔推进', () => {
  const first = scheduleReview({ ease: 2.5, intervalDays: 0, reps: 0, lapses: 0 }, 2, '2026-12-08');
  assert.equal(first.intervalDays, 1);
  assert.equal(masteryFrom(1, 1), 'learning');
  const second = scheduleReview({ ease: 2.5, intervalDays: first.intervalDays, reps: first.reps, lapses: 0 }, 2, '2026-12-08');
  assert.equal(second.intervalDays, 3);
  const mature = scheduleReview({ ease: 2.5, intervalDays: 10, reps: 4, lapses: 0 }, 2, '2026-12-08');
  assert.equal(mature.intervalDays, 25);
  assert.equal(mature.mastery, 'mastered');
});

test('等级随经验值平方根增长', () => {
  assert.equal(levelFromXp(0).level, 1);
  assert.equal(levelFromXp(50).level, 2);
  assert.equal(levelFromXp(680).level, 4);
  const progress = levelFromXp(680);
  assert.ok(progress.progress > 0.6 && progress.progress < 0.7);
});

test('设备设置补丁只接受 0-10 整数音量与布尔麦克风开关', () => {
  assert.equal(isDeviceSettingsPatch({ volume: 0 }), true);
  assert.equal(isDeviceSettingsPatch({ volume: 10, micEnabled: false }), true);
  assert.equal(isDeviceSettingsPatch({ micEnabled: true }), true);
  assert.equal(isDeviceSettingsPatch({ volume: 11 }), false);
  assert.equal(isDeviceSettingsPatch({ volume: 3.5 }), false);
  assert.equal(isDeviceSettingsPatch({ volume: '7' }), false);
  assert.equal(isDeviceSettingsPatch({ micEnabled: 'yes' }), false);
  assert.equal(isDeviceSettingsPatch(null), false);
});

test('设备设置容错归一化：脏数据回退默认音量 7 且默认启用麦克风', () => {
  assert.deepEqual(normalizeDeviceSettings(null), { volume: 7, micEnabled: true });
  assert.deepEqual(normalizeDeviceSettings({}), { volume: 7, micEnabled: true });
  assert.deepEqual(normalizeDeviceSettings({ volume: -4, micEnabled: false }), { volume: 0, micEnabled: false });
  assert.deepEqual(normalizeDeviceSettings({ volume: 99, micEnabled: 0 }), { volume: 10, micEnabled: false });
  assert.equal(normalizeVolume(2.4), 2);
  assert.equal(normalizeVolume('garbage'), 7);
});

test('音量系数映射到 0-1 区间，同页作答只统计非空白答案', () => {
  assert.equal(volumeFactor(0), 0);
  assert.equal(volumeFactor(10), 1);
  assert.equal(volumeFactor(5), 0.5);
  const ids = ['q1', 'q2', 'q3'];
  assert.equal(countAnsweredQuestions(ids, { q1: '학교', q2: '   ', q3: '' }), 1);
  assert.equal(countAnsweredQuestions(ids, {}), 0);
  assert.equal(countAnsweredQuestions(ids, { q1: 'a', q2: 'b', q3: 'c' }), 3);
});

test('复习范围容错解析：只有 all 进入全量模式，其余值回退到期队列', () => {
  assert.equal(normalizeReviewScope('all'), 'all');
  assert.equal(normalizeReviewScope('due'), 'due');
  assert.equal(normalizeReviewScope('ALL'), 'due');
  assert.equal(normalizeReviewScope(null), 'due');
  assert.equal(normalizeReviewScope(undefined), 'due');
  assert.equal(normalizeReviewScope(42), 'due');
});
