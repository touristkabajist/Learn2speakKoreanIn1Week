// ABOUTME: 设置：宿主模型目录切换、界面语言、语料来源偏好与自然语言补充偏好。

import { useEffect, useState } from 'react';
import { Check, Cpu, Languages, LibraryBig } from 'lucide-react';
import { api, ApiError } from '../api';
import type { BootstrapDTO, Locale, SettingsDTO } from '../../contracts/domain';
import { CORPUS_KEYS, corpusLabelKey, LOCALE_OPTIONS, type MessageKey } from '../i18n';
import { Card, ErrorBanner, PrimaryButton, Spinner, Tag } from './ui';

type TFunc = (key: MessageKey) => string;

interface ModelsDTO {
  models: Array<{ id: string; source: string; webSearch: boolean; selected: boolean; isDefault: boolean }>;
  selectedId: string | null;
}

interface SettingsViewProps {
  boot: BootstrapDTO;
  t: TFunc;
  reload: () => Promise<void>;
}

export function SettingsView({ boot, t, reload }: SettingsViewProps) {
  const [models, setModels] = useState<ModelsDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<SettingsDTO>(boot.settings);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    api.get<ModelsDTO>('/api/models')
      .then(value => { if (!disposed) setModels(value); })
      .catch((err: unknown) => { if (!disposed) setError(err instanceof ApiError ? err.message : t('errorGeneric')); })
      .finally(() => { if (!disposed) setLoading(false); });
    return () => { disposed = true; };
  }, [t]);

  const toggleCorpus = (key: string) => {
    setSaved(false);
    setForm(prev => {
      const exists = prev.corpusSources.includes(key);
      return {
        ...prev,
        corpusSources: exists ? prev.corpusSources.filter(item => item !== key) : [...prev.corpusSources, key],
      };
    });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.put<SettingsDTO>('/api/settings', {
        uiLanguage: form.uiLanguage,
        modelId: form.modelId,
        corpusSources: form.corpusSources,
        corpusNote: form.corpusNote,
      });
      setSaved(true);
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Spinner label={t('loading')} />;

  return (
    <div className="settings-view">
      {error && <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel={t('retry')} />}

      <Card>
        <h3 className="section-title"><Languages size={17} aria-hidden="true" /> {t('setUiLanguage')}</h3>
        <label className="sr-only" htmlFor="ui-language">{t('setUiLanguage')}</label>
        <select
          id="ui-language"
          className="select-input"
          value={form.uiLanguage}
          onChange={event => { setSaved(false); setForm(prev => ({ ...prev, uiLanguage: event.target.value as Locale })); }}
        >
          {LOCALE_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </Card>

      <Card>
        <h3 className="section-title"><Cpu size={17} aria-hidden="true" /> {t('setModel')}</h3>
        <p className="field-hint">{t('setModelHint')}</p>
        <div className="model-list">
          {(models?.models ?? []).map(model => (
            <button
              key={model.id}
              type="button"
              className={form.modelId === model.id || (form.modelId === null && model.isDefault) ? 'model-item active' : 'model-item'}
              onClick={() => { setSaved(false); setForm(prev => ({ ...prev, modelId: model.id })); }}
            >
              <span className="model-name">{model.id}</span>
              <span className="model-tags">
                <Tag tone="neutral">{model.source}</Tag>
                {model.isDefault && <Tag tone="brand">{t('setModelDefault')}</Tag>}
                {model.webSearch && <Tag tone="success">web</Tag>}
              </span>
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <h3 className="section-title"><LibraryBig size={17} aria-hidden="true" /> {t('setCorpus')}</h3>
        <div className="corpus-chips">
          {CORPUS_KEYS.map(key => {
            const active = form.corpusSources.includes(key);
            return (
              <button
                key={key}
                type="button"
                className={active ? 'chip active' : 'chip'}
                aria-pressed={active}
                onClick={() => toggleCorpus(key)}
              >
                {t(corpusLabelKey(key))}
              </button>
            );
          })}
        </div>
        <label className="field-label" htmlFor="corpus-note">{t('setCorpusNote')}</label>
        <textarea
          id="corpus-note"
          className="text-area"
          rows={3}
          value={form.corpusNote}
          placeholder={t('setCorpusNotePlaceholder')}
          onChange={event => { setSaved(false); setForm(prev => ({ ...prev, corpusNote: event.target.value })); }}
        />
      </Card>

      <Card className="credits-card">
        <p className="field-hint">💡 {t('setCreditsHint')}</p>
        <div className="action-row">
          <PrimaryButton onClick={() => void save()} disabled={saving}>
            {saved ? <><Check size={15} aria-hidden="true" /> {t('saved')}</> : saving ? t('loading') : t('save')}
          </PrimaryButton>
        </div>
      </Card>
    </div>
  );
}
