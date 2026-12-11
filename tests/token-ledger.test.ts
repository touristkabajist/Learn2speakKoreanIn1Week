// ABOUTME: Token 用量流水测试：内存 SQLite 上验证迁移、落库、限额查询、汇总聚合与契约校验，不访问 Host 或正式库。

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import {
  isDateKey,
  isTokenUsageDeleteInput,
  isTokenUsageEntry,
  isTokenUsageKind,
  isTokenUsageReport,
  isTokenUsageStatus,
  type TokenUsageKind,
} from '../src/contracts/token-usage.ts';
import {
  createTokenLedger,
  deleteTokenUsageEntries,
  getTokenUsageSummary,
  listTokenUsage,
  normalizeTokenLimit,
  nullLedger,
  recordLlmFailure,
  recordLlmSuccess,
  TOKEN_USAGE_MAX_LIMIT,
} from '../src/server/token-ledger.ts';

function createDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  const sql = readFileSync(new URL('../migrations/0005_token_usage.sql', import.meta.url), 'utf8');
  db.exec(sql);
  return db;
}

function successResult(overrides: { model?: string; requestId?: string; usage?: { inputTokens: number; outputTokens: number; totalTokens: number } } = {}) {
  return {
    model: overrides.model ?? 'doubao-seed-evolving',
    requestId: overrides.requestId ?? 'req-1',
    usage: overrides.usage ?? { inputTokens: 120, outputTokens: 80, totalTokens: 200 },
  };
}

test('迁移建表后空库汇总返回全零结构且明细为空', () => {
  const db = createDb();
  const summary = getTokenUsageSummary(db);
  assert.equal(summary.calls, 0);
  assert.equal(summary.totalTokens, 0);
  assert.equal(summary.firstAt, null);
  assert.equal(summary.lastAt, null);
  assert.deepEqual(summary.byKind, []);
  assert.deepEqual(listTokenUsage(db, 50), []);
});

test('成功与失败调用落库：usage 字段正确映射，失败行 token 计零并保留错误码', () => {
  const db = createDb();
  const ledger = createTokenLedger(db);
  recordLlmSuccess(ledger, 'daily_lesson', successResult());
  recordLlmFailure(ledger, 'weekly_test', Object.assign(new Error('boom'), { code: 'HOST_CREDITS_EXHAUSTED' }), 'fallback', 'doubao-seed-evolving');

  const entries = listTokenUsage(db, 50);
  assert.equal(entries.length, 2);
  const [failure, success] = entries;
  assert.equal(success.kind, 'daily_lesson');
  assert.equal(success.status, 'success');
  assert.equal(success.model, 'doubao-seed-evolving');
  assert.equal(success.requestId, 'req-1');
  assert.equal(success.inputTokens, 120);
  assert.equal(success.outputTokens, 80);
  assert.equal(success.totalTokens, 200);
  assert.equal(failure.kind, 'weekly_test');
  assert.equal(failure.status, 'fallback');
  assert.equal(failure.inputTokens, 0);
  assert.equal(failure.outputTokens, 0);
  assert.equal(failure.totalTokens, 0);
  assert.equal(failure.errorCode, 'HOST_CREDITS_EXHAUSTED');
  assert.equal(failure.model, 'doubao-seed-evolving');
});

test('明细按最新在前排序，limit 截断且非法参数回退默认页长', () => {
  const db = createDb();
  const ledger = createTokenLedger(db);
  const kinds: TokenUsageKind[] = ['onboarding_classify', 'onboarding_analysis', 'daily_lesson'];
  for (const kind of kinds) {
    recordLlmSuccess(ledger, kind, successResult({ requestId: `req-${kind}` }));
  }
  const limited = listTokenUsage(db, 2);
  assert.equal(limited.length, 2);
  assert.equal(limited[0].kind, 'daily_lesson');
  assert.equal(limited[1].kind, 'onboarding_analysis');
  assert.equal(listTokenUsage(db, normalizeTokenLimit('junk')).length, 3);
  assert.equal(normalizeTokenLimit('99999'), TOKEN_USAGE_MAX_LIMIT);
  assert.equal(normalizeTokenLimit('-5'), 50);
  assert.equal(normalizeTokenLimit(null), 50);
});

