// ABOUTME: 韩语学习工作台跨端 DTO 与运行时输入校验；浏览器与服务端共用，不依赖 Node/Host SDK。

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
}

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
}

export interface AssessmentDTO {
  skills: SkillDTO[];
  topik: TopikLevelDTO;
  tests: Array<{ id: number; takenAt: string; questionCount: number; correctCount: number; model: string }>;
}

export interface ReviewSubmitDTO {
  wordId: number;
  rating: number;
}

export interface TestSubmitDTO {
  answers: Array<{ questionId: string; answer: string }>;
}

export interface LessonCompletionDTO {
  clozeAnswers: Array<{ blankId: string; answer: string }>;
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

export interface PracticeMessageDTO {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  turnIndex: number;
  reminder: boolean;
  createdAt: string;
  attachments: PracticeAttachmentDTO[];
}

export type AttachmentKind = 'image' | 'audio' | 'text';

export interface PracticeAttachmentDTO {
  resourceId: string;
  relativePath: string;
  name: string;
  mime: string;
  kind: AttachmentKind;
  transcript?: string;
}

export interface MediaUploadInputDTO {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  dataBase64: string;
}

export const MAX_UPLOAD_BYTES = 1_000_000;
export const MAX_ATTACHMENTS = 4;

export interface SettingsPatchDTO {
  uiLanguage?: Locale;
  modelId?: string | null;
  corpusSources?: string[];
  corpusNote?: string;
}

const LOCALES: readonly Locale[] = ['zh-CN', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'ru'];
const DIMENSIONS: readonly Dimension[] = ['listening', 'reading', 'writing', 'speaking'];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

export function asNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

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

export function isPracticeAttachment(value: unknown): value is PracticeAttachmentDTO {
  if (!isRecord(value)) return false;
  const kind = value.kind;
  return typeof value.resourceId === 'string' && value.resourceId.length > 0 &&
    typeof value.relativePath === 'string' && value.relativePath.length > 0 &&
    typeof value.name === 'string' && value.name.length > 0 &&
    typeof value.mime === 'string' &&
    (kind === 'image' || kind === 'audio' || kind === 'text') &&
    (value.transcript === undefined || typeof value.transcript === 'string');
}

export function isMediaUploadInput(value: unknown): value is MediaUploadInputDTO {
  if (!isRecord(value)) return false;
  return typeof value.fileName === 'string' && value.fileName.trim().length > 0 &&
    typeof value.mimeType === 'string' && value.mimeType.length > 0 &&
    typeof value.sizeBytes === 'number' && Number.isInteger(value.sizeBytes) &&
    value.sizeBytes > 0 && value.sizeBytes <= MAX_UPLOAD_BYTES &&
    typeof value.dataBase64 === 'string' && value.dataBase64.length > 0;
}

export function isPracticeChatInput(value: unknown): value is { message: string; attachments?: PracticeAttachmentDTO[] } {
  if (!isRecord(value)) return false;
  const message = typeof value.message === 'string' ? value.message : '';
  const attachments = Array.isArray(value.attachments)
    ? value.attachments.filter(isPracticeAttachment)
    : [];
  if (Array.isArray(value.attachments) && attachments.length !== value.attachments.length) return false;
  if (attachments.length > MAX_ATTACHMENTS) return false;
  return message.trim().length > 0 || attachments.length > 0;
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

export function isReviewSubmit(value: unknown): value is ReviewSubmitDTO {
  if (!isRecord(value)) return false;
  return typeof value.wordId === 'number' && Number.isInteger(value.wordId) &&
    typeof value.rating === 'number' && value.rating >= 0 && value.rating <= 3;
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
