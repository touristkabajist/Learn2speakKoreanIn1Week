// ABOUTME: 练习多媒体纯函数：MIME 分类、安全文件名、限额校验，不访问数据库或 Host，可单测。

import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import type { AttachmentKind } from '../contracts/domain';

const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const AUDIO_MIMES = new Set(['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/wav', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac']);
const TEXT_MIMES = new Set(['text/plain', 'text/markdown', 'text/csv', 'application/json']);

const SAFE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'webm', 'ogg', 'mp3', 'wav', 'm4a', 'aac', 'txt', 'md', 'csv', 'json']);

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  webm: 'audio/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac',
  txt: 'text/plain; charset=utf-8', md: 'text/markdown; charset=utf-8', csv: 'text/csv; charset=utf-8', json: 'application/json; charset=utf-8',
};

/** 受控文件回放的 Content-Type 查找，白名单外统一 octet-stream 并配合 nosniff。 */
export function mimeForExtension(extension: string): string {
  return MIME_BY_EXTENSION[extension.toLowerCase()] ?? 'application/octet-stream';
}

const EXTENSION_FALLBACK: Record<string, AttachmentKind> = {
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image',
  webm: 'audio', ogg: 'audio', mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio',
  txt: 'text', md: 'text', csv: 'text', json: 'text',
};

export function classifyAttachmentKind(mimeType: string, fileName = ''): AttachmentKind | null {
  const mime = mimeType.toLowerCase();
  if (IMAGE_MIMES.has(mime)) return 'image';
  if (AUDIO_MIMES.has(mime)) return 'audio';
  if (TEXT_MIMES.has(mime)) return 'text';
  // 浏览器未提供 MIME 时按白名单扩展名兜底，仍拒绝白名单外的可执行文件等类型。
  const ext = extname(fileName).toLowerCase().replace('.', '');
  return EXTENSION_FALLBACK[ext] ?? null;
}

/** 生成不含路径分隔符的存储相对路径，防止目录穿越；扩展名走白名单。 */
export function safeStoredName(fileName: string): string {
  const ext = extname(fileName).toLowerCase().replace('.', '');
  const safeExt = SAFE_EXTENSIONS.has(ext) ? ext : 'bin';
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  return `${stamp}-${randomUUID()}.${safeExt}`;
}

export function isSafeRelativePath(relativePath: string): boolean {
  if (!relativePath || relativePath.includes('..') || relativePath.includes('/') || relativePath.includes('\\')) return false;
  return /^[A-Za-z0-9.-]+$/.test(relativePath);
}

export function decodeBase64Payload(dataBase64: string): Buffer {
  const commaIndex = dataBase64.indexOf(',');
  const payload = commaIndex >= 0 ? dataBase64.slice(commaIndex + 1) : dataBase64;
  return Buffer.from(payload, 'base64');
}

export function truncateText(text: string, maxLength: number): string {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength)}…`;
}
