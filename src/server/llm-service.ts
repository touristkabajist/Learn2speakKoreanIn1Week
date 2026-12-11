// ABOUTME: Host LLM 编排：模型目录与默认选择、引导画像分析、每日课程（流式生成）与周测生成、结构校验与离线降级。

import type { HostClient, ModelCatalog, ModelCatalogEntry } from '../../sdk/host.mjs';
import {
  asNumber,
  asString,
  clampScore,
  isDimension,
  isRecord,
  WEEKLY_TEST_QUESTION_COUNT,
  type ClozeItemDTO,
  type ExampleDTO,
  type SkillDTO,
  type TestDTO,
  type TestQuestionDTO,
  type TestQuestionType,
} from '../contracts/domain';
import { errorCodeOf } from './db';
import { fallbackLesson, fallbackTest } from './fallback-content';
import { streamJsonObject } from './llm-stream';
import { nullLedger, recordLlmFailure, recordLlmSuccess, type TokenLedger } from './token-ledger';
import { heuristicCorpusSources, sanitizeCorpusSources } from './corpus-preference';
import {
  buildClassifyPrompt,
  buildCorpusExtractPrompt,
  buildLessonPrompt,
  buildOnboardingPrompt,
  buildTestPrompt,
  classifySchema,
  corpusExtractSchema,
  CORPUS_SOURCE_LABELS,
  onboardingSchema,
  testSchema,
} from './llm-prompts';

type LlmHost = Pick<HostClient, 'llm' | 'capabilities'>;

export interface LessonContext {
  today: string;
  nativeLabel: string;
  knownLanguages: string[];
  korean: SkillDTO;
  corpusSources: string[];
  corpusNote: string;
  pastTopics: string[];
  /** 重新生成时用户自然语言描述的学习需求，缺省表示无特定需求。 */
  userRequest?: string;
}

export interface GeneratedSkillSeed {
  langCode: string;
  label: string;
  listening: number;
  reading: number;
  writing: number;
  speaking: number;
  evidence: string;
}

export interface OnboardingAnalysis {
  nativeLanguage: string;
  nativeLabel: string;
  skills: GeneratedSkillSeed[];
  source: 'llm' | 'heuristic';
  errorCode: string;
}

export interface ConfirmedNative {
  code: string;
  label: string;
}

export interface NativeClassification {
  kind: 'single' | 'ambiguous' | 'unknown';
  candidates: Array<{ code: string; label: string }>;
  evidence: string;
  source: 'llm' | 'heuristic';
  errorCode: string;
}

export interface GeneratedWord {
  term: string;
  romanization: string;
  origin: string;
  explanation: string;
  examples: ExampleDTO[];
}

export interface GeneratedLesson {
  topic: string;
  sourceStyle: string;
  passage: string;
  cloze: ClozeItemDTO[];
  words: GeneratedWord[];
  model: string;
  requestId: string;
  status: 'ready' | 'fallback';
  errorCode: string;
}

export interface GeneratedTest {
  questions: TestQuestionDTO[];
  model: string;
  requestId: string;
  fallback: boolean;
  errorCode: string;
}

export { CORPUS_SOURCE_LABELS };

const CATALOG_TTL_MS = 5 * 60 * 1000;
let catalogCache: { at: number; catalog: ModelCatalog } | null = null;

async function getTextCatalog(host: LlmHost): Promise<ModelCatalog> {
  if (catalogCache && Date.now() - catalogCache.at < CATALOG_TTL_MS) return catalogCache.catalog;
  const catalog = await host.llm.listModels({ kind: 'text' });
  catalogCache = { at: Date.now(), catalog };
  return catalog;
}

function textModels(catalog: ModelCatalog): ModelCatalogEntry[] {
  return catalog.models.filter(model => model.kinds.includes('text'));
}

export function pickDefaultModel(catalog: ModelCatalog): string | null {
  const models = textModels(catalog);
  const preferred = models.find(model => model.id === 'doubao-seed-evolving')
    ?? models.find(model => model.id.includes('doubao-seed-evolving'));
  if (preferred) return preferred.id;
  if (catalog.defaults.text) return catalog.defaults.text;
  return models[0]?.id ?? null;
}

export async function resolveModelId(host: LlmHost, storedId: string | null): Promise<{ modelId: string | null; catalog: ModelCatalog }> {
  const catalog = await getTextCatalog(host);
  const models = textModels(catalog);
  if (storedId && models.some(model => model.id === storedId)) return { modelId: storedId, catalog };
  return { modelId: pickDefaultModel(catalog), catalog };
}

