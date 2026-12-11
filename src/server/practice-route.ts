// ABOUTME: 练习模块路由：AI 韩语导师聊天（系统提示词注入课程偏好）、语音转写、文件上传与回放，历史与附件持久化，每 5 轮焦点检测。

import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import type { WorkbenchResources } from '../../sdk/resources.mjs';
import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import type { ChatContentPart, ChatMessage } from '../../sdk/host.mjs';
import {
  isMediaUploadInput,
  isPracticeAttachment,
  isPracticeChatInput,
  isRecord,
  MAX_ATTACHMENTS,
  MAX_UPLOAD_BYTES,
  type PracticeAttachmentDTO,
  type PracticeMessageDTO,
  type SkillDTO,
} from '../contracts/domain';
import { getKoreanSkill, getSettings, nowIso, type Db } from './db';
import { resolveModelId } from './llm-service';
import { createTokenLedger, recordLlmFailure, recordLlmSuccess } from './token-ledger';
import { buildTutorSystemPrompt, isFocusCheckTurn, noulScore } from './practice-utils';
import { classifyAttachmentKind, decodeBase64Payload, isSafeRelativePath, mimeForExtension, safeStoredName, truncateText } from './practice-media';

const RESOURCE_ID = 'practice-media';
const TRANSCRIBE_POLL_MS = 2500;
const TRANSCRIBE_MAX_POLLS = 24;
const TEXT_ATTACHMENT_LIMIT = 4000;
const CONTEXT_MESSAGE_LIMIT = 12;
const CONTEXT_CHAR_BUDGET = 12000;

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function parseAttachments(value: unknown): PracticeAttachmentDTO[] {
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(isPracticeAttachment) : [];
  } catch {
    return [];
  }
}

function mapMessage(row: unknown): PracticeMessageDTO {
  const record = isRecord(row) ? row : {};
  return {
    id: Number(record.id ?? 0),
    role: record.role === 'assistant' ? 'assistant' : 'user',
    content: String(record.content ?? ''),
    turnIndex: Number(record.turn_index ?? 0),
    reminder: Number(record.reminder ?? 0) === 1,
    createdAt: String(record.created_at ?? ''),
    attachments: parseAttachments(record.attachments_json),
  };
}

