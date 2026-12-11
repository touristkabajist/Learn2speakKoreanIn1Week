// ABOUTME: Token 用量流水：Host 模型调用结果落库、限额查询与按场景/状态汇总，纯 SQLite 访问无 Host 依赖。

import type { ModelUsage } from '../../sdk/host.mjs';
import { asNumber, asString, isRecord } from '../contracts/primitives.ts';
import {
  isTokenUsageKind,
  isTokenUsageStatus,
  TOKEN_USAGE_KINDS,
  type TokenUsageEntryDTO,
  type TokenUsageKind,
  type TokenUsageKindSummaryDTO,
  type TokenUsageStatus,
  type TokenUsageSummaryDTO,
} from '../contracts/token-usage.ts';
import type { Db } from './db';

// 本模块需要被 node --test 直接加载，不能运行时依赖 db.ts（其含扩展less 导入链，原生 ESM 无法解析），
// 故内联这两个与 db.ts 同实现的小助手；Db 仅作类型使用，类型导入在类型擦除阶段移除。
function nowIso(): string {
  return new Date().toISOString();
}

function errorCodeOf(error: unknown, fallback: string): string {
  if (isRecord(error) && typeof error.code === 'string' && error.code.length > 0) return error.code;
  return fallback;
}

export const TOKEN_USAGE_DEFAULT_LIMIT = 50;
export const TOKEN_USAGE_MAX_LIMIT = 200;

export interface TokenUsageRecordInput {
  kind: TokenUsageKind;
  model: string;
  requestId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  status: TokenUsageStatus;
  errorCode: string;
}

export interface TokenLedger {
  record(input: TokenUsageRecordInput): void;
}

function nonNegativeInteger(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.round(value);
}