export async function listModelInfos(host: LlmHost, storedId: string | null) {
  const { modelId, catalog } = await resolveModelId(host, storedId);
  const defaultId = pickDefaultModel(catalog);
  return {
    selectedId: modelId,
    models: textModels(catalog).map(model => ({
      id: model.id,
      source: model.source,
      webSearch: model.webSearch === true,
      selected: model.id === modelId,
      isDefault: model.id === defaultId,
    })),
  };
}

async function ensureLlmAvailable(host: LlmHost): Promise<void> {
  const reply = await host.capabilities.list({ domain: 'llm' });
  const declared = reply.capabilities.some(item => item.domain === 'llm' && item.status === 'available');
  if (!declared) throw Object.assign(new Error('LLM capability is not available for this workbench'), { code: 'LLM_NOT_AVAILABLE' });
}

function modelOption(modelId: string | null): { model?: string } {
  return modelId ? { model: modelId } : {};
}

// ---------- 引导画像分析 ----------

const LANGUAGE_HINTS: Array<{ keywords: string[]; code: string; label: string }> = [
  { keywords: ['中文', '汉语', '普通话', '国语', '粤语', 'chinese', 'mandarin', 'cantonese'], code: 'zh-CN', label: '中文' },
  { keywords: ['英语', '英文', 'english'], code: 'en', label: 'English' },
  { keywords: ['日语', '日本語', 'japanese'], code: 'ja', label: '日本語' },
  { keywords: ['韩语', '韩国语', '한국어', 'korean', 'topik'], code: 'ko', label: '한국어' },
  { keywords: ['西班牙语', 'español', 'spanish'], code: 'es', label: 'Español' },
  { keywords: ['法语', 'français', 'french'], code: 'fr', label: 'Français' },
  { keywords: ['德语', 'deutsch', 'german'], code: 'de', label: 'Deutsch' },
  { keywords: ['俄语', 'русский', 'russian'], code: 'ru', label: 'Русский' },
];

function detectLanguage(text: string): { code: string; label: string } | null {
  const lower = text.toLowerCase();
  for (const hint of LANGUAGE_HINTS) {
    if (hint.keywords.some(keyword => lower.includes(keyword.toLowerCase()))) {
      return { code: hint.code, label: hint.label };
    }
  }
  return null;
}

function heuristicOnboarding(nativeText: string, otherText: string, errorCode: string): OnboardingAnalysis {
  const native = detectLanguage(nativeText) ?? { code: 'unknown', label: nativeText.trim().slice(0, 24) || 'Unknown' };
  const skills: GeneratedSkillSeed[] = [{
    langCode: native.code,
    label: native.label,
    listening: 92, reading: 92, writing: 86, speaking: 88,
    evidence: '母语（用户自述）',
  }];
  const seen = new Set([native.code]);
  for (const segment of otherText.split(/[，,；;、\n]+/).map(item => item.trim()).filter(Boolean)) {
    const detected = detectLanguage(segment);
    if (detected && !seen.has(detected.code)) {
      seen.add(detected.code);
      const strong = /(雅思|托福|gre|toefl|ielts|hsk|topik|托业|toeic|专业|母语|水平测试|六级|专八)/i.test(segment);
      skills.push({
        langCode: detected.code,
        label: detected.label,
        listening: strong ? 68 : 48,
        reading: strong ? 70 : 50,
        writing: strong ? 60 : 40,
        speaking: strong ? 58 : 38,
        evidence: segment.slice(0, 80),
      });
    }
  }
  if (!seen.has('ko')) {
    skills.push({
      langCode: 'ko',
      label: '한국어 / Korean',
      listening: 10, reading: 10, writing: 8, speaking: 8,
      evidence: '未提供韩语证据，按零基础保守估计',
    });
  }
  return { nativeLanguage: native.code, nativeLabel: native.label, skills, source: 'heuristic', errorCode };
}

function applyConfirmedNative(analysis: OnboardingAnalysis, confirmed: ConfirmedNative): OnboardingAnalysis {
  const skills = analysis.skills.filter(skill => skill.langCode !== confirmed.code);
  skills.unshift({
    langCode: confirmed.code,
    label: confirmed.label,
    listening: 92, reading: 92, writing: 86, speaking: 88,
    evidence: '母语（用户在欢迎向导中确认）',
  });
  return { ...analysis, nativeLanguage: confirmed.code, nativeLabel: confirmed.label, skills };
}