test('汇总聚合：总量、状态计数、首末时间与按场景分组', () => {
  const db = createDb();
  const ledger = createTokenLedger(db);
  recordLlmSuccess(ledger, 'practice_chat', successResult({ usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 } }));
  recordLlmSuccess(ledger, 'practice_chat', successResult({ requestId: 'req-2', usage: { inputTokens: 30, outputTokens: 20, totalTokens: 50 } }));
  recordLlmFailure(ledger, 'focus_check', new Error('timeout'), 'error');
  recordLlmFailure(ledger, 'daily_lesson', Object.assign(new Error('down'), { code: 'LLM_NOT_AVAILABLE' }), 'fallback');

  const summary = getTokenUsageSummary(db);
  assert.equal(summary.calls, 4);
  assert.equal(summary.successCalls, 2);
  assert.equal(summary.errorCalls, 1);
  assert.equal(summary.fallbackCalls, 1);
  assert.equal(summary.inputTokens, 130);
  assert.equal(summary.outputTokens, 70);
  assert.equal(summary.totalTokens, 200);
  assert.ok(summary.firstAt !== null && summary.lastAt !== null);
  assert.ok(summary.firstAt <= summary.lastAt);
  const chat = summary.byKind.find(item => item.kind === 'practice_chat');
  assert.deepEqual(chat, { kind: 'practice_chat', calls: 2, inputTokens: 130, outputTokens: 70, totalTokens: 200 });
  const focus = summary.byKind.find(item => item.kind === 'focus_check');
  assert.equal(focus?.calls, 1);
  assert.equal(focus?.totalTokens, 0);
});

test('Host 未回传 usage 时按零值留痕；负数与 NaN 被钳制，total 缺省回退输入+输出', () => {
  const db = createDb();
  const ledger = createTokenLedger(db);
  recordLlmSuccess(ledger, 'focus_check', { model: 'jev-latest', requestId: 'req-x' });
  recordLlmSuccess(ledger, 'daily_lesson', {
    model: 'm',
    requestId: 'r',
    usage: { inputTokens: Number.NaN, outputTokens: -12, totalTokens: 0 },
  });
  const entries = listTokenUsage(db, 50);
  assert.equal(entries[0].inputTokens, 0);
  assert.equal(entries[0].outputTokens, 0);
  assert.equal(entries[0].totalTokens, 0);
  assert.equal(entries[1].totalTokens, 0);
});

test('nullLedger 记录不抛错，可供无库上下文安全注入', () => {
  assert.doesNotThrow(() => {
    recordLlmSuccess(nullLedger, 'daily_lesson', successResult());
    recordLlmFailure(nullLedger, 'focus_check', new Error('x'));
    nullLedger.record({
      kind: 'daily_lesson', model: '', requestId: '', inputTokens: 1, outputTokens: 1,
      totalTokens: 2, status: 'success', errorCode: '',
    });
  });
});

test('契约校验：合法 kind/status/entry/report 通过，非法结构被拒绝', () => {
  assert.equal(isTokenUsageKind('practice_chat'), true);
  assert.equal(isTokenUsageKind('telepathy'), false);
  assert.equal(isTokenUsageStatus('fallback'), true);
  assert.equal(isTokenUsageStatus('ok'), false);

  const validEntry = {
    id: 1, kind: 'daily_lesson', model: 'm', requestId: 'r',
    inputTokens: 10, outputTokens: 5, totalTokens: 15, status: 'success',
    errorCode: '', createdAt: '2026-12-09T01:00:00.000Z',
  };
  assert.equal(isTokenUsageEntry(validEntry), true);
  assert.equal(isTokenUsageEntry({ ...validEntry, status: 'weird' }), false);
  assert.equal(isTokenUsageEntry({ ...validEntry, inputTokens: '10' }), false);
  assert.equal(isTokenUsageEntry(null), false);

  const report = { summary: { calls: 1 }, entries: [validEntry] };
  assert.equal(isTokenUsageReport(report), true);
  assert.equal(isTokenUsageReport({ summary: {}, entries: [validEntry, { id: 2 }] }), false);
  assert.equal(isTokenUsageReport({ entries: [] }), false);
});

