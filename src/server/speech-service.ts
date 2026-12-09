// ABOUTME: 听力 TTS 语音合成服务：解析宿主语音模型并把听力题朗读音频写入 test-media 资源目录，失败逐题降级。

import type { HostClient } from '../../sdk/host.mjs';
import type { WorkbenchResources } from '../../sdk/resources.mjs';
import { TEST_MEDIA_RESOURCE_ID, type TestQuestionDTO } from '../contracts/domain';
import { safeStoredName } from './practice-media';

type SpeechHost = Pick<HostClient, 'llm'>;

const MAX_LISTEN_TEXT = 500;

/** 解析宿主语音模型；媒体目录不可用或无语音模型时返回 null，调用方按无音频降级。 */
export async function resolveSpeechModelId(host: SpeechHost): Promise<string | null> {
  try {
    const catalog = await host.llm.listModels({ kind: 'speech' });
    if (catalog.media === 'unavailable') return null;
    const speech = catalog.models.filter(model => model.kinds.includes('speech'));
    if (speech.length === 0) return null;
    return catalog.defaults.speech ?? speech[0]?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * 为听力题生成 Host TTS 音频并写入 test-media 资源目录，相对路径回填 question.audioPath。
 * 单题失败只清空该题音频路径，不影响其余题目与整份测评。
 */
export async function synthesizeListeningAudio(
  host: SpeechHost,
  resources: WorkbenchResources,
  questions: TestQuestionDTO[],
): Promise<void> {
  const speechModel = await resolveSpeechModelId(host);
  if (!speechModel) return;
  for (const question of questions) {
    if (question.dimension !== 'listening') continue;
    const text = (question.listenText ?? question.prompt).trim().slice(0, MAX_LISTEN_TEXT);
    if (!text) continue;
    try {
      const relativePath = safeStoredName('listen.mp3');
      await host.llm.generateSpeech({
        model: speechModel,
        text,
        format: 'mp3',
        output: { resourceId: TEST_MEDIA_RESOURCE_ID, relativePath },
      });
      question.audioPath = relativePath;
    } catch {
      question.audioPath = null;
    }
  }
}
