// ABOUTME: 母语到界面语言映射测试，不访问数据库或 Host 能力。

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapNativeToUiLocale, SUPPORTED_LOCALES } from '../src/server/locale-map.ts';

test('中文各变体统一映射到简体中文界面', () => {
  assert.equal(mapNativeToUiLocale('zh-CN'), 'zh-CN');
  assert.equal(mapNativeToUiLocale('zh-TW'), 'zh-CN');
  assert.equal(mapNativeToUiLocale('zh-HK'), 'zh-CN');
});

test('带地区后缀的语言代码按主语言匹配', () => {
  assert.equal(mapNativeToUiLocale('en-US'), 'en');
  assert.equal(mapNativeToUiLocale('es-ES'), 'es');
  assert.equal(mapNativeToUiLocale('fr-CA'), 'fr');
  assert.equal(mapNativeToUiLocale('de-AT'), 'de');
  assert.equal(mapNativeToUiLocale('ru-RU'), 'ru');
  assert.equal(mapNativeToUiLocale('ja-JP'), 'ja');
  assert.equal(mapNativeToUiLocale('ko-KR'), 'ko');
});

test('大小写与空白不影响匹配', () => {
  assert.equal(mapNativeToUiLocale('  JA '), 'ja');
  assert.equal(mapNativeToUiLocale('KO'), 'ko');
});

test('不支持或空的母语回退英语', () => {
  assert.equal(mapNativeToUiLocale('ar'), 'en');
  assert.equal(mapNativeToUiLocale('pt-BR'), 'en');
  assert.equal(mapNativeToUiLocale(''), 'en');
  assert.equal(mapNativeToUiLocale('unknown'), 'en');
});

test('支持的界面语言共 8 种且包含韩语', () => {
  assert.equal(SUPPORTED_LOCALES.length, 8);
  assert.ok(SUPPORTED_LOCALES.includes('ko'));
});
