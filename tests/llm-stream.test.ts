// ABOUTME: 流式 JSON 适配单测：假 Host 事件流验证分片聚合、代码块/说明文字提取、断流与非法 JSON 拒绝、usage 透传与超时参数传递，不访问真实 Host。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { CallOptions, ModelEvent, TextModelInput } from '../sdk/host.mjs';
import {
  extractJsonObjectText,
  LESSON_STREAM_TIMEOUT_MS,
  streamJsonObject,
  type StreamingLlmHost,
} from '../src/server/llm-stream.ts';

const MODEL = 'doubao-seed-evolving';
const REQUEST_ID = 'req-test-1';

function deltaEvent(text: string): ModelEvent {
  return { type: 'delta', text, model: MODEL, requestId: REQUEST_ID };
}

function resultEvent(text: string): ModelEvent {
  return {
    type: 'result',
    text,
    model: MODEL,
    finishReason: 'stop',
    requestId: REQUEST_ID,
    usage: { inputTokens: 120, outputTokens: 80, totalTokens: 200 },
    assistant: { role: 'assistant', content: text },
  };
}

function doneEvent(): ModelEvent {
  return { type: 'done', requestId: REQUEST_ID };
}

function fakeHost(events: ModelEvent[], capture?: (options: CallOptions | undefined) => void): StreamingLlmHost {
  return {
    llm: {
      async *streamText(_input: TextModelInput, options?: CallOptions): AsyncGenerator<ModelEvent> {
        capture?.(options);
        for (const event of events) yield event;
      },
    },
  };
}

const sampleObject = {
  topic: '커피 주문',
  sourceStyle: '日常场景',
  passage: '오늘은 커피숍에서 커피를 주문했어요.',
  cloze: [{ blankId: 'c1', sentence: '커피숍에서 ____를 주문했어요.', answer: '커피', hint: '咖啡' }],
  words: [{
    term: '커피',
    romanization: 'keopi',
    origin: '外来词：coffee',
    explanation: '咖啡',
    examples: [{ korean: '커피를 마셔요.', translation: '我喝咖啡。', note: '를 是宾语助词' }],
  }],
};
const sampleJson = JSON.stringify(sampleObject);

function errorCodeOf(error: unknown): string {
  return error instanceof Error ? String((error as { code?: unknown }).code ?? '') : '';
}

test('delta 分片聚合为 JSON 对象，usage/requestId/model 透传且默认超时为课程流式期限', async () => {
  let captured: CallOptions | undefined;
  const chunks = [sampleJson.slice(0, 40), sampleJson.slice(40, 90), sampleJson.slice(90)];
  const host = fakeHost(
    [...chunks.map(deltaEvent), resultEvent(sampleJson), doneEvent()],
    options => { captured = options; },
  );
  const streamed = await streamJsonObject(host, { prompt: 'p' });
  assert.deepEqual(streamed.object, sampleObject);
  assert.equal(streamed.model, MODEL);
  assert.equal(streamed.requestId, REQUEST_ID);
  assert.deepEqual(streamed.usage, { inputTokens: 120, outputTokens: 80, totalTokens: 200 });
  assert.equal(captured?.timeoutMs, LESSON_STREAM_TIMEOUT_MS);
});

test('result 事件完整文本优先于 delta 累积', async () => {
  const host = fakeHost([deltaEvent('garbage-prefix'), resultEvent(sampleJson), doneEvent()]);
  const streamed = await streamJsonObject(host, { prompt: 'p' });
  assert.deepEqual(streamed.object, sampleObject);
});

test('容忍 Markdown 代码块与前后说明文字，提取最外层 JSON 对象', async () => {
  const wrapped = `好的，以下是今日课程：\n\`\`\`json\n${sampleJson}\n\`\`\`\n以上。`;
  const host = fakeHost([resultEvent(wrapped), doneEvent()]);
  const streamed = await streamJsonObject(host, { prompt: 'p' });
  assert.deepEqual(streamed.object, sampleObject);
});

test('缺少 done 终态视为断流，抛 LLM_STREAM_INTERRUPTED 不返回数据', async () => {
  const host = fakeHost([deltaEvent(sampleJson), resultEvent(sampleJson)]);
  await assert.rejects(
    streamJsonObject(host, { prompt: 'p' }),
    (error: unknown) => errorCodeOf(error) === 'LLM_STREAM_INTERRUPTED',
  );
});

test('非 JSON 文本抛 LLM_SCHEMA_MISMATCH 以便业务层降级', async () => {
  const host = fakeHost([resultEvent('模型没有按要求输出 JSON'), doneEvent()]);
  await assert.rejects(
    streamJsonObject(host, { prompt: 'p' }),
    (error: unknown) => errorCodeOf(error) === 'LLM_SCHEMA_MISMATCH',
  );
});

test('JSON 根为数组而非对象时抛 LLM_SCHEMA_MISMATCH', async () => {
  const host = fakeHost([resultEvent('[1, 2, 3]'), doneEvent()]);
  await assert.rejects(
    streamJsonObject(host, { prompt: 'p' }),
    (error: unknown) => errorCodeOf(error) === 'LLM_SCHEMA_MISMATCH',
  );
});

test('自定义 timeoutMs 原样传入调用选项', async () => {
  let captured: CallOptions | undefined;
  const host = fakeHost([resultEvent(sampleJson), doneEvent()], options => { captured = options; });
  await streamJsonObject(host, { prompt: 'p' }, 9000);
  assert.equal(captured?.timeoutMs, 9000);
});

test('extractJsonObjectText：纯对象、代码块、说明文字与无花括号兜底', () => {
  assert.equal(extractJsonObjectText(sampleJson), sampleJson);
  assert.equal(extractJsonObjectText(`\`\`\`json\n${sampleJson}\n\`\`\``), sampleJson);
  assert.equal(extractJsonObjectText(`前缀${sampleJson}后缀`), sampleJson);
  assert.equal(extractJsonObjectText('no json here'), 'no json here');
});
