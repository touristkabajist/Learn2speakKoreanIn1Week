// ABOUTME: 欢迎向导路由：母语自然语言分类（多轮 Q&A）与两问画像落库，确认母语后自动切换界面语言。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import {
  clampScore,
  isClassifyInput,
  isOnboardingInput,
  type NativeCandidateDTO,
  type NativeClassifyDTO,
} from '../contracts/domain';
import { ensureKoreanSkill, listSkills, nowIso, setSetting, todayKey, type Db } from './db';
import { createTokenLedger } from './token-ledger';
import { analyzeOnboarding, classifyNativeLanguage } from './llm-service';
import { mapNativeToUiLocale } from './locale-map';

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

export function registerOnboardingRoute(app: WorkbenchServer): void {
  // 欢迎向导第一问：把用户的自由文本母语回答分类为单一/歧义/小众三种走向。分类只读不落库，最终以提交为准。
  app.route('POST', '/api/onboarding/classify-native', async ({ body, database, host }) => {
    if (!isClassifyInput(body)) throw invalid('母语回答需要非空文本', 'ONBOARDING_INPUT_INVALID');
    const ledger = createTokenLedger(database);
    const classification = await classifyNativeLanguage(host, body.text.trim(), ledger);
    const candidates: NativeCandidateDTO[] = classification.candidates.map(candidate => ({
      code: candidate.code,
      label: candidate.label,
      uiLocale: mapNativeToUiLocale(candidate.code),
    }));
    const dto: NativeClassifyDTO = {
      kind: classification.kind,
      candidates,
      evidence: classification.evidence,
      source: classification.source,
      errorCode: classification.errorCode,
    };
    return dto;
  });

  app.route('POST', '/api/onboarding', async ({ body, database, host }) => {
    if (!isOnboardingInput(body)) throw invalid('引导回答字段格式不正确', 'ONBOARDING_INPUT_INVALID');
    const db: Db = database;
    const ledger = createTokenLedger(db);
    const otherText = body.otherText.trim();
    const confirmed = body.nativeCode && body.nativeLabel
      ? { code: body.nativeCode.trim(), label: body.nativeLabel.trim() }
      : undefined;
    const freeText = body.nativeText?.trim() ?? confirmed?.label ?? '';
    const analysis = await analyzeOnboarding(host, freeText, otherText, confirmed, ledger);
    const stamp = nowIso();
    const uiLanguage = mapNativeToUiLocale(analysis.nativeLanguage);

    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM language_skill').run();
      for (const seed of analysis.skills) {
        db.prepare(`
          INSERT INTO language_skill(lang_code, label, listening, reading, writing, speaking, source, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'onboarding', ?)
          ON CONFLICT(lang_code) DO UPDATE SET
            label = excluded.label, listening = excluded.listening, reading = excluded.reading,
            writing = excluded.writing, speaking = excluded.speaking, source = 'onboarding', updated_at = excluded.updated_at
        `).run(
          seed.langCode,
          seed.label,
          clampScore(seed.listening),
          clampScore(seed.reading),
          clampScore(seed.writing),
          clampScore(seed.speaking),
          stamp,
        );
      }
      ensureKoreanSkill(db);
      db.prepare(`
        INSERT INTO profile(id, native_language, native_label, other_languages_text, onboarding_source, created_at, updated_at)
        VALUES (1, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          native_language = excluded.native_language,
          native_label = excluded.native_label,
          other_languages_text = excluded.other_languages_text,
          onboarding_source = excluded.onboarding_source,
          updated_at = excluded.updated_at
      `).run(analysis.nativeLanguage, analysis.nativeLabel, otherText, analysis.source, stamp, stamp);
      setSetting(db, 'ui_language', uiLanguage);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }

    return {
      profile: {
        nativeLanguage: analysis.nativeLanguage,
        nativeLabel: analysis.nativeLabel,
        otherLanguagesText: otherText,
        createdAt: stamp,
        updatedAt: stamp,
      },
      skills: listSkills(db),
      onboardingSource: analysis.source,
      errorCode: analysis.errorCode,
      uiLanguage,
      today: todayKey(),
    };
  });
}