export function registerPracticeRoute(app: WorkbenchServer, resources: WorkbenchResources): void {
  const persistUpload = async (body: unknown, requireAudio: boolean): Promise<PracticeAttachmentDTO> => {
    if (!isMediaUploadInput(body)) throw invalid('上传文件字段不合法', 'PRACTICE_UPLOAD_INVALID');
    const kind = classifyAttachmentKind(body.mimeType, body.fileName);
    if (!kind) throw invalid('暂不支持该文件类型', 'ATTACHMENT_UNSUPPORTED');
    if (requireAudio && kind !== 'audio') throw invalid('语音输入只接受音频文件', 'VOICE_NOT_AUDIO');
    const buffer = decodeBase64Payload(body.dataBase64);
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      throw invalid(`文件大小需在 1MB 以内，当前 ${buffer.length} 字节`, 'ATTACHMENT_TOO_LARGE');
    }
    const relativePath = safeStoredName(body.fileName);
    const absolute = await resources.path(RESOURCE_ID, relativePath, 'write');
    await writeFile(absolute, buffer);
    return {
      resourceId: RESOURCE_ID,
      relativePath,
      name: body.fileName.trim().slice(0, 120),
      mime: body.mimeType.toLowerCase(),
      kind,
    };
  };

  const transcribe = async (host: WorkbenchServer['host'], attachment: PracticeAttachmentDTO): Promise<string> => {
    const job = await host.audio.transcribeFile({
      input: { resourceId: attachment.resourceId, relativePath: attachment.relativePath },
      idempotencyKey: `voice-${randomUUID()}`,
    });
    for (let attempt = 0; attempt < TRANSCRIBE_MAX_POLLS; attempt += 1) {
      await sleep(TRANSCRIBE_POLL_MS);
      const snapshot = await host.audio.get({ jobId: job.jobId });
      if (snapshot.status === 'succeeded') return snapshot.text ?? '';
      if (snapshot.status === 'failed' || snapshot.status === 'cancelled') {
        throw Object.assign(new Error('音频转写失败'), { code: 'AUDIO_TRANSCRIBE_FAILED', hostCode: snapshot.errorCode });
      }
    }
    throw Object.assign(new Error('音频转写超时'), { code: 'AUDIO_TRANSCRIBE_TIMEOUT' });
  };

  app.route('GET', '/api/practice/history', ({ database }) => {
    const db: Db = database;
    const rows = db.prepare('SELECT * FROM practice_message ORDER BY id ASC LIMIT 200').all() as unknown[];
    const turnRow = db.prepare("SELECT COUNT(*) AS total FROM practice_message WHERE role = 'user'").get();
    return { messages: rows.map(mapMessage), userTurns: Number(isRecord(turnRow) ? turnRow.total : 0) };
  });

  app.route('POST', '/api/practice/upload', async ({ body }) => {
    return { attachment: await persistUpload(body, false) };
  });

  app.route('POST', '/api/practice/voice', async ({ body, host }) => {
    const attachment = await persistUpload(body, true);
    const transcript = await transcribe(host, attachment);
    return { attachment, transcript };
  });

  app.route('GET', '/api/practice/file', async ({ url }) => {
    const relativePath = url.searchParams.get('relativePath') ?? '';
    if (!isSafeRelativePath(relativePath)) throw invalid('文件路径不合法', 'ATTACHMENT_PATH_INVALID');
    const absolute = await resources.path(RESOURCE_ID, relativePath, 'read');
    const buffer = await readFile(absolute);
    const extension = relativePath.includes('.') ? relativePath.split('.').pop()?.toLowerCase() ?? '' : '';
    return new Response(buffer, {
      headers: {
        'content-type': mimeForExtension(extension),
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  });

  app.route('POST', '/api/practice/chat', async ({ body, database, host }) => {
    if (!isPracticeChatInput(body)) throw invalid('练习消息需要文本或附件', 'PRACTICE_INPUT_INVALID');
    const db: Db = database;
    const ledger = createTokenLedger(db);
    const attachments = (Array.isArray(body.attachments) ? body.attachments : []).slice(0, MAX_ATTACHMENTS)
      .map(attachment => ({ ...attachment }));
    const text = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';

    const turnRow = db.prepare("SELECT COUNT(*) AS total FROM practice_message WHERE role = 'user'").get();
    const userTurns = Number(isRecord(turnRow) ? turnRow.total : 0) + 1;
    const stamp = nowIso();
    db.prepare('INSERT INTO practice_message(role, content, turn_index, reminder, attachments_json, created_at) VALUES (?, ?, ?, 0, ?, ?)')
      .run('user', text, userTurns, JSON.stringify(attachments), stamp);

    const historyRows = db.prepare('SELECT * FROM practice_message ORDER BY id DESC LIMIT 20').all() as unknown[];
    const history = historyRows.map(mapMessage).reverse();
    const settings = getSettings(db);
    const { modelId } = await resolveModelId(host, settings.modelId);
    const profileRow = db.prepare('SELECT native_label FROM profile WHERE id = 1').get();
    const nativeLabel = isRecord(profileRow) && typeof profileRow.native_label === 'string' ? profileRow.native_label : '中文';
    const korean: SkillDTO | null = getKoreanSkill(db);

    const contentParts: ChatContentPart[] = [];
    const textChunks: string[] = [];
    if (text) textChunks.push(text);

    for (const attachment of attachments) {
      if (attachment.kind === 'image') {
        contentParts.push({ type: 'image', image: { resource: { resourceId: attachment.resourceId, relativePath: attachment.relativePath } } });
      } else if (attachment.kind === 'text') {
        try {
          const absolute = await resources.path(attachment.resourceId, attachment.relativePath, 'read');
          const fileText = await readFile(absolute, 'utf8');
          textChunks.push(`[文件 ${attachment.name}]\n${truncateText(fileText, TEXT_ATTACHMENT_LIMIT)}`);
        } catch {
          textChunks.push(`[文件 ${attachment.name} 读取失败]`);
        }
      } else if (attachment.kind === 'audio') {
        try {
          const transcript = await transcribe(host, attachment);
          textChunks.push(`[语音转写 ${attachment.name}]\n${transcript || '（未识别到清晰语音）'}`);
        } catch (error) {
          const code = isRecord(error) && typeof error.code === 'string' ? error.code : 'AUDIO_TRANSCRIBE_FAILED';
          textChunks.push(`[语音 ${attachment.name} 转写失败：${code}]`);
        }
      }
    }
    if (textChunks.length === 0 && attachments.some(attachment => attachment.kind === 'image')) {
      textChunks.push('(첨부 파일을 바탕으로 한국어 학습 대화를 이어가 주세요 / Please continue Korean practice based on the attachment.)');
    }
    if (textChunks.length > 0) contentParts.unshift({ type: 'text', text: textChunks.join('\n\n') });

    const hasImageParts = contentParts.some(part => part.type === 'image');
    const userMessage: ChatMessage = hasImageParts
      ? { role: 'user', content: contentParts }
      : { role: 'user', content: textChunks.join('\n\n') };
    const messages: ChatMessage[] = [
      { role: 'system', content: buildTutorSystemPrompt(nativeLabel, settings.uiLanguage, korean, {
        sources: settings.corpusSources,
        note: settings.corpusNote,
      }) },
      ...history.slice(0, -1).map((message): ChatMessage => ({ role: message.role, content: message.content })),
      userMessage,
    ];

    let result;
    try {
      result = await host.llm.generateText(modelId ? { model: modelId, messages } : { messages });
    } catch (error) {
      recordLlmFailure(ledger, 'practice_chat', error);
      // 当前模型不支持视觉输入时，自动降级为纯文本对话，避免整条消息失败。
      const code = isRecord(error) && typeof error.code === 'string' ? error.code : '';
      if (!hasImageParts || (code !== 'LLM_IMAGE_INPUT_UNSUPPORTED' && code !== 'LLM_HTTP_400')) throw error;
      const imageNames = attachments.filter(attachment => attachment.kind === 'image').map(attachment => attachment.name).join(', ');
      const fallbackText = [
        textChunks.join('\n\n'),
        `(첨부 이미지 ${imageNames}는 현재 모델이 시각 입력을 지원하지 않아 텍스트로만 전송됨 / image omitted: current model has no vision support)`,
      ].filter(Boolean).join('\n\n');
      const fallbackMessages: ChatMessage[] = [
        ...messages.slice(0, -1),
        { role: 'user', content: fallbackText },
      ];
      result = await host.llm.generateText(modelId ? { model: modelId, messages: fallbackMessages } : { messages: fallbackMessages });
    }
    recordLlmSuccess(ledger, 'practice_chat', result);
    const replyText = result.text.trim();

    let reminder = false;
    if (isFocusCheckTurn(userTurns)) {
      try {
        const decision = await host.llm.decide({
          state: history.slice(-10).map(item => `${item.role}: ${item.content}`).join('\n').slice(0, 4000),
          questions: {
            korean_focus: {
              type: 'noul',
              instructions: '判断以下对话是否正在进行韩语学习或练习（韩语句子、词汇/语法问答、情景对话、翻译练习等算“是”；与韩语无关的闲聊或其他主题算“否”）。',
              criteria: { true: '对话围绕韩语练习', false: '与韩语学习无关' },
            },
          },
        });
        recordLlmSuccess(ledger, 'focus_check', decision);
        reminder = noulScore(decision.answers.korean_focus) < 0.5;
      } catch (error) {
        recordLlmFailure(ledger, 'focus_check', error);
        reminder = false;
      }
    }

    db.prepare('INSERT INTO practice_message(role, content, turn_index, reminder, attachments_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run('assistant', replyText, userTurns, reminder ? 1 : 0, '[]', nowIso());
    const inserted = db.prepare('SELECT * FROM practice_message WHERE role = ? ORDER BY id DESC LIMIT 1').get('assistant');
    return { reply: mapMessage(inserted), reminder, model: result.model };
  });

  app.route('POST', '/api/practice/reset', ({ database }) => {
    const db: Db = database;
    db.prepare('DELETE FROM practice_message').run();
    return { ok: true };
  });
}
