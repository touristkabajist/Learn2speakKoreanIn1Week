// ABOUTME: 练习多媒体纯函数测试：MIME 分类、安全文件名、路径防护与 base64 解码，不访问数据库。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyAttachmentKind, decodeBase64Payload, isSafeRelativePath, safeStoredName, truncateText } from '../src/server/practice-media.ts';

test('MIME 分类覆盖图片、音频、文本与不支持类型', () => {
  assert.equal(classifyAttachmentKind('image/png'), 'image');
  assert.equal(classifyAttachmentKind('image/jpeg'), 'image');
  assert.equal(classifyAttachmentKind('audio/webm'), 'audio');
  assert.equal(classifyAttachmentKind('audio/m4a'), 'audio');
  assert.equal(classifyAttachmentKind('text/plain'), 'text');
  assert.equal(classifyAttachmentKind('application/json'), 'text');
  assert.equal(classifyAttachmentKind('application/pdf'), null);
  assert.equal(classifyAttachmentKind('application/x-executable'), null);
});

test('MIME 缺失或未知时按扩展名白名单兜底分类', () => {
  assert.equal(classifyAttachmentKind('', 'voice.webm'), 'audio');
  assert.equal(classifyAttachmentKind('application/octet-stream', 'note.txt'), 'text');
  assert.equal(classifyAttachmentKind('', 'photo.png'), 'image');
  assert.equal(classifyAttachmentKind('', 'malware.exe'), null);
  assert.equal(classifyAttachmentKind('', 'noext'), null);
});

test('安全文件名只保留白名单扩展名且不含路径成分', () => {
  const name = safeStoredName('../evil.txt');
  assert.match(name, /\.txt$/);
  assert.ok(!name.includes('..'));
  assert.ok(!name.includes('/') && !name.includes('\\'));
  const unknown = safeStoredName('malware.exe');
  assert.match(unknown, /\.bin$/);
});

test('相对路径防护拒绝目录穿越与分隔符', () => {
  assert.equal(isSafeRelativePath('20261208-abc.wav'), true);
  assert.equal(isSafeRelativePath('../data.sqlite'), false);
  assert.equal(isSafeRelativePath('a/b.png'), false);
  assert.equal(isSafeRelativePath('a\\b.png'), false);
  assert.equal(isSafeRelativePath(''), false);
});

test('base64 解码兼容 data URL 与裸 base64', () => {
  const raw = Buffer.from('안녕하세요', 'utf8');
  const dataUrl = `data:audio/webm;base64,${raw.toString('base64')}`;
  assert.ok(decodeBase64Payload(dataUrl).equals(raw));
  assert.ok(decodeBase64Payload(raw.toString('base64')).equals(raw));
});

test('长文本截断带省略号', () => {
  assert.equal(truncateText('abc', 10), 'abc');
  const truncated = truncateText('a'.repeat(20), 10);
  assert.equal(truncated.length, 11);
  assert.ok(truncated.endsWith('…'));
});
