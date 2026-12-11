// ABOUTME: LLM 提示词集中维护，按引导画像分析、每日课程、每周测评三个场景构造。
// 每日课程自 0.10.0 起改用 streamText 流式生成（见 llm-stream.ts），Host 不再做 JSON Schema 校验，
// 课程结构约束由本文件提示词与 llm-service.ts 的 validateLesson 双重门禁承担。

import type { SkillDTO } from '../contracts/domain';
import type { LessonContext } from './llm-service';

export const CORPUS_SOURCE_LABELS: Record<string, string> = {
  topik: 'TOPIK 真题',
  ebs: 'EBS 韩语新闻',
  jtbc: 'JTBC 新闻',
  yonhap: '韩联社新闻',
  movie: '韩语电影',
  drama: '韩语肥皂剧/韩剧',
  lyrics: '韩语歌词',
  kpop: 'KPOP',
};

export const classifySchema: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['kind', 'languages', 'reasoning'],
  properties: {
    kind: { type: 'string', enum: ['single', 'ambiguous', 'unknown'], description: 'single=单一明确母语；ambiguous=提到多种语言且无法确定最熟悉者；unknown=小众或无法识别' },
    languages: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['code', 'label'],
        properties: {
          code: { type: 'string', description: 'BCP-47 语言代码，如 zh-CN、en、ja' },
          label: { type: 'string', description: '语言本名，如 中文、English、日本語' },
        },
      },
    },
    reasoning: { type: 'string' },
  },
};

export function buildClassifyPrompt(text: string): string {
  return [
    '你是语言识别助手。用户用自然语言回答“你的母语是什么语言？”，请判断回答中的母语情况。',
    `用户回答：${text}`,
    '判定规则：',
    '1. 明确只有一种母语 → kind=single，languages 给出该语言。',
    '2. 提到多种语言且无法确定哪一种是最熟悉的母语 → kind=ambiguous，languages 列出全部候选（按熟悉可能性排序）。',
    '3. 语言非常小众、无法识别或回答与语言无关 → kind=unknown，languages 返回空数组。',
    '4. 只输出符合 schema 的 JSON。',
  ].join('\n');
}

// ---------- 课程偏好：自然语言 → 语料来源标签提取 ----------

export const corpusExtractSchema: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['sources', 'reasoning'],
  properties: {
    sources: {
      type: 'array',
      maxItems: 10,
      items: { type: 'string', enum: Object.keys(CORPUS_SOURCE_LABELS) },
      description: '从用户自然语言偏好中提取的语料来源标签键，可多选；无匹配时返回空数组',
    },
    reasoning: { type: 'string', description: '一句话说明推断依据，引用用户原文中的关键表述' },
  },
};

export function buildCorpusExtractPrompt(note: string): string {
  const catalog = Object.entries(CORPUS_SOURCE_LABELS)
    .map(([key, label]) => `- ${key}：${label}`)
    .join('\n');
  return [
    '你是韩语学习应用的偏好分析助手。用户用自然语言描述学习内容偏好，请从中提取匹配的语料来源标签。',
    `可选标签键与含义：\n${catalog}`,
    '判定规则：',
    '1. 只允许输出上面列出的标签键，可多选；韩剧、肥皂剧、电视剧类内容统一归为 drama；歌词、通过歌曲学韩语归为 lyrics；KPOP/K-POP/偶像歌曲归为 kpop。',
    '2. 提到考试、真题、TOPIK 备考归为 topik；EBS 归 ebs；JTBC 归 jtbc；韩联社/연합뉴스 归 yonhap；电影归 movie。',
    '3. 用户没有提到任何语料来源时 sources 返回空数组，不要臆造标签；reasoning 用一句话写明推断依据。',
    `用户偏好原文：${note}`,
    '只输出符合 schema 的 JSON。',
  ].join('\n');
}

