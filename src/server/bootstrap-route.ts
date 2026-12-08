// ABOUTME: 首屏聚合路由：一次返回引导状态、画像、能力、设置与游戏化统计，减少页面初始请求。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import { isRecord, type BootstrapDTO, type ProfileDTO, type SkillDTO, type StatsDTO } from '../contracts/domain';
import { getJsonSetting, getSettings, listSkills, type Db } from './db';
import { buildStats } from './progress';

export function registerBootstrapRoute(app: WorkbenchServer): void {
  app.route('GET', '/api/bootstrap', ({ database }) => {
    const db: Db = database;
    const settings = getSettings(db);
    const profileRow = db.prepare('SELECT * FROM profile WHERE id = 1').get();
    const record = isRecord(profileRow) ? profileRow : null;

    const profile: ProfileDTO | null = record
      ? {
          nativeLanguage: String(record.native_language ?? ''),
          nativeLabel: String(record.native_label ?? ''),
          otherLanguagesText: String(record.other_languages_text ?? ''),
          createdAt: String(record.created_at ?? ''),
          updatedAt: String(record.updated_at ?? ''),
        }
      : null;

    const lastTestAt = getJsonSetting<string | null>(db, 'last_test_at', null);
    const stats: StatsDTO = buildStats(db, lastTestAt);
    const skills: SkillDTO[] = listSkills(db);
    const bootstrap: BootstrapDTO = {
      onboarded: record !== null,
      profile,
      skills,
      settings,
      stats,
    };
    return bootstrap;
  });
}
