// ABOUTME: 练习模块纯函数：每 5 轮焦点检测判定、导师系统提示词构造，不访问数据库或 Host。

import type { Locale, SkillDTO } from '../contracts/domain';

/** 每满 5 个用户轮次触发一次“是否仍在韩语练习”的焦点检测。 */
export function isFocusCheckTurn(userTurns: number): boolean {
  return Number.isInteger(userTurns) && userTurns > 0 && userTurns % 5 === 0;
}

/** 从决策模型返回中稳妥提取 0-1 的 noul 分值，无法判定时按“未跑偏”处理，避免误打扰。 */
export function noulScore(answer: unknown): number {
  if (typeof answer === 'number' && Number.isFinite(answer)) return answer;
  if (answer !== null && typeof answer === 'object') {
    const record = answer as Record<string, unknown>;
    for (const key of ['noul', 'score', 'value']) {
      if (typeof record[key] === 'number' && Number.isFinite(record[key])) return record[key] as number;
    }
  }
  return 1;
}

export function buildTutorSystemPrompt(nativeLabel: string, locale: Locale, korean: SkillDTO | null): string {
  const level = korean
    ? `听${korean.listening}/读${korean.reading}/写${korean.writing}/说${korean.speaking}`
    : '未知（按零基础入门处理）';
  return [
    'You are a friendly Korean-language tutor inside the Korean Sprint learning app.',
    `The learner's native language is "${nativeLabel}" (interface locale: ${locale}).`,
    `Current Korean ability scores (0-100, listening/reading/writing/speaking): ${level}.`,
    'Conversation rules:',
    '1. The goal is improving the learner’s Korean. Keep Korean as the main practice language; adjust difficulty to the current level.',
    '2. Reply concisely (under 120 words). Gently correct Korean mistakes and explain grammar or vocabulary in the learner’s native language when helpful.',
    '3. Always end with a follow-up question in Korean to keep the conversation going.',
    '4. Stay on Korean learning topics: daily scenarios, TOPIK-style usage, vocabulary, grammar, situational dialogue. Refuse off-topic requests politely and steer back to Korean practice.',
  ].join('\n');
}
