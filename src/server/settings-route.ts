// ABOUTME: 模型目录与应用设置路由：模型切换、界面语言、课程偏好（自然语言经 LLM 提取语料标签）。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import { isLocale, isSettingsPatch, type SettingsDTO } from '../contracts/domain';
import { getSettings, setSetting } from './db';
import { extractCorpusSources, listModelInfos } from './llm-service';
import { sanitizeCorpusSources } from './corpus-preference';
import { createTokenLedger } from './token-ledger';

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

    if (body.corpusNote !== undefined) {
      // 自然语言偏好是语料标签的唯一权威来源：文本变化时由宿主 LLM 提取标签（失败自动启发式降级），
      // 文本未变化不重复调用、不计费；清空文本同时清空标签。
      const note = body.corpusNote.slice(0, 500);
      next.corpusNote = note;
      if (note.trim().length === 0) {
        next.corpusSources = [];
      } else if (note !== current.corpusNote) {
        const extracted = await extractCorpusSources(host, note, createTokenLedger(database));
        next.corpusSources = extracted.sources;
      } else {
        next.corpusSources = current.corpusSources;
      }
    } else if (body.corpusSources !== undefined) {
      // 兼容旧客户端的标签直提补丁：白名单归一、去重、上限 10 个。
      next.corpusSources = sanitizeCorpusSources(body.corpusSources);
    }

    setSetting(database, 'ui_language', next.uiLanguage);
    setSetting(database, 'model_id', next.modelId);
    setSetting(database, 'corpus_sources', next.corpusSources);
    setSetting(database, 'corpus_note', next.corpusNote);
    return next;
  });
}
