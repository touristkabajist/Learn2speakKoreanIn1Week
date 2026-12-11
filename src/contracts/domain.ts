// ABOUTME: 韩语学习工作台跨端 DTO 与运行时输入校验；浏览器与服务端共用，不依赖 Node/Host SDK。
// 设备/练习/复习契约按职责拆到同目录独立模块，此处统一再导出，历史导入路径保持不变。

import { asNumber, asString, isRecord } from './primitives.ts';

export * from './primitives.ts';
export * from './device.ts';
export * from './practice.ts';
export * from './review.ts';
export * from './token-usage.ts';

export type Locale = 'zh-CN' | 'en' | 'ja' | 'ko' | 'es' | 'fr' | 'de' | 'ru';
export type SkillSource = 'onboarding' | 'auto' | 'test';
export type Dimension = 'listening' | 'reading' | 'writing' | 'speaking';
export type Mastery = 'new' | 'learning' | 'mastered';
export type LessonStatus = 'ready' | 'fallback' | 'failed';
export type TestQuestionType = 'cloze' | 'choice' | 'dialogue';

export interface SkillDTO {
  langCode: string;
  label: string;
  listening: number;
  reading: number;
  writing: number;
  speaking: number;
  source: SkillSource;
  updatedAt: string;
}

export interface ProfileDTO {
  nativeLanguage: string;
  nativeLabel: string;
  otherLanguagesText: string;
  createdAt: string;
  updatedAt: string;
}

export interface SettingsDTO {
  uiLanguage: Locale;
  modelId: string | null;
  corpusSources: string[];
  corpusNote: string;
}

export interface ExampleDTO {
  korean: string;
  translation: string;
  note: string;
}

export interface WordDTO {
  id: number;
  term: string;
  romanization: string;
  origin: string;
  explanation: string;
  examples: ExampleDTO[];
  mastery: Mastery;
  dueDate: string;
  reps: number;
  intervalDays: number;
}

export interface ClozeItemDTO {
  blankId: string;
  sentence: string;
  answer: string;
  hint: string;
}

export interface LessonDTO {
  id: number;
  lessonDate: string;
  topic: string;
  sourceStyle: string;
  passage: string;
  cloze: ClozeItemDTO[];
  words: WordDTO[];
  status: LessonStatus;
  model: string;
  errorCode: string;
  completed: boolean;
  xpEarned: number;
  clozeCorrect: number;
  clozeTotal: number;
  createdAt: string;
}

export interface TestQuestionDTO {
  id: string;
  type: TestQuestionType;
  dimension: Dimension;
  prompt: string;
  choices: string[] | null;
  answer: string;
  explanation: string;
  /** 听力题专用：供 TTS 朗读的纯韩语文本；其他维度为 null。 */
  listenText: string | null;
  /** 已生成的听力音频资源相对路径（test-media 目录）；未生成或不可用时为 null。 */
  audioPath: string | null;
}

/** 周测多媒体资源目录 ID，manifest 中声明为 read-write 数据目录。 */
export const TEST_MEDIA_RESOURCE_ID = 'test-media';

/** 每周测评固定题量：四个维度各 2 题，同页作答。 */
export const WEEKLY_TEST_QUESTION_COUNT = 8;

export interface TestDTO {
  questions: TestQuestionDTO[];
  model: string;
  fallback: boolean;
}

export interface StatsDTO {
  xp: number;
  level: number;
  levelProgress: number;
  streak: number;
  daysActive: number;
  wordsNew: number;
  wordsLearning: number;
  wordsMastered: number;
  reviewDue: number;
  weeklyTestDue: boolean;
  lastTestAt: string | null;
  calendar: Array<{ day: string; xp: number }>;
  badges: Array<{ id: string; earned: boolean }>;
}

export interface BootstrapDTO {
  onboarded: boolean;
  profile: ProfileDTO | null;
  skills: SkillDTO[];
  settings: SettingsDTO;
  stats: StatsDTO;
}

export interface ModelInfoDTO {
  id: string;
  source: string;
  webSearch: boolean;
  selected: boolean;
  isDefault: boolean;
}

export interface ModelsDTO {
  models: ModelInfoDTO[];
  selectedId: string | null;
}

export interface TopikLevelDTO {
  band: string;
  bandName: string;
  wordCount: number;
  rangeMin: number;
  rangeMax: number;
  nextThreshold: number | null;
  progress: number;
  newWords: number;
  learningWords: number;
  masteredWords: number;
  effectiveWords: number;
  masteryRate: number;
}

export interface SkillTrendPointDTO {
  takenAt: string;
  listening: number;
  reading: number;
  writing: number;
  speaking: number;
  correct: number;
  total: number;
}

export interface SkillTrendDTO {
  points: SkillTrendPointDTO[];
  current: SkillDTO;
}

export interface AssessmentDTO {
  skills: SkillDTO[];
  topik: TopikLevelDTO;
  trend: SkillTrendDTO;
  tests: Array<{ id: number; takenAt: string; questionCount: number; correctCount: number; model: string }>;
}

export interface TestSubmitDTO {
  answers: Array<{ questionId: string; answer: string }>;
}

export interface LessonCompletionDTO {
  clozeAnswers: Array<{ blankId: string; answer: string }>;
}

/** 历史回看用词条快照：不含 SRS 调度字段，内容来自生成时落库的 words_json 快照。 */
export interface LessonHistoryWordDTO {
  term: string;
  romanization: string;
  origin: string;
  explanation: string;
  examples: ExampleDTO[];
}