function insertAt(db: DatabaseSync, kind: TokenUsageKind, createdAt: string, totalTokens = 100): void {
  db.prepare(`
    INSERT INTO token_usage(kind, model, request_id, input_tokens, output_tokens, total_tokens, status, error_code, created_at)
    VALUES (?, 'm', 'r', 60, 40, ?, 'success', '', ?)
  `).run(kind, totalTokens, createdAt);
}

test('日期过滤：from/to 闭区间只返回范围内明细，汇总与明细同口径', () => {
  const db = createDb();
  insertAt(db, 'daily_lesson', '2026-11-20T08:00:00.000Z');
  insertAt(db, 'practice_chat', '2026-12-01T08:00:00.000Z');
  insertAt(db, 'weekly_test', '2026-12-05T08:00:00.000Z');
  insertAt(db, 'focus_check', '2026-12-10T08:00:00.000Z', 200);

  const range = listTokenUsage(db, 50, '2026-12-01', '2026-12-05');
  assert.deepEqual(range.map(item => item.kind), ['weekly_test', 'practice_chat']);
  const singleDay = listTokenUsage(db, 50, '2026-12-10', '2026-12-10');
  assert.equal(singleDay.length, 1);
  assert.equal(singleDay[0].kind, 'focus_check');
  assert.equal(listTokenUsage(db, 50).length, 4);

  const summary = getTokenUsageSummary(db, '2026-12-01', '2026-12-05');
  assert.equal(summary.calls, 2);
  assert.equal(summary.totalTokens, 200);
  assert.equal(summary.firstAt, '2026-12-01T08:00:00.000Z');
  assert.equal(summary.lastAt, '2026-12-05T08:00:00.000Z');
  const fullSummary = getTokenUsageSummary(db);
  assert.equal(fullSummary.calls, 4);
  assert.equal(fullSummary.totalTokens, 500);
});

test('批量删除：返回实际删除行数，重复 id 去重，不存在的 id 不计入', () => {
  const db = createDb();
  const ledger = createTokenLedger(db);
  recordLlmSuccess(ledger, 'daily_lesson', successResult({ requestId: 'r1' }));
  recordLlmSuccess(ledger, 'practice_chat', successResult({ requestId: 'r2' }));
  recordLlmSuccess(ledger, 'weekly_test', successResult({ requestId: 'r3' }));
  const ids = listTokenUsage(db, 50).map(item => item.id);

  assert.equal(deleteTokenUsageEntries(db, []), 0);
  const deleted = deleteTokenUsageEntries(db, [ids[0], ids[1], ids[1], 99999]);
  assert.equal(deleted, 2);
  const remaining = listTokenUsage(db, 50);
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, ids[2]);
  // 再次删除同一批 id 返回 0，不产生副作用
  assert.equal(deleteTokenUsageEntries(db, [ids[0], ids[1]]), 0);
  assert.equal(listTokenUsage(db, 50).length, 1);
});

test('日期键契约：合法 YYYY-MM-DD 通过，非法格式与不存在日期被拒绝', () => {
  assert.equal(isDateKey('2026-12-09'), true);
  assert.equal(isDateKey('2024-02-29'), true);
  assert.equal(isDateKey('2026-02-29'), false);
  assert.equal(isDateKey('2026-02-30'), false);
  assert.equal(isDateKey('2026-13-01'), false);
  assert.equal(isDateKey('2026-12-9'), false);
  assert.equal(isDateKey('2026/12/09'), false);
  assert.equal(isDateKey(20261209), false);
  assert.equal(isDateKey(null), false);
});

test('删除入参契约：仅接受非空正整数 id 数组', () => {
  assert.equal(isTokenUsageDeleteInput({ ids: [1, 2] }), true);
  assert.equal(isTokenUsageDeleteInput({ ids: [1] }), true);
  assert.equal(isTokenUsageDeleteInput({ ids: [] }), false);
  assert.equal(isTokenUsageDeleteInput({ ids: ['1'] }), false);
  assert.equal(isTokenUsageDeleteInput({ ids: [0] }), false);
  assert.equal(isTokenUsageDeleteInput({ ids: [-1] }), false);
  assert.equal(isTokenUsageDeleteInput({ ids: [1.5] }), false);
  assert.equal(isTokenUsageDeleteInput({}), false);
  assert.equal(isTokenUsageDeleteInput(null), false);
});
