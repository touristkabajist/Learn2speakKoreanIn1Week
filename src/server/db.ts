// ABOUTME: SQLite 访问助手：日期键、设置读写、能力行映射、活动聚合与连续打卡。

import type { DatabaseSync } from 'node:sqlite';
import { isRecord, isLocale, type Locale, type SettingsDTO, type SkillDTO, type SkillSource } from '../contracts/domain';

export type Db = DatabaseSync;

export function todayKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function errorCodeOf(error: unknown, fallback: string): string {
  if (isRecord(error) && typeof error.code === 'string' && error.code.length > 0) return error.code;
  return fallback;
}

function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function text(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function integer(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
  if (typeof value === 'bigint') return Number(value);
  return fallback;
}

const DEFAULT_SETTINGS: SettingsDTO = {
  uiLanguage: 'zh-CN',
  modelId: null,
  corpusSources: [],
  corpusNote: '',
};

export function getSettings(db: Db): SettingsDTO {
  const rows = db.prepare('SELECT key, value FROM setting').all() as unknown[];
  const map = new Map<string, unknown>();
  for (const row of rows) {
    const record = asRecord(row);
    if (typeof record.key === 'string') {
      try {
        map.set(record.key, JSON.parse(text(record.value)));
      } catch {
        map.set(record.key, text(record.value));
      }
    }
  }
  const uiLanguage = map.get('ui_language');
  const corpusSources = map.get('corpus_sources');
  return {
    uiLanguage: isLocale(uiLanguage) ? uiLanguage : DEFAULT_SETTINGS.uiLanguage,
    modelId: typeof map.get('model_id') === 'string' ? (map.get('model_id') as string) : null,
    corpusSources: Array.isArray(corpusSources) ? corpusSources.filter((item): item is string => typeof item === 'string') : [],
    corpusNote: typeof map.get('corpus_note') === 'string' ? (map.get('corpus_note') as string) : '',
  };
}

export function setSetting(db: Db, key: string, value: unknown): void {
  db.prepare('INSERT INTO setting(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

export function getJsonSetting<T>(db: Db, key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM setting WHERE key = ?').get(key);
  const record = isRecord(row) ? row : {};
  if (typeof record.value !== 'string') return fallback;
  try {
    return JSON.parse(record.value) as T;
  } catch {
    return fallback;
  }
}

export function mapSkill(row: unknown): SkillDTO {
  const record = asRecord(row);
  const source = text(record.source, 'onboarding');
  const validSource: SkillSource = source === 'auto' || source === 'test' ? source : 'onboarding';
  return {
    langCode: text(record.lang_code),
    label: text(record.label),
    listening: integer(record.listening),
    reading: integer(record.reading),
    writing: integer(record.writing),
    speaking: integer(record.speaking),
    source: validSource,
    updatedAt: text(record.updated_at),
  };
}

export function listSkills(db: Db): SkillDTO[] {
  const rows = db.prepare('SELECT * FROM language_skill ORDER BY lang_code = \'ko\' DESC, lang_code ASC').all() as unknown[];
  return rows.map(mapSkill);
}

export function getKoreanSkill(db: Db): SkillDTO | null {
  const row = db.prepare('SELECT * FROM language_skill WHERE lang_code = ?').get('ko');
  return row ? mapSkill(row) : null;
}

export function upsertSkill(db: Db, skill: Omit<SkillDTO, 'updatedAt'> & { updatedAt?: string }): void {
  const stamp = skill.updatedAt ?? nowIso();
  db.prepare(`
    INSERT INTO language_skill(lang_code, label, listening, reading, writing, speaking, source, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(lang_code) DO UPDATE SET
      label = excluded.label,
      listening = excluded.listening,
      reading = excluded.reading,
      writing = excluded.writing,
      speaking = excluded.speaking,
      source = excluded.source,
      updated_at = excluded.updated_at
  `).run(
    skill.langCode,
    skill.label,
    skill.listening,
    skill.reading,
    skill.writing,
    skill.speaking,
    skill.source,
    stamp,
  );
}

export function ensureKoreanSkill(db: Db): SkillDTO {
  const existing = getKoreanSkill(db);
  if (existing) return existing;
  const seed: SkillDTO = {
    langCode: 'ko',
    label: '한국어 / Korean',
    listening: 10,
    reading: 10,
    writing: 8,
    speaking: 8,
    source: 'onboarding',
    updatedAt: nowIso(),
  };
  upsertSkill(db, seed);
  return seed;
}

export type ActivityField = 'xp' | 'lessons' | 'reviews' | 'tests';

export function addActivity(db: Db, day: string, field: ActivityField, amount: number): void {
  if (amount <= 0) return;
  db.prepare(`
    INSERT INTO activity_day(day, ${field}) VALUES (?, ?)
    ON CONFLICT(day) DO UPDATE SET ${field} = activity_day.${field} + excluded.${field}
  `).run(day, amount);
}

export function getTotalXp(db: Db): number {
  const row = db.prepare('SELECT COALESCE(SUM(xp), 0) AS total FROM activity_day').get();
  return integer(asRecord(row).total, 0);
}

export function getStreak(db: Db, today: string): number {
  const rows = db.prepare('SELECT DISTINCT day FROM activity_day WHERE xp > 0 ORDER BY day DESC').all() as unknown[];
  const days = new Set(rows.map(row => text(asRecord(row).day)));
  if (days.size === 0) return 0;
  let cursor = today;
  if (!days.has(cursor)) {
    const [y, m, d] = cursor.split('-').map(part => Number(part));
    const yesterday = new Date(y, (m ?? 1) - 1, d ?? 1);
    yesterday.setDate(yesterday.getDate() - 1);
    cursor = todayKey(yesterday);
    if (!days.has(cursor)) return 0;
  }
  let streak = 0;
  while (days.has(cursor)) {
    streak += 1;
    const [y, m, d] = cursor.split('-').map(part => Number(part));
    const previous = new Date(y, (m ?? 1) - 1, d ?? 1);
    previous.setDate(previous.getDate() - 1);
    cursor = todayKey(previous);
  }
  return streak;
}

export function getActivityCalendar(db: Db, today: string, spanDays: number): Array<{ day: string; xp: number }> {
  const rows = db.prepare('SELECT day, xp FROM activity_day ORDER BY day DESC LIMIT ?').all(spanDays) as unknown[];
  const map = new Map<string, number>();
  for (const row of rows) {
    const record = asRecord(row);
    map.set(text(record.day), integer(record.xp));
  }
  const result: Array<{ day: string; xp: number }> = [];
  for (let offset = spanDays - 1; offset >= 0; offset -= 1) {
    const [y, m, d] = today.split('-').map(part => Number(part));
    const date = new Date(y, (m ?? 1) - 1, d ?? 1);
    date.setDate(date.getDate() - offset);
    const key = todayKey(date);
    result.push({ day: key, xp: map.get(key) ?? 0 });
  }
  return result;
}

export function localeOf(db: Db): Locale {
  return getSettings(db).uiLanguage;
}
