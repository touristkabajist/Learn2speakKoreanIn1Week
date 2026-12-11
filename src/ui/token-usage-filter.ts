// ABOUTME: Token 用量日期筛选纯函数：原生 input[type=date] 取值归一化、严格 YYYY-MM-DD 日期键校验、
// 区间合法性、筛选态判定与查询路径构造；无 React/Node 运行时依赖，可被 node --test 直接加载。
// 筛选条的开始/结束日期各是一个原生日期选择器，值只有 ''（未选择）或 YYYY-MM-DD 两种形态，
// 本模块负责把它们收敛为与服务端 from/to 闭区间参数同口径的 TokenDateFilter。

/** applied 筛选状态：null 表示该侧不限制，与服务端 from/to 闭区间参数同口径。 */
export interface TokenDateFilter {
  from: string | null;
  to: string | null;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** 严格 YYYY-MM-DD 校验：正则 + 真实日期回转（拒绝 2026-02-30 这类不存在的日期），与契约层 isDateKey 同实现。 */
export function isValidDateKey(value: string): boolean {
  if (!DATE_KEY_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

/**
 * 把原生 input[type=date] 的原始值归一为日期键或 null：
 * 空串（含纯空白）返回 null，表示该侧不限制；合法 YYYY-MM-DD 原样返回；
 * 残缺或非法输入返回 null 而不是抛错，调用方结合原始值非空即可识别为表单错误并拦截，绝不带着脏值发请求。
 */
export function normalizeDateInput(raw: string): string | null {
  const value = raw.trim();
  if (value === '') return null;
  return isValidDateKey(value) ? value : null;
}

/** 双侧都存在时起始不得晚于结束（日期键字典序即时间序）；单侧或全空始终合法。 */
export function isDateRangeValid(filter: TokenDateFilter): boolean {
  if (filter.from === null || filter.to === null) return true;
  return filter.from <= filter.to;
}

/** 是否存在任一筛选侧；用于区分「全表无记录」与「筛选结果为空」两种空态。 */
export function hasDateFilter(filter: TokenDateFilter): boolean {
  return filter.from !== null || filter.to !== null;
}

/** 构造流水查询路径：固定 limit 页长，存在筛选时按 from/to 顺序追加闭区间参数，保证筛选态与请求参数一一对应。 */
export function buildTokenUsagePath(filter: TokenDateFilter, limit: number): string {
  const params = new URLSearchParams();
  params.set('limit', String(limit));
  if (filter.from !== null) params.set('from', filter.from);
  if (filter.to !== null) params.set('to', filter.to);
  return `/api/token-usage?${params.toString()}`;
}
