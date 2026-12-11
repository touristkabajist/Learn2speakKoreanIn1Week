// ABOUTME: Token 用量路由：设置页流水查询（年月日日期闭区间过滤）与单条/批量删除，删除入参经契约校验。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import { isDateKey, isTokenUsageDeleteInput } from '../contracts/domain';
import type { Db } from './db';
import {
  deleteTokenUsageEntries,
  getTokenUsageSummary,
  listTokenUsage,
  normalizeTokenLimit,
  TOKEN_USAGE_MAX_LIMIT,
} from './token-ledger';

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

export function registerTokenUsageRoute(app: WorkbenchServer): void {
  app.route('GET', '/api/token-usage', ({ database, url }) => {
    const db: Db = database;
    const limit = normalizeTokenLimit(url.searchParams.get('limit'));
    const rawFrom = url.searchParams.get('from');
    const rawTo = url.searchParams.get('to');
    const from = rawFrom === null ? null : rawFrom;
    const to = rawTo === null ? null : rawTo;
    if ((from !== null && !isDateKey(from)) || (to !== null && !isDateKey(to))) {
      throw invalid('日期参数格式不正确，需要 YYYY-MM-DD', 'TOKEN_USAGE_QUERY_INVALID');
    }
    if (from !== null && to !== null && from > to) {
      throw invalid('起始日期不能晚于结束日期', 'TOKEN_USAGE_QUERY_INVALID');
    }
    return {
      summary: getTokenUsageSummary(db, from, to),
      entries: listTokenUsage(db, limit, from, to),
    };
  });

  // 单条删除传单元素 ids；多选/全选删除传当前筛选结果的 id 列表，服务端去重并截断到上限。
  app.route('POST', '/api/token-usage/delete', ({ body, database }) => {
    if (!isTokenUsageDeleteInput(body)) {
      throw invalid('删除请求需要非空的记录 id 列表', 'TOKEN_USAGE_DELETE_INVALID');
    }
    if (body.ids.length > TOKEN_USAGE_MAX_LIMIT) {
      throw invalid(`单次最多删除 ${TOKEN_USAGE_MAX_LIMIT} 条记录`, 'TOKEN_USAGE_DELETE_INVALID');
    }
    const db: Db = database;
    const deleted = deleteTokenUsageEntries(db, body.ids);
    return { deleted };
  });
}
