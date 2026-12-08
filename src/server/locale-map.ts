// ABOUTME: 母语 BCP-47 代码到界面语言的映射；不支持的母语回退英语，纯函数可单测。

import type { Locale } from '../contracts/domain';

export const SUPPORTED_LOCALES: readonly Locale[] = ['zh-CN', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];

/**
 * 引导确认母语后调用：把分析得到的母语代码（如 zh-CN、en-US、ja、ko）映射为界面语言。
 * 中文各变体统一使用简体中文词典；无法识别或暂无词典的语言回退英语。
 */
export function mapNativeToUiLocale(nativeCode: string): Locale {
  const code = nativeCode.trim().toLowerCase();
  if (!code) return 'en';
  if (code.startsWith('zh')) return 'zh-CN';
  const primary = code.split('-')[0];
  const matched = SUPPORTED_LOCALES.find(locale => locale.toLowerCase() === primary || locale.toLowerCase() === code);
  return matched ?? 'en';
}