/** 当日课程历史条目：归档行来自 daily_lesson_history，活跃行来自 daily_lesson，两者同构输出。 */
export interface LessonHistoryEntryDTO {
  /** 复合键：active:<daily_lesson.id> 或 history:<daily_lesson_history.id>，供列表渲染与视图切换。 */
  key: string;
  id: number;
  lessonDate: string;
  topic: string;
  sourceStyle: string;
  passage: string;
  cloze: ClozeItemDTO[];
  words: LessonHistoryWordDTO[];
  status: LessonStatus;
  model: string;
  errorCode: string;
  completed: boolean;
  createdAt: string;
  isActive: boolean;
  userRequest: string;
}

export interface LessonHistoryDTO {
  lessons: LessonHistoryEntryDTO[];
}

/** 重新生成入参：userRequest 可选，为用户自然语言描述的学习需求；缺省或空串等价于无需求重生成。 */
export interface LessonRegenerateInputDTO {
  userRequest?: string;
}

export function isLessonRegenerateInput(value: unknown): value is LessonRegenerateInputDTO {
  if (!isRecord(value)) return false;
  if (!('userRequest' in value)) return true;
  return value.userRequest === undefined || typeof value.userRequest === 'string';
}

export interface OnboardingInputDTO {
  nativeText?: string;
  otherText: string;
  nativeCode?: string;
  nativeLabel?: string;
}

export type NativeVerdictKind = 'single' | 'ambiguous' | 'unknown';

export interface NativeCandidateDTO {
  code: string;
  label: string;
  uiLocale: Locale;
}

export interface NativeClassifyDTO {
  kind: NativeVerdictKind;
  candidates: NativeCandidateDTO[];
  evidence: string;
  source: 'llm' | 'heuristic';
  errorCode: string;
}

export interface SettingsPatchDTO {
  uiLanguage?: Locale;
  modelId?: string | null;
  corpusSources?: string[];
  corpusNote?: string;
}

const LOCALES: readonly Locale[] = ['zh-CN', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];
const DIMENSIONS: readonly Dimension[] = ['listening', 'reading', 'writing', 'speaking'];

export function clampScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

export function isDimension(value: unknown): value is Dimension {
  return typeof value === 'string' && (DIMENSIONS as readonly string[]).includes(value);
}

export function normalizeAnswer(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** 统计同页测评中已作答（非空白）题目数，用于进度提示与交卷确认。 */
export function countAnsweredQuestions(ids: string[], answers: Record<string, string>): number {
  return ids.filter(id => typeof answers[id] === 'string' && answers[id].trim().length > 0).length;
}

export function isOnboardingInput(value: unknown): value is OnboardingInputDTO {
  if (!isRecord(value) || typeof value.otherText !== 'string') return false;
  const hasFreeText = typeof value.nativeText === 'string' && value.nativeText.trim().length > 0;
  const hasConfirmed = typeof value.nativeCode === 'string' && value.nativeCode.trim().length > 0 &&
    typeof value.nativeLabel === 'string' && value.nativeLabel.trim().length > 0;
  return hasFreeText || hasConfirmed;
}

export function isClassifyInput(value: unknown): value is { text: string } {
  return isRecord(value) && typeof value.text === 'string' && value.text.trim().length > 0;
}

export function isNativeClassify(value: unknown): value is NativeClassifyDTO {
  if (!isRecord(value)) return false;
  const kind = value.kind;
  if (kind !== 'single' && kind !== 'ambiguous' && kind !== 'unknown') return false;
  if (!Array.isArray(value.candidates)) return false;
  const candidatesOk = value.candidates.every(item => isRecord(item) &&
    typeof item.code === 'string' && typeof item.label === 'string' && isLocale(item.uiLocale));
  return candidatesOk && typeof value.evidence === 'string';
}

export function isSettingsPatch(value: unknown): value is SettingsPatchDTO {
  if (!isRecord(value)) return false;
  if ('uiLanguage' in value && !isLocale(value.uiLanguage)) return false;
  if ('modelId' in value && value.modelId !== null && typeof value.modelId !== 'string') return false;
  if ('corpusSources' in value) {
    if (!Array.isArray(value.corpusSources) || value.corpusSources.some(item => typeof item !== 'string')) return false;
  }
  if ('corpusNote' in value && typeof value.corpusNote !== 'string') return false;
  return true;
}

export function isLessonCompletion(value: unknown): value is LessonCompletionDTO {
  if (!isRecord(value) || !Array.isArray(value.clozeAnswers)) return false;
  return value.clozeAnswers.every(item => isRecord(item) &&
    typeof item.blankId === 'string' && typeof item.answer === 'string');
}

export function isTestSubmit(value: unknown): value is TestSubmitDTO {
  if (!isRecord(value) || !Array.isArray(value.answers)) return false;
  return value.answers.every(item => isRecord(item) &&
    typeof item.questionId === 'string' && typeof item.answer === 'string');
}

export function isExample(value: unknown): value is ExampleDTO {
  if (!isRecord(value)) return false;
  return typeof value.korean === 'string' && typeof value.translation === 'string' &&
    typeof value.note === 'string';
}

export function parseExamples(value: unknown): ExampleDTO[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isExample).map(item => ({
    korean: item.korean,
    translation: item.translation,
    note: item.note,
  }));
}
