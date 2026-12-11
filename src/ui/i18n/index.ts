// ABOUTME: i18n 聚合入口：8 语言词典、母语名称选项与文案查找，组件只依赖本模块。

import type { Locale, TokenUsageKind } from '../../contracts/domain';
import { zhCN, type Messages } from './zh-CN';
import { en } from './en';
import { ja } from './ja';
import { ko } from './ko';
import { es } from './es';
import { fr } from './fr';
import { de } from './de';
import { ru } from './ru';

export type { Messages };
export type MessageKey = keyof Messages;

const dictionaries: Record<Locale, Messages> = {
  'zh-CN': zhCN,
  en,
  ja,
  ko,
  es,
  fr,
  de,
  ru,
};

export const LOCALE_OPTIONS: Array<{ value: Locale; label: string }> = [
  { value: 'zh-CN', label: '中文（简体）' },
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'ko', label: '한국어' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
  { value: 'de', label: 'Deutsch' },
  { value: 'ru', label: 'Русский' },
];

export function makeT(locale: Locale): (key: MessageKey) => string {
  return (key: MessageKey) => dictionaries[locale]?.[key] ?? dictionaries['zh-CN'][key] ?? key;
}

export const CORPUS_KEYS = ['topik', 'ebs', 'jtbc', 'yonhap', 'movie', 'drama'] as const;
export type CorpusKey = (typeof CORPUS_KEYS)[number];

export function corpusLabelKey(key: string): MessageKey {
  const map: Record<CorpusKey, MessageKey> = {
    topik: 'corpusTopik',
    ebs: 'corpusEbs',
    jtbc: 'corpusJtbc',
    yonhap: 'corpusYonhap',
    movie: 'corpusMovie',
    drama: 'corpusDrama',
  };
  return map[key as CorpusKey] ?? 'corpusTopik';
}

const TOKEN_KIND_LABEL_KEYS: Record<TokenUsageKind, MessageKey> = {
  onboarding_classify: 'tokenKindOnboardingClassify',
  onboarding_analysis: 'tokenKindOnboardingAnalysis',
  daily_lesson: 'tokenKindDailyLesson',
  weekly_test: 'tokenKindWeeklyTest',
  practice_chat: 'tokenKindPracticeChat',
  focus_check: 'tokenKindFocusCheck',
};

export function tokenKindLabelKey(kind: TokenUsageKind): MessageKey {
  return TOKEN_KIND_LABEL_KEYS[kind] ?? 'tokenKindDailyLesson';
}
