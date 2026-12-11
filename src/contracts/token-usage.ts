// ABOUTME: Token 用量流水跨端 DTO 与运行时校验；浏览器与服务端共用，不依赖 Node/Host SDK。

import { isRecord } from './primitives.ts';

/** 产生 token 消耗的业务场景，与服务端 LLM 调用点一一对应。 */
export const TOKEN_USAGE_KINDS = [
  'onboarding_classify',
  'onboarding_analysis',
  'daily_lesson',
  'weekly_test',
  'practice_chat',
  'focus_check',
  'preference_extract',
] as const;
export type TokenUsageKind = (typeof TOKEN_USAGE_KINDS)[number];

/** success=正常计费调用；fallback=调用失败后切换离线/启发式内容；error=调用失败且错误上抛或静默吞掉。 */
export type TokenUsageStatus = 'success' | 'fallback' | 'error';

const TOKEN_USAGE_STATUSES: readonly TokenUsageStatus[] = ['success', 'fallback', 'error'];

export interface TokenUsageEntryDTO {
  id: number;
  kind: TokenUsageKind;
  model: string;
  requestId: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  status: TokenUsageStatus;
  errorCode: string;
  createdAt: string;
}

export interface TokenUsageKindSummaryDTO {
  kind: TokenUsageKind;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface TokenUsageSummaryDTO {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  successCalls: number;
  fallbackCalls: number;
  errorCalls: number;
  firstAt: string | null;
  lastAt: string | null;
  byKind: TokenUsageKindSummaryDTO[];
}

export interface TokenUsageReportDTO {
  summary: TokenUsageSummaryDTO;
  entries: TokenUsageEntryDTO[];
}

export function isTokenUsageKind(value: unknown): value is TokenUsageKind {
  return typeof value === 'string' && (TOKEN_USAGE_KINDS as readonly string[]).includes(value);
}

export function isTokenUsageStatus(value: unknown): value is TokenUsageStatus {
  return typeof value === 'string' && (TOKEN_USAGE_STATUSES as readonly string[]).includes(value);
}

export function isTokenUsageEntry(value: unknown): value is TokenUsageEntryDTO {
  if (!isRecord(value)) return false;
  return typeof value.id === 'number' &&
    isTokenUsageKind(value.kind) &&
    typeof value.model === 'string' &&
    typeof value.requestId === 'string' &&
    typeof value.inputTokens === 'number' &&
    typeof value.outputTokens === 'number' &&
    typeof value.totalTokens === 'number' &&
    isTokenUsageStatus(value.status) &&
    typeof value.errorCode === 'string' &&
    typeof value.createdAt === 'string';
}

export function isTokenUsageReport(value: unknown): value is TokenUsageReportDTO {
  if (!isRecord(value) || !isRecord(value.summary) || !Array.isArray(value.entries)) return false;
  return value.entries.every(isTokenUsageEntry);
}

/** 批量删除入参：非空正整数 id 列表，单条删除复用同一契约（单元素数组）。 */
export interface TokenUsageDeleteInputDTO {
  ids: number[];
}

export interface TokenUsageDeleteResultDTO {
  deleted: number;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 严格 YYYY-MM-DD 校验：正则 + 真实日期回转（拒绝 2026-02-30 这类不存在的日期）。 */
export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function isTokenUsageDeleteInput(value: unknown): value is TokenUsageDeleteInputDTO {
  if (!isRecord(value) || !Array.isArray(value.ids) || value.ids.length === 0) return false;
  return value.ids.every(id => typeof id === 'number' && Number.isInteger(id) && id > 0);
}