/** 正式库访问；prepared statement 在创建时绑定一次，记录失败不应阻断主业务，调用方自行决定是否吞错。 */
export function createTokenLedger(db: Db): TokenLedger {
  const insert = db.prepare(`
    INSERT INTO token_usage(kind, model, request_id, input_tokens, output_tokens, total_tokens, status, error_code, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  return {
    record(input) {
      const inputTokens = nonNegativeInteger(input.inputTokens);
      const outputTokens = nonNegativeInteger(input.outputTokens);
      const fallbackTotal = inputTokens + outputTokens;
      insert.run(
        input.kind,
        input.model.slice(0, 200),
        input.requestId.slice(0, 120),
        inputTokens,
        outputTokens,
        nonNegativeInteger(input.totalTokens) || fallbackTotal,
        input.status,
        input.errorCode.slice(0, 120),
        nowIso(),
      );
    },
  };
}

/** 测试与可选注入场景的空实现，保证 LLM 编排函数在无库上下文也能运行。 */
export const nullLedger: TokenLedger = {
  record() {
    // no-op
  },
};

interface LlmResultLike {
  model?: string;
  requestId?: string;
  usage?: ModelUsage;
}

/** 从 Host 模型结果提取 usage 落库；Host 未回传 usage 时按零值记录，保留调用痕迹。 */
export function recordLlmSuccess(ledger: TokenLedger, kind: TokenUsageKind, result: LlmResultLike): void {
  const usage = result.usage;
  const inputTokens = nonNegativeInteger(usage?.inputTokens ?? 0);
  const outputTokens = nonNegativeInteger(usage?.outputTokens ?? 0);
  ledger.record({
    kind,
    model: asString(result.model),
    requestId: asString(result.requestId),
    inputTokens,
    outputTokens,
    totalTokens: nonNegativeInteger(usage?.totalTokens ?? 0) || inputTokens + outputTokens,
    status: 'success',
    errorCode: '',
  });
}

/** 失败/降级留痕：调用本身没有可用 usage，token 计零，error_code 保留 Host 错误码便于排查。 */
export function recordLlmFailure(
  ledger: TokenLedger,
  kind: TokenUsageKind,
  error: unknown,
  status: TokenUsageStatus = 'error',
  model = '',
): void {
  ledger.record({
    kind,
    model,
    requestId: '',
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    status,
    errorCode: errorCodeOf(error, 'LLM_CALL_FAILED'),
  });
}

/** 查询参数归一化：非法/缺省回退默认页长，超出上限截断，防止一次性拉全表。 */
export function normalizeTokenLimit(value: unknown): number {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : asNumber(value, TOKEN_USAGE_DEFAULT_LIMIT);
  if (!Number.isFinite(parsed) || parsed <= 0) return TOKEN_USAGE_DEFAULT_LIMIT;
  return Math.min(TOKEN_USAGE_MAX_LIMIT, Math.round(parsed));
}

function mapEntry(row: unknown): TokenUsageEntryDTO | null {
  const record = isRecord(row) ? row : {};
  if (!isTokenUsageKind(record.kind) || !isTokenUsageStatus(record.status)) return null;
  return {
    id: asNumber(record.id),
    kind: record.kind,
    model: asString(record.model),
    requestId: asString(record.request_id),
    inputTokens: asNumber(record.input_tokens),
    outputTokens: asNumber(record.output_tokens),
    totalTokens: asNumber(record.total_tokens),
    status: record.status,
    errorCode: asString(record.error_code),
    createdAt: asString(record.created_at),
  };
}

/** 日期范围：YYYY-MM-DD 闭区间，null 表示该侧不限制；比较走 created_at 的日期前缀，与表格展示口径一致。 */
function dateWhere(from?: string | null, to?: string | null): { clause: string; params: string[] } {
  const conditions: string[] = [];
  const params: string[] = [];
  if (from) {
    conditions.push('substr(created_at, 1, 10) >= ?');
    params.push(from);
  }
  if (to) {
    conditions.push('substr(created_at, 1, 10) <= ?');
    params.push(to);
  }
  return conditions.length > 0 ? { clause: ' WHERE ' + conditions.join(' AND '), params } : { clause: '', params: [] };
}

/** 流水明细：最新在前，limit 经 normalizeTokenLimit 约束，可选 from/to 日期闭区间过滤。 */
export function listTokenUsage(db: Db, limit: number, from?: string | null, to?: string | null): TokenUsageEntryDTO[] {
  const filter = dateWhere(from, to);
  const rows = db.prepare(`SELECT * FROM token_usage${filter.clause} ORDER BY id DESC LIMIT ?`)
    .all(...filter.params, limit) as unknown[];
  return rows
    .map(mapEntry)
    .filter((item): item is TokenUsageEntryDTO => item !== null);
}

/** 按 id 批量删除（单条删除传单元素数组）；去重、过滤非法 id 并截断到上限，返回实际删除行数。 */
export function deleteTokenUsageEntries(db: Db, ids: number[]): number {
  const unique = [...new Set(ids)]
    .filter(id => Number.isInteger(id) && id > 0)
    .slice(0, TOKEN_USAGE_MAX_LIMIT);
  if (unique.length === 0) return 0;
  const placeholders = unique.map(() => '?').join(', ');
  const result = db.prepare(`DELETE FROM token_usage WHERE id IN (${placeholders})`).run(...unique);
  return Number(result.changes ?? 0);
}

/** 汇总：总量、状态计数、首末时间与按场景分组，空表返回全零结构而不是 null；可选 from/to 日期闭区间，与明细同口径。 */
export function getTokenUsageSummary(db: Db, from?: string | null, to?: string | null): TokenUsageSummaryDTO {
  const filter = dateWhere(from, to);
  const totals = db.prepare(`
    SELECT
      COUNT(*) AS calls,
      COALESCE(SUM(input_tokens), 0) AS input_tokens,
      COALESCE(SUM(output_tokens), 0) AS output_tokens,
      COALESCE(SUM(total_tokens), 0) AS total_tokens,
      COALESCE(SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END), 0) AS success_calls,
      COALESCE(SUM(CASE WHEN status = 'fallback' THEN 1 ELSE 0 END), 0) AS fallback_calls,
      COALESCE(SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END), 0) AS error_calls,
      MIN(created_at) AS first_at,
      MAX(created_at) AS last_at
    FROM token_usage${filter.clause}
  `).get(...filter.params);
  const kindRows = db.prepare(`
    SELECT
      kind,
      COUNT(*) AS calls,
      COALESCE(SUM(input_tokens), 0) AS input_tokens,
      COALESCE(SUM(output_tokens), 0) AS output_tokens,
      COALESCE(SUM(total_tokens), 0) AS total_tokens
    FROM token_usage${filter.clause}
    GROUP BY kind
  `).all(...filter.params) as unknown[];
  const kindMap = new Map<string, Omit<TokenUsageKindSummaryDTO, 'kind'>>();
  for (const row of kindRows) {
    const record = isRecord(row) ? row : {};
    kindMap.set(asString(record.kind), {
      calls: asNumber(record.calls),
      inputTokens: asNumber(record.input_tokens),
      outputTokens: asNumber(record.output_tokens),
      totalTokens: asNumber(record.total_tokens),
    });
  }
  const byKind: TokenUsageKindSummaryDTO[] = TOKEN_USAGE_KINDS
    .filter(kind => kindMap.has(kind))
    .map(kind => ({ kind, ...(kindMap.get(kind) as Omit<TokenUsageKindSummaryDTO, 'kind'>) }));
  const record = isRecord(totals) ? totals : {};
  return {
    calls: asNumber(record.calls),
    inputTokens: asNumber(record.input_tokens),
    outputTokens: asNumber(record.output_tokens),
    totalTokens: asNumber(record.total_tokens),
    successCalls: asNumber(record.success_calls),
    fallbackCalls: asNumber(record.fallback_calls),
    errorCalls: asNumber(record.error_calls),
    firstAt: record.first_at ? asString(record.first_at) : null,
    lastAt: record.last_at ? asString(record.last_at) : null,
    byKind,
  };
}
