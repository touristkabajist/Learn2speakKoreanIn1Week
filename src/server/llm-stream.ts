// ABOUTME: 流式 LLM → JSON 对象适配：消费 host.llm.streamText 事件流，聚合 delta 文本并解析为 JSON；
// 断流、缺少 done 终态或非法 JSON 一律抛错，交由业务层的离线降级兜底，不把断流当作成功。

import type { HostClient, ModelEvent, ModelResult, TextModelInput } from '../../sdk/host.mjs';
import { isRecord } from '../contracts/primitives.ts';

/** 只依赖 streamText 的最小宿主结构，便于单测以假 Host 注入事件流。 */
export interface StreamingLlmHost {
  llm: Pick<HostClient['llm'], 'streamText'>;
}

/**
 * 流式订阅整体期限。分片会持续到达，但整个订阅仍需总上限，
 * 避免挂死连接长期占用；实测宿主上游 deadline 约 4 分钟级，取 300 秒保证客户端不先于宿主放弃慢响应。
 */
export const LESSON_STREAM_TIMEOUT_MS = 300_000;

export interface StreamedJsonObject {
  object: Record<string, unknown>;
  model: string;
  requestId: string;
  usage?: ModelResult['usage'];
}

/**
 * 容忍模型把 JSON 包在 Markdown 代码块或前后附带说明文字：
 * 优先剥离 ```json 围栏，再截取最外层花括号子串；无花括号时原样返回交给 JSON.parse 报错。
 */
export function extractJsonObjectText(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) return candidate.slice(start, end + 1);
  return candidate;
}

/**
 * 消费 streamText 事件流并聚合为单个 JSON 对象。
 * 与 generateObject 不同，Host 不做 JSON Schema 结构校验，结构门禁由调用方的 validate* 函数承担；
 * 本函数只保证两点：收到 done 终态（SDK 断流时本身会抛 HOST_STREAM_INTERRUPTED，此处再防御一次）、
 * 聚合文本可解析为 JSON 对象。result 事件的完整文本优先于 delta 累积。
 */
export async function streamJsonObject(
  host: StreamingLlmHost,
  input: TextModelInput,
  timeoutMs: number = LESSON_STREAM_TIMEOUT_MS,
): Promise<StreamedJsonObject> {
  let buffer = '';
  let result: ModelResult | null = null;
  let sawDone = false;
  for await (const event of host.llm.streamText(input, { timeoutMs })) {
    if (event.type === 'delta') {
      buffer += event.text;
    } else if (event.type === 'result') {
      result = event;
      if (event.text.length > 0) buffer = event.text;
    } else if (event.type === 'done') {
      sawDone = true;
    }
  }
  if (!sawDone) {
    throw Object.assign(new Error('llm stream ended without done event'), { code: 'LLM_STREAM_INTERRUPTED' });
  }
  const text = extractJsonObjectText(result?.text || buffer);
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw Object.assign(new Error('llm stream returned non-JSON content'), { code: 'LLM_SCHEMA_MISMATCH' });
  }
  if (!isRecord(parsed)) {
    throw Object.assign(new Error('llm stream JSON root is not an object'), { code: 'LLM_SCHEMA_MISMATCH' });
  }
  return {
    object: parsed,
    model: result?.model ?? '',
    requestId: result?.requestId ?? '',
    usage: result?.usage,
  };
}
