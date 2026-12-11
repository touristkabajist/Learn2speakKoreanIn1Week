// ABOUTME: 课程偏好纯函数：自然语言偏好的语料标签启发式提取与白名单归一，不访问数据库或 Host，可被 node --test 直接加载。

import { CORPUS_SOURCE_LABELS } from './llm-prompts.ts';

/** 启发式关键词表：LLM 不可用时的离线兜底，顺序即输出标签顺序。 */
const CORPUS_KEYWORD_HINTS: ReadonlyArray<{ key: string; keywords: readonly string[] }> = [
  { key: 'topik', keywords: ['topik', '토픽', '真题', '备考'] },
  { key: 'ebs', keywords: ['ebs'] },
  { key: 'jtbc', keywords: ['jtbc'] },
  { key: 'yonhap', keywords: ['yonhap', '연합', '韩联社'] },
  { key: 'movie', keywords: ['movie', '영화', '电影'] },
  { key: 'drama', keywords: ['drama', '드라마', '韩剧', '肥皂剧', '电视剧'] },
  { key: 'lyrics', keywords: ['lyric', '가사', '歌词'] },
  { key: 'kpop', keywords: ['kpop', 'k-pop', 'k pop', '케이팝'] },
];

/**
 * 离线启发式标签提取：按关键词命中返回白名单内的语料键，大小写不敏感。
 * 与 LLM 提取同口径（白名单 + 去重 + 上限 10 个），保证宿主不可用时偏好链路不中断。
 */
export function heuristicCorpusSources(note: string): string[] {
  const text = note.toLowerCase();
  const hits: string[] = [];
  for (const hint of CORPUS_KEYWORD_HINTS) {
    if (hint.keywords.some(keyword => text.includes(keyword.toLowerCase()))) {
      hits.push(hint.key);
    }
  }
  return hits.slice(0, 10);
}

/** 把任意来源的标签数组归一为白名单内的去重标签，最多 10 个；非法输入返回空数组。 */
export function sanitizeCorpusSources(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const allowed = Object.keys(CORPUS_SOURCE_LABELS);
  return [...new Set(
    values
      .filter((item): item is string => typeof item === 'string')
      .map(item => item.trim())
      .filter(item => item.length > 0 && allowed.includes(item)),
  )].slice(0, 10);
}
