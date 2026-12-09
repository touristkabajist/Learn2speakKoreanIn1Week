// ABOUTME: 测评纯函数模块：TOPIK 掌握度计算与四维趋势解析，无运行时内部依赖，可独立单测。

import type { Mastery, SkillTrendPointDTO } from '../contracts/domain';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function integer(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'bigint') return Number(value);
  return fallback;
}

/** 自动评分原始输入：全部来自可查询的学习行为计数。 */
export interface AutoScoreInputs {
  lessonsCompleted: number;
  touchedWords: number;
  clozeAccuracy: number;
  reviews: number;
  tests: number;
  practiceTurns: number;
  streak: number;
}

export interface RawScores {
  listening: number;
  reading: number;
  writing: number;
  speaking: number;
}

/**
 * 自动评分 raw 公式（纯函数）：课程/挖空/复习/测评/练习对话/连续打卡六类学习行为映射到四维，
 * 练习模块（韩语导师聊天/语音/附件的用户输出轮次）贡献听说读写，口语权重最高。
 */
export function computeRawScores(input: AutoScoreInputs): RawScores {
  const { lessonsCompleted, touchedWords, clozeAccuracy, reviews, tests, practiceTurns, streak } = input;
  return {
    reading: 12 + lessonsCompleted * 4 + touchedWords * 0.4 + clozeAccuracy * 35 + practiceTurns * 0.4,
    writing: 10 + reviews * 0.6 + tests * 6 + clozeAccuracy * 20 + practiceTurns * 0.8,
    listening: 8 + lessonsCompleted * 2 + tests * 8 + practiceTurns * 0.5,
    speaking: 8 + tests * 7 + streak * 1.5 + practiceTurns * 1.2,
  };
}

/** 指数移动平均式平滑：新证据按 weightRaw 融入历史分，避免单次行为主导能力评估。 */
export function blendScore(previous: number, raw: number, weightRaw: number): number {
  return clampScore(previous * (1 - weightRaw) + raw * weightRaw);
}

/** 按掌握状态计算有效词汇（mastered 全计、learning 半计、new 不计）与掌握率。 */
export function computeMastery(counts: Record<Mastery, number>): { effectiveWords: number; masteryRate: number } {
  const wordCount = counts.new + counts.learning + counts.mastered;
  const effectiveWords = counts.mastered + counts.learning * 0.5;
  return {
    effectiveWords: Math.round(effectiveWords),
    masteryRate: wordCount > 0 ? Math.round((effectiveWords / wordCount) * 100) / 100 : 0,
  };
}

/** 从 test_record 行还原历次测评的四维得分率（0-100），损坏的 result_json 安全降级为零分点。 */
export function parseTrendPoints(rows: unknown[]): SkillTrendPointDTO[] {
  return rows.map(row => {
    const record = isRecord(row) ? row : {};
    const takenAt = text(record.taken_at);
    let dimensions: Array<{ dimension: string; pct: number }> = [];
    try {
      const parsed = JSON.parse(text(record.result_json, '{}')) as unknown;
      if (isRecord(parsed) && Array.isArray(parsed.dimensions)) {
        dimensions = parsed.dimensions.filter(isRecord).map(item => ({
          dimension: text(item.dimension),
          pct: typeof item.pct === 'number' && Number.isFinite(item.pct) ? item.pct : 0,
        }));
      }
    } catch {
      dimensions = [];
    }
    const pctOf = (dimension: string): number => {
      const found = dimensions.find(item => item.dimension === dimension);
      return clampScore((found?.pct ?? 0) * 100);
    };
    return {
      takenAt,
      listening: pctOf('listening'),
      reading: pctOf('reading'),
      writing: pctOf('writing'),
      speaking: pctOf('speaking'),
      correct: integer(record.correct_count),
      total: integer(record.question_count),
    };
  });
}
