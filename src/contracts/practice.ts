// ABOUTME: 练习模块多媒体契约：聊天消息、附件 DTO、上传限额与结构校验，不依赖 Node/Host SDK。

import { isRecord } from './primitives.ts';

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
