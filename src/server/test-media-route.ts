// ABOUTME: 周测多媒体路由：口语录音上传与 Host 转写、听力 TTS 音频受控回放，资源限定在 test-media 数据目录。

import { randomUUID } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import type { WorkbenchResources } from '../../sdk/resources.mjs';
import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import {
  isMediaUploadInput,
  MAX_UPLOAD_BYTES,
  TEST_MEDIA_RESOURCE_ID,
  type PracticeAttachmentDTO,
} from '../contracts/domain';
import {
  classifyAttachmentKind,
  decodeBase64Payload,
  isSafeRelativePath,
  mimeForExtension,
  safeStoredName,
} from './practice-media';

const TRANSCRIBE_POLL_MS = 2500;
const TRANSCRIBE_MAX_POLLS = 24;

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function registerTestMediaRoute(app: WorkbenchServer, resources: WorkbenchResources): void {
  app.route('POST', '/api/test/voice', async ({ body, host }) => {
    if (!isMediaUploadInput(body)) throw invalid('口语录音字段不合法', 'TEST_VOICE_INVALID');
    const kind = classifyAttachmentKind(body.mimeType, body.fileName);
    if (kind !== 'audio') throw invalid('口语录音只接受音频文件', 'TEST_VOICE_NOT_AUDIO');
    const buffer = decodeBase64Payload(body.dataBase64);
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      throw invalid(`音频大小需在 1MB 以内，当前 ${buffer.length} 字节`, 'TEST_VOICE_TOO_LARGE');
    }
    const relativePath = safeStoredName(body.fileName);
    const absolute = await resources.path(TEST_MEDIA_RESOURCE_ID, relativePath, 'write');
    await writeFile(absolute, buffer);
    const attachment: PracticeAttachmentDTO = {
      resourceId: TEST_MEDIA_RESOURCE_ID,
      relativePath,
      name: body.fileName.trim().slice(0, 120),
      mime: body.mimeType.toLowerCase(),
      kind: 'audio',
    };

    const job = await host.audio.transcribeFile({
      input: { resourceId: TEST_MEDIA_RESOURCE_ID, relativePath },
      idempotencyKey: `test-voice-${randomUUID()}`,
    });
    for (let attempt = 0; attempt < TRANSCRIBE_MAX_POLLS; attempt += 1) {
      await sleep(TRANSCRIBE_POLL_MS);
      const snapshot = await host.audio.get({ jobId: job.jobId });
      if (snapshot.status === 'succeeded') return { attachment, transcript: snapshot.text ?? '' };
      if (snapshot.status === 'failed' || snapshot.status === 'cancelled') {
        throw Object.assign(new Error('口语转写失败'), { code: 'AUDIO_TRANSCRIBE_FAILED', hostCode: snapshot.errorCode });
      }
    }
    throw Object.assign(new Error('口语转写超时'), { code: 'AUDIO_TRANSCRIBE_TIMEOUT' });
  });

  app.route('GET', '/api/test/media', async ({ url }) => {
    const relativePath = url.searchParams.get('relativePath') ?? '';
    if (!isSafeRelativePath(relativePath)) throw invalid('文件路径不合法', 'TEST_MEDIA_PATH_INVALID');
    const absolute = await resources.path(TEST_MEDIA_RESOURCE_ID, relativePath, 'read');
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
}
