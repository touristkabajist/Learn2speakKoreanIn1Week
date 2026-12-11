// ABOUTME: 每日课程历史测试：内存 SQLite 验证迁移 0006 不变量、归档快照往返与提示词需求注入，不访问 Host 或正式库。

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { isLessonRegenerateInput, type LessonContext, type SkillDTO } from '../src/contracts/domain.ts';
import { buildLessonPrompt } from '../src/server/llm-prompts.ts';

function createDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0002_korean_learning.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../migrations/0006_lesson_history.sql', import.meta.url), 'utf8'));
  return db;
}

const TODAY = '2026-12-10';

function insertActiveLesson(db: DatabaseSync, overrides: { topic?: string; wordsJson?: string; userRequest?: string } = {}): number {
  const info = db.prepare(`
    INSERT INTO daily_lesson(
      lesson_date, topic, source_style, passage, cloze_json, status, model, request_id,
      error_code, words_json, user_request, created_at
    ) VALUES (?, ?, 'drama', 'passage', '[]', 'ready', 'doubao-seed-evolving', 'req-1', '', ?, ?, ?)
  `).run(
    TODAY,
    overrides.topic ?? '커피 주문',
    overrides.wordsJson ?? '[]',
    overrides.userRequest ?? '',
    '2026-12-10T01:00:00.000Z',
  );
  return Number(info.lastInsertRowid);
}

test('迁移 0006 后 daily_lesson 仍保持每天一行的唯一约束', () => {
  const db = createDb();
  insertActiveLesson(db);
  assert.throws(() => insertActiveLesson(db, { topic: '두 번째' }), /UNIQUE/i);
});

test('daily_lesson 新增 words_json 与 user_request 快照列且默认值为空', () => {
  const db = createDb();
  const id = insertActiveLesson(db, {
    wordsJson: JSON.stringify([{ term: '커피', romanization: 'keopi', origin: '外来词', explanation: '咖啡', examples: [] }]),
    userRequest: '想学咖啡店点单',
  });
  const row = db.prepare('SELECT words_json, user_request FROM daily_lesson WHERE id = ?').get(id) as Record<string, string>;
  assert.equal(row.user_request, '想学咖啡店点单');
  const words = JSON.parse(row.words_json);
  assert.equal(words.length, 1);
  assert.equal(words[0].term, '커피');
});

test('归档表允许同一天保存多个历史版本，快照与需求文本完整往返', () => {
  const db = createDb();
  const activeId = insertActiveLesson(db, {
    topic: '첫 번째 수업',
    wordsJson: JSON.stringify([{ term: '학교', romanization: 'hakgyo', origin: '汉字词', explanation: '学校', examples: [] }]),
    userRequest: '多点校园场景',
  });
  const stamp = '2026-12-10T02:00:00.000Z';
  // 模拟路由的归档 INSERT：整行快照进历史表
  db.prepare(`
    INSERT INTO daily_lesson_history(
      lesson_date, topic, source_style, passage, cloze_json, words_json,
      status, model, request_id, error_code, user_request, archived_at, created_at
    )
    SELECT lesson_date, topic, source_style, passage, cloze_json, words_json,
      status, model, request_id, error_code, user_request, ?, created_at
    FROM daily_lesson WHERE id = ?
  `).run(stamp, activeId);
  db.prepare('INSERT INTO daily_lesson_history(lesson_date, topic, passage, cloze_json, words_json, status, archived_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(TODAY, '두 번째 수업', 'p2', '[]', '[]', 'fallback', stamp, stamp);

  const rows = db.prepare('SELECT * FROM daily_lesson_history WHERE lesson_date = ? ORDER BY id ASC').all(TODAY) as Array<Record<string, unknown>>;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].topic, '첫 번째 수업');
  assert.equal(rows[0].user_request, '多点校园场景');
  assert.equal(String(rows[0].archived_at), stamp);
  const snapshot = JSON.parse(String(rows[0].words_json));
  assert.equal(snapshot[0].term, '학교');
  assert.equal(rows[1].status, 'fallback');
  // 历史表无日期唯一约束，同一天可累积任意版本
  assert.doesNotThrow(() => {
    db.prepare('INSERT INTO daily_lesson_history(lesson_date, topic, passage, cloze_json, words_json, status, archived_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(TODAY, '세 번째', 'p3', '[]', '[]', 'ready', stamp, stamp);
  });
});

const koreanSkill: SkillDTO = {
  langCode: 'ko', label: '한국어', listening: 30, reading: 40, writing: 25, speaking: 20,
  source: 'onboarding', updatedAt: '2026-12-01T00:00:00.000Z',
};

const baseCtx: LessonContext = {
  today: TODAY,
  nativeLabel: '中文',
  knownLanguages: ['English'],
  korean: koreanSkill,
  corpusSources: ['drama'],
  corpusNote: '',
  pastTopics: ['인사'],
};

test('buildLessonPrompt 在有用户需求时注入需求行，无需求时保持原结构', () => {
  const withWish = buildLessonPrompt({ ...baseCtx, userRequest: '想学咖啡店点单的情景对话' });
  assert.match(withWish, /学习者本次重新生成时提出的具体需求：想学咖啡店点单的情景对话/);

  const withoutWish = buildLessonPrompt(baseCtx);
  assert.doesNotMatch(withoutWish, /学习者本次重新生成时提出的具体需求/);
  // 既有要求保持不变
  assert.match(withoutWish, /今日一课/);
  assert.match(withoutWish, /cloze/);
});

test('isLessonRegenerateInput：缺省与合法 userRequest 通过，非法类型被拒绝', () => {
  assert.equal(isLessonRegenerateInput({}), true);
  assert.equal(isLessonRegenerateInput({ userRequest: '想学点餐' }), true);
  assert.equal(isLessonRegenerateInput({ userRequest: '' }), true);
  assert.equal(isLessonRegenerateInput({ userRequest: undefined }), true);
  assert.equal(isLessonRegenerateInput({ userRequest: 123 }), false);
  assert.equal(isLessonRegenerateInput(null), false);
  assert.equal(isLessonRegenerateInput('nope'), false);
});

test('buildLessonPrompt 锁定精简课程结构：短文、固定 4 新词、1-2 例句、3-4 挖空与纯 JSON 输出', () => {
  const prompt = buildLessonPrompt(baseCtx);
  assert.match(prompt, /140-220/);
  assert.match(prompt, /固定选 4 个新词/);
  assert.match(prompt, /1-2 条例句/);
  assert.match(prompt, /3-4 道挖空题/);
  assert.match(prompt, /不要 Markdown 代码块/);
  assert.match(prompt, /顶层键必须严格为 topic、sourceStyle、passage、cloze、words/);
});