export const onboardingSchema: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['nativeLanguage', 'nativeLabel', 'languages'],
  properties: {
    nativeLanguage: { type: 'string', description: 'BCP-47 语言代码，如 zh-CN、en、ja' },
    nativeLabel: { type: 'string', description: '以该语言自身书写的显示名，如 中文、English、日本語' },
    languages: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['langCode', 'label', 'listening', 'reading', 'writing', 'speaking', 'evidence'],
        properties: {
          langCode: { type: 'string' },
          label: { type: 'string' },
          listening: { type: 'integer', minimum: 0, maximum: 100 },
          reading: { type: 'integer', minimum: 0, maximum: 100 },
          writing: { type: 'integer', minimum: 0, maximum: 100 },
          speaking: { type: 'integer', minimum: 0, maximum: 100 },
          evidence: { type: 'string', description: '推断依据，引用用户提到的考试或经历' },
        },
      },
    },
  },
};

export const testSchema: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['questions'],
  properties: {
    questions: {
      type: 'array', minItems: 8, maxItems: 8,
      items: {
        type: 'object', additionalProperties: false,
        required: ['id', 'type', 'dimension', 'prompt', 'choices', 'answer', 'explanation', 'listenText'],
        properties: {
          id: { type: 'string' },
          type: { type: 'string', enum: ['cloze', 'choice', 'dialogue'] },
          dimension: { type: 'string', enum: ['listening', 'reading', 'writing', 'speaking'] },
          prompt: { type: 'string' },
          choices: { type: ['array', 'null'], items: { type: 'string' } },
          answer: { type: 'string', description: '选择题为正确选项原文，填空题为正确韩语词' },
          explanation: { type: 'string' },
          listenText: { type: ['string', 'null'], description: '听力题专用：供 TTS 朗读的纯韩语文本，不含中文解释；其他维度必须为 null' },
        },
      },
    },
  },
};

export function levelBand(skill: SkillDTO): string {
  const average = Math.round((skill.listening + skill.reading + skill.writing + skill.speaking) / 4);
  if (average <= 40) return '初级（TOPIK 1-2，约 1500-3000 词，问候/购物/点餐/简单日常对话）';
  if (average <= 70) return '中级（TOPIK 3-4，约 4000-6000 词，日常大部分场景与短新闻）';
  return '高级（TOPIK 5-6，约 8000-12000 词，社论/专业文章/抽象讨论）';
}

export function buildOnboardingPrompt(nativeText: string, otherText: string): string {
  return [
    '你是语言能力评估专家。用户用自然语言回答了两个问题，请生成结构化语言画像。',
    `问题一“母语是什么语言”的回答：${nativeText}`,
    `问题二“你还会使用什么语言？可写明语言能力与标化成绩/证书（雅思、托福、GRE、托业、TOPIK、HSK、PET 等）或语言学历/学位”的回答：${otherText || '（未填写）'}`,
    '要求：',
    '1. 每种语言输出一行能力评估，必须包含韩语（langCode=ko）；证据不足时给保守低分（0-30），不要臆造高分。',
    '2. 四维分数 listening/reading/writing/speaking 为 0-100 的整数，颗粒度 1。',
    '3. evidence 用一句话写明推断依据，优先引用用户提到的标化成绩、证书或语言学历；母语可标注“用户自述母语”。',
    '4. 只输出符合 schema 的 JSON。',
  ].join('\n');
}