export async function analyzeOnboarding(
  host: LlmHost,
  nativeText: string,
  otherText: string,
  confirmed: ConfirmedNative | undefined,
  ledger: TokenLedger = nullLedger,
): Promise<OnboardingAnalysis> {
  const analysis = await analyzeOnboardingInternal(host, nativeText, otherText, ledger);
  return confirmed ? applyConfirmedNative(analysis, confirmed) : analysis;
}

async function analyzeOnboardingInternal(host: LlmHost, nativeText: string, otherText: string, ledger: TokenLedger): Promise<OnboardingAnalysis> {
  try {
    await ensureLlmAvailable(host);
    const { modelId } = await resolveModelId(host, null);
    const result = await host.llm.generateObject({
      ...modelOption(modelId),
      prompt: buildOnboardingPrompt(nativeText, otherText),
      schema: onboardingSchema,
    });
    const object = result.object;
    if (!isRecord(object) || !Array.isArray(object.languages)) {
      throw Object.assign(new Error('onboarding schema mismatch'), { code: 'LLM_SCHEMA_MISMATCH' });
    }
    const skills: GeneratedSkillSeed[] = object.languages.map((item): GeneratedSkillSeed | null => {
      if (!isRecord(item)) return null;
      return {
        langCode: asString(item.langCode, 'unknown').slice(0, 24),
        label: asString(item.label, asString(item.langCode, 'Unknown')).slice(0, 48),
        listening: clampScore(asNumber(item.listening)),
        reading: clampScore(asNumber(item.reading)),
        writing: clampScore(asNumber(item.writing)),
        speaking: clampScore(asNumber(item.speaking)),
        evidence: asString(item.evidence, '模型推断').slice(0, 120),
      };
    }).filter((item): item is GeneratedSkillSeed => item !== null);
    if (!skills.some(skill => skill.langCode === 'ko')) {
      skills.push({ langCode: 'ko', label: '한국어 / Korean', listening: 10, reading: 10, writing: 8, speaking: 8, evidence: '模型未返回韩语，按零基础保守估计' });
    }
    recordLlmSuccess(ledger, 'onboarding_analysis', result);
    return {
      nativeLanguage: asString(object.nativeLanguage, 'unknown').slice(0, 24),
      nativeLabel: asString(object.nativeLabel, nativeText.trim().slice(0, 24)).slice(0, 48),
      skills,
      source: 'llm',
      errorCode: '',
    };
  } catch (error) {
    recordLlmFailure(ledger, 'onboarding_analysis', error, 'fallback');
    return heuristicOnboarding(nativeText, otherText, errorCodeOf(error, 'LLM_UNAVAILABLE'));
  }
}

// ---------- 欢迎向导：母语自然语言分类 ----------

function heuristicClassify(text: string, errorCode: string): NativeClassification {
  const seen = new Map<string, { code: string; label: string }>();
  for (const segment of text.split(/[，,；;、\n.。/]+/).map(item => item.trim()).filter(Boolean)) {
    const detected = detectLanguage(segment);
    if (detected && !seen.has(detected.code)) seen.set(detected.code, detected);
  }
  const candidates = [...seen.values()];
  const kind: NativeClassification['kind'] = candidates.length === 0 ? 'unknown' : candidates.length === 1 ? 'single' : 'ambiguous';
  return {
    kind,
    candidates,
    evidence: kind === 'unknown' ? '未匹配到常用语言关键词，转手动选择' : '本地关键词启发式识别',
    source: 'heuristic',
    errorCode,
  };
}

