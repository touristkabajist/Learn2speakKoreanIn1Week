// ABOUTME: 模型目录与应用设置路由：模型切换、界面语言、语料来源偏好。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import { isLocale, isSettingsPatch, type SettingsDTO } from '../contracts/domain';
import { getSettings, setSetting } from './db';
import { CORPUS_SOURCE_LABELS, listModelInfos } from './llm-service';

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

export function registerSettingsRoute(app: WorkbenchServer): void {
  app.route('GET', '/api/models', async ({ database, host }) => {
    const settings = getSettings(database);
    return listModelInfos(host, settings.modelId);
  });

  app.route('PUT', '/api/settings', async ({ body, database, host }) => {
    if (!isSettingsPatch(body)) throw invalid('设置字段类型不正确', 'SETTINGS_INPUT_INVALID');
    const current = getSettings(database);
    const next: SettingsDTO = { ...current };

    if (body.uiLanguage !== undefined && isLocale(body.uiLanguage)) {
      next.uiLanguage = body.uiLanguage;
    }
    if (body.corpusNote !== undefined) {
      next.corpusNote = body.corpusNote.slice(0, 500);
    }
    if (body.corpusSources !== undefined) {
      const allowed = Object.keys(CORPUS_SOURCE_LABELS);
      next.corpusSources = [...new Set(body.corpusSources.filter(source => allowed.includes(source)))].slice(0, 10);
    }
    if (body.modelId !== undefined) {
      if (body.modelId === null) {
        next.modelId = null;
      } else {
        const infos = await listModelInfos(host, current.modelId);
        if (!infos.models.some(model => model.id === body.modelId)) {
          throw invalid('选择的模型不在宿主模型目录中', 'MODEL_NOT_IN_CATALOG');
        }
        next.modelId = body.modelId;
      }
    }

    setSetting(database, 'ui_language', next.uiLanguage);
    setSetting(database, 'model_id', next.modelId);
    setSetting(database, 'corpus_sources', next.corpusSources);
    setSetting(database, 'corpus_note', next.corpusNote);
    return next;
  });
}