export function buildLessonPrompt(ctx: LessonContext): string {
  const corpus = ctx.corpusSources.map(source => CORPUS_SOURCE_LABELS[source] ?? source).join('、') || '不限定来源';
  const known = ctx.knownLanguages.join('、') || '无额外语言';
  const past = ctx.pastTopics.length > 0 ? ctx.pastTopics.join('；') : '今天是第一次学习';
  return [
    '你是韩语教学内容设计师，为学习者生成“今日一课”。',
    `学习者母语：${ctx.nativeLabel}；已掌握语言：${known}。`,
    `韩语当前水平：${levelBand(ctx.korean)}，四维分 听${ctx.korean.listening}/读${ctx.korean.reading}/写${ctx.korean.writing}/说${ctx.korean.speaking}。`,
    `语料风格来源：${corpus}。用户补充偏好：${ctx.corpusNote || '无'}。`,
    `已学过的主题（避免重复）：${past}。`,
    // 用户在重新生成时提出的具体学习需求，仅在存在时注入，缺省保持原有提示词结构。
    ...(ctx.userRequest ? [`学习者本次重新生成时提出的具体需求：${ctx.userRequest}。请优先围绕该需求选择题材与场景，并满足下述全部难度与格式要求。`] : []),
    '内容要求：',
    // 精简输出体量：短文 + 固定 4 新词 + 每词 1-2 例句 + 3-4 挖空，缩短流式生成时长，降低弱网长连接中断概率。
    '1. passage 是一段 140-220 个韩文字符的连贯短文（不超过 220 字符），题材与语料来源风格一致，难度匹配当前水平。',
    '2. 优先选择与学习者已知语言同源/相近的词汇（如中文母语者优先汉字词，英语母语者优先英语外来词），帮助迁移记忆。',
    '3. 固定选 4 个新词制作 words；每个新词必须包含：韩文 term、罗马音 romanization、借入源 origin、用学习者母语撰写的简短 explanation、1-2 条例句 examples（韩文 korean、母语翻译 translation、简短语法点 note）。',
    '4. 新词讲解参照此格式：학교（hakgyo），读音标注 학(hak)+교(gyo)，借入源写明汉字词/固有词/外来词及来源，母语解释说明词义与使用场景，例句附语法点。',
    '5. cloze 为 3-4 道挖空题：sentence 必须是 passage 中出现的原句，把目标词替换为 ____，answer 为该韩语目标词，hint 用学习者母语给词义提示。',
    `6. 所有解释、翻译、提示一律使用学习者母语（${ctx.nativeLabel}）撰写；韩文部分保持韩语原文。`,
    // 流式通道无 Host 结构校验，必须要求纯 JSON 输出，由服务端 extractJsonObjectText + validateLesson 双重门禁兜底。
    '7. 只输出符合上述结构的 JSON 对象本身，不要 Markdown 代码块、注释或任何额外文字。',
    // 显式键名骨架：无 Host Schema 强制时防止模型自造 lesson_title/level 等键名导致结构校验失败。
    '8. JSON 顶层键必须严格为 topic、sourceStyle、passage、cloze、words，嵌套键严格按此骨架：{"topic":"主题名","sourceStyle":"语料来源风格","passage":"韩文短文","cloze":[{"blankId":"c1","sentence":"含 ____ 的 passage 原句","answer":"韩语目标词","hint":"母义词义提示"}],"words":[{"term":"韩文词","romanization":"罗马音","origin":"借入源","explanation":"母语释义","examples":[{"korean":"韩语例句","translation":"母语翻译","note":"简短语法点"}]}]}。',
  ].join('\n');
}

export function buildTestPrompt(ctx: LessonContext, recentTerms: string[], recentTopics: string[]): string {
  return [
    '你是韩语测评出题官，基于学习者近期材料出一份每周小测，非强制、用于更新四维能力分。',
    `母语：${ctx.nativeLabel}；水平：${levelBand(ctx.korean)}。`,
    `近期词汇：${recentTerms.slice(0, 24).join('、') || '暂无'}。`,
    `近期主题：${recentTopics.join('；') || '暂无'}。`,
    '硬性要求：',
    '1. 恰好输出 8 道题，listening/reading/writing/speaking 四个维度各 2 道；题型覆盖 cloze 挖空、choice 选择、dialogue 情景对话。',
    '2. 题目与近期学习材料保持一致；选择题 choices 给 3-4 个选项，answer 写正确选项原文；解释用学习者母语。',
    '3. 每道听力题（dimension=listening）必须是带 choices 的选择题，并给 listenText：一段适合朗读的纯韩语短句（30 字以内），不含中文、括号说明或翻译；其他维度 listenText 必须为 null。',
    '4. 每道口语题（dimension=speaking）必须是无选项的自由作答题（choices 必须为 null），要求学习者用韩语口头回答，answer 给出标准韩语应答；阅读与写作题至少各有 1 道无选项填空题。',
    '5. 只输出符合 schema 的 JSON。',
  ].join('\n');
}