export async function classifyNativeLanguage(host: LlmHost, text: string, ledger: TokenLedger = nullLedger): Promise<NativeClassification> {
  try {
    await ensureLlmAvailable(host);
    const { modelId } = await resolveModelId(host, null);
    const result = await host.llm.generateObject({
      ...modelOption(modelId),
      prompt: buildClassifyPrompt(text),
      schema: classifySchema,
    });
    const object = result.object;
    if (!isRecord(object) || !Array.isArray(object.languages)) {
      throw Object.assign(new Error('classify schema mismatch'), { code: 'LLM_SCHEMA_MISMATCH' });
    }
    const candidates = object.languages.map((item): { code: string; label: string } | null => {
      if (!isRecord(item)) return null;
      const code = asString(item.code).slice(0, 24);
      if (!code) return null;
      return { code, label: asString(item.label, code).slice(0, 48) };
    }).filter((item): item is { code: string; label: string } => item !== null);
    const kind: NativeClassification['kind'] = candidates.length === 0 ? 'unknown' : candidates.length === 1 ? 'single' : 'ambiguous';
    recordLlmSuccess(ledger, 'onboarding_classify', result);
    return { kind, candidates, evidence: asString(object.reasoning, '模型识别'), source: 'llm', errorCode: '' };
  } catch (error) {
    recordLlmFailure(ledger, 'onboarding_classify', error, 'fallback');
    return heuristicClassify(text, errorCodeOf(error, 'LLM_UNAVAILABLE'));
  }
}

// ---------- 课程偏好：自然语言 → 语料来源标签提取 ----------

export interface CorpusExtraction {
  /** 白名单内的语料来源标签键，空数组表示用户偏好未匹配任何语料类型。 */
  sources: string[];
  source: 'llm' | 'heuristic';
  errorCode: string;
}

/**
 * 把设置页自然语言偏好提取为语料来源标签。
 * LLM 成功时以模型返回为准（白名单归一 + 去重 + 上限 10）；任何失败都降级为本地关键词启发式，
 * 保证偏好保存不被宿主可用性阻断，失败以 fallback 状态零 token 留痕。
 */
export async function extractCorpusSources(
  host: LlmHost,
  note: string,
  ledger: TokenLedger = nullLedger,
): Promise<CorpusExtraction> {
  try {
    await ensureLlmAvailable(host);
    const { modelId } = await resolveModelId(host, null);
    const result = await host.llm.generateObject({
      ...modelOption(modelId),
      prompt: buildCorpusExtractPrompt(note),
      schema: corpusExtractSchema,
    });
    const object = result.object;
    if (!isRecord(object) || !Array.isArray(object.sources)) {
      throw Object.assign(new Error('corpus extract schema mismatch'), { code: 'LLM_SCHEMA_MISMATCH' });
    }
    recordLlmSuccess(ledger, 'preference_extract', result);
    return { sources: sanitizeCorpusSources(object.sources), source: 'llm', errorCode: '' };
  } catch (error) {
    recordLlmFailure(ledger, 'preference_extract', error, 'fallback');
    return {
      sources: heuristicCorpusSources(note),
      source: 'heuristic',
      errorCode: errorCodeOf(error, 'LLM_UNAVAILABLE'),
    };
  }
}

// ---------- 结构校验 ----------

function validateLesson(object: unknown): Omit<GeneratedLesson, 'model' | 'requestId' | 'status' | 'errorCode'> | null {
  if (!isRecord(object) || typeof object.passage !== 'string' || !Array.isArray(object.cloze) || !Array.isArray(object.words)) return null;
  const cloze: ClozeItemDTO[] = object.cloze.map((item, index): ClozeItemDTO | null => {
    if (!isRecord(item)) return null;
    return {
      blankId: asString(item.blankId, `c${index + 1}`),
      sentence: asString(item.sentence),
      answer: asString(item.answer),
      hint: asString(item.hint),
    };
  }).filter((item): item is ClozeItemDTO => item !== null && item.sentence.length > 0 && item.answer.length > 0);
  const words: GeneratedWord[] = object.words.map((item): GeneratedWord | null => {
    if (!isRecord(item) || typeof item.term !== 'string' || item.term.length === 0) return null;
    const examples = Array.isArray(item.examples) ? item.examples.map((example): ExampleDTO | null => {
      if (!isRecord(example)) return null;
      return { korean: asString(example.korean), translation: asString(example.translation), note: asString(example.note) };
    }).filter((example): example is ExampleDTO => example !== null && example.korean.length > 0) : [];
    return {
      term: item.term,
      romanization: asString(item.romanization),
      origin: asString(item.origin),
      explanation: asString(item.explanation),
      examples,
    };
  }).filter((item): item is GeneratedWord => item !== null && item.examples.length > 0);
  if (cloze.length < 3 || words.length < 4 || object.passage.length < 120) return null;
  return { topic: asString(object.topic, '今日一课'), sourceStyle: asString(object.sourceStyle), passage: object.passage, cloze, words };
}

