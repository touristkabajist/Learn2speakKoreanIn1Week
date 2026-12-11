// ABOUTME: Token 用量日期筛选纯函数测试：原生日期输入归一化、严格日期键回转、区间合法性、
// 筛选态判定与查询路径构造（证明筛选框取值最终落到 from/to 请求参数），不触库、不依赖 React。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildTokenUsagePath,
  hasDateFilter,
  isDateRangeValid,
  isValidDateKey,
  normalizeDateInput,
} from '../src/ui/token-usage-filter.ts';

test('isValidDateKey：合法 YYYY-MM-DD 通过，格式错误与不存在日期被拒绝', () => {
  assert.equal(isValidDateKey('2026-12-09'), true);
  assert.equal(isValidDateKey('2024-02-29'), true);
  assert.equal(isValidDateKey('2026-02-29'), false);
  assert.equal(isValidDateKey('2026-13-01'), false);
  assert.equal(isValidDateKey('2026-12-9'), false);
  assert.equal(isValidDateKey('2026/12/09'), false);
});

test('normalizeDateInput：空串归 null（不限制），合法键原样返回，残缺/非法输入归 null 且不抛错', () => {
  assert.equal(normalizeDateInput(''), null);
  assert.equal(normalizeDateInput('   '), null);
  assert.equal(normalizeDateInput('2026-12-09'), '2026-12-09');
  assert.equal(normalizeDateInput('  2026-12-09  '), '2026-12-09');
  assert.equal(normalizeDateInput('2026-2-9'), null);
  assert.equal(normalizeDateInput('2026-02-30'), null);
  assert.equal(normalizeDateInput('not-a-date'), null);
});

test('isDateRangeValid：全空与单侧合法，双侧按字典序比较，逆序被拒绝', () => {
  assert.equal(isDateRangeValid({ from: null, to: null }), true);
  assert.equal(isDateRangeValid({ from: '2026-12-01', to: null }), true);
  assert.equal(isDateRangeValid({ from: null, to: '2026-12-31' }), true);
  assert.equal(isDateRangeValid({ from: '2026-12-01', to: '2026-12-01' }), true);
  assert.equal(isDateRangeValid({ from: '2026-12-01', to: '2026-12-31' }), true);
  assert.equal(isDateRangeValid({ from: '2026-12-31', to: '2026-12-01' }), false);
});

test('hasDateFilter：任一侧存在即为筛选态', () => {
  assert.equal(hasDateFilter({ from: null, to: null }), false);
  assert.equal(hasDateFilter({ from: '2026-12-01', to: null }), true);
  assert.equal(hasDateFilter({ from: null, to: '2026-12-31' }), true);
  assert.equal(hasDateFilter({ from: '2026-12-01', to: '2026-12-31' }), true);
});

test('buildTokenUsagePath：无筛选只带 limit，from/to 按固定顺序追加闭区间参数，筛选态与请求参数一一对应', () => {
  assert.equal(buildTokenUsagePath({ from: null, to: null }, 200), '/api/token-usage?limit=200');
  assert.equal(
    buildTokenUsagePath({ from: '2026-12-01', to: null }, 200),
    '/api/token-usage?limit=200&from=2026-12-01',
  );
  assert.equal(
    buildTokenUsagePath({ from: null, to: '2026-12-31' }, 50),
    '/api/token-usage?limit=50&to=2026-12-31',
  );
  assert.equal(
    buildTokenUsagePath({ from: '2026-12-01', to: '2026-12-31' }, 200),
    '/api/token-usage?limit=200&from=2026-12-01&to=2026-12-31',
  );
});

test('端到端纯函数链路：原生日期输入经归一化与区间校验后构造出的路径携带正确 from/to', () => {
  // 模拟组件 applyFilter：两个 input[type=date] 的原始值 -> TokenDateFilter -> 请求路径
  const rawFrom = '2026-12-11';
  const rawTo = '2026-12-11';
  const filter = { from: normalizeDateInput(rawFrom), to: normalizeDateInput(rawTo) };
  assert.deepEqual(filter, { from: '2026-12-11', to: '2026-12-11' });
  assert.equal(isDateRangeValid(filter), true);
  assert.equal(
    buildTokenUsagePath(filter, 200),
    '/api/token-usage?limit=200&from=2026-12-11&to=2026-12-11',
  );
  // 双侧留空等价于不限制，路径不得携带 from/to
  const cleared = { from: normalizeDateInput(''), to: normalizeDateInput('') };
  assert.deepEqual(cleared, { from: null, to: null });
  assert.equal(buildTokenUsagePath(cleared, 200), '/api/token-usage?limit=200');
});