function validateTest(object: unknown): TestQuestionDTO[] | null {
  if (!isRecord(object) || !Array.isArray(object.questions)) return null;
  const questions: TestQuestionDTO[] = object.questions.map((item, index): TestQuestionDTO | null => {
    if (!isRecord(item)) return null;
    const type = asString(item.type);
    const dimension = asString(item.dimension);
    if (type !== 'cloze' && type !== 'choice' && type !== 'dialogue') return null;
    if (!isDimension(dimension)) return null;
    const choices = Array.isArray(item.choices) ? item.choices.map(choice => asString(choice)).filter(choice => choice.length > 0) : null;
    const answer = asString(item.answer);
    if (answer.length === 0) return null;
    const listenText = typeof item.listenText === 'string' && item.listenText.trim().length > 0
      ? item.listenText.trim().slice(0, 500)
      : null;
    const validChoices = choices && choices.length > 0 ? choices : null;
    // 题型兜底：听力必须是带选项的选择题（配合音频作答），口语必须是无选项自由作答题（录音转写才有落点）。
    if (dimension === 'listening' && (!validChoices || validChoices.length < 3 || !listenText)) return null;
    if (dimension === 'speaking' && validChoices !== null) return null;
    if (dimension !== 'listening' && listenText !== null) return null;
    return {
      id: asString(item.id, `q${index + 1}`),
      type: type as TestQuestionType,
      dimension,
      prompt: asString(item.prompt),
      choices: validChoices,
      answer,
      explanation: asString(item.explanation),
      listenText: dimension === 'listening' ? listenText : null,
      audioPath: null,
    };
  }).filter((item): item is TestQuestionDTO => item !== null);
  // 每周测评固定 8 题（四维各 2 题），题量不符视为结构不合格并触发离线降级。
  return questions.length === WEEKLY_TEST_QUESTION_COUNT ? questions : null;
}

// ---------- 生成入口（失败自动离线降级） ----------

export async function generateLesson(host: LlmHost, modelId: string | null, ctx: LessonContext, ledger: TokenLedger = nullLedger): Promise<GeneratedLesson> {
  try {
    await ensureLlmAvailable(host);
    // 流式生成：分片持续到达降低弱网长连接被中断/挂到 120 秒硬超时的概率，服务端聚合 JSON 后再做结构校验。
    // 显式 reasoning:off 避免输出 token 消耗在隐藏思考上，缩短生成时长、降低上游 deadline abort 概率。
    const result = await streamJsonObject(host, { ...modelOption(modelId), prompt: buildLessonPrompt(ctx), reasoning: 'off' });
    const parsed = validateLesson(result.object);
    if (!parsed) throw Object.assign(new Error('lesson schema mismatch'), { code: 'LLM_SCHEMA_MISMATCH' });
    recordLlmSuccess(ledger, 'daily_lesson', result);
    return { ...parsed, model: result.model, requestId: result.requestId, status: 'ready', errorCode: '' };
  } catch (error) {
    recordLlmFailure(ledger, 'daily_lesson', error, 'fallback', modelId ?? '');
    const fallback = fallbackLesson();
    return { ...fallback, model: modelId ?? 'fallback', requestId: '', status: 'fallback', errorCode: errorCodeOf(error, 'LLM_UNAVAILABLE') };
  }
}

export async function generateWeeklyTest(host: LlmHost, modelId: string | null, ctx: LessonContext, recentTerms: string[], recentTopics: string[], ledger: TokenLedger = nullLedger): Promise<GeneratedTest> {
  try {
    await ensureLlmAvailable(host);
    const result = await host.llm.generateObject({
      ...modelOption(modelId),
      prompt: buildTestPrompt(ctx, recentTerms, recentTopics),
      schema: testSchema,
    });
    const questions = validateTest(result.object);
    if (!questions) throw Object.assign(new Error('test schema mismatch'), { code: 'LLM_SCHEMA_MISMATCH' });
    recordLlmSuccess(ledger, 'weekly_test', result);
    return { questions, model: result.model, requestId: result.requestId, fallback: false, errorCode: '' };
  } catch (error) {
    recordLlmFailure(ledger, 'weekly_test', error, 'fallback', modelId ?? '');
    return { ...fallbackTest(), model: modelId ?? 'fallback', requestId: '', fallback: true, errorCode: errorCodeOf(error, 'LLM_UNAVAILABLE') };
  }
}
