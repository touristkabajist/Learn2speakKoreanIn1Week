// ABOUTME: 设置：宿主模型目录下拉切换、界面语言、课程偏好（纯自然语言输入，服务端 LLM 提取语料标签）与设备权限管理。
// 界面语言与 AI 模型在各自卡片内独立保存（PUT /api/settings 局部补丁，互不覆盖）；课程偏好卡独立提交，设备设置自动保存，页面无全局保存按钮。

import { useEffect, useState } from 'react';
import { Check, Cpu, Languages, LibraryBig, Mic, SlidersHorizontal, Volume2 } from 'lucide-react';
import { api, ApiError } from '../api';
import type { BootstrapDTO, Locale, SettingsDTO } from '../../contracts/domain';
import { LOCALE_OPTIONS, type MessageKey } from '../i18n';
import { Card, ErrorBanner, PrimaryButton, Spinner } from './ui';
import { MicTester } from './MicTester';
import { TokenUsageCard } from './TokenUsageCard';
import { updateDeviceSettings, useDeviceSettings } from '../device-store';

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
  // 界面语言卡的独立保存状态：只提交 uiLanguage，与模型/课程偏好互不干扰。
  const [langSaving, setLangSaving] = useState(false);
  const [langSaved, setLangSaved] = useState(false);
  // AI 模型卡的独立保存状态：只提交 modelId，null 表示跟随宿主默认模型。
  const [modelSaving, setModelSaving] = useState(false);
  const [modelSaved, setModelSaved] = useState(false);
  const device = useDeviceSettings();
  const [volume, setVolume] = useState(device.volume);
  const [deviceSaved, setDeviceSaved] = useState(false);
  // 课程偏好卡的独立提交状态：只提交 corpusSources/corpusNote，与两张卡片的独立保存互不干扰。
  const [prefSaving, setPrefSaving] = useState(false);
  const [prefSaved, setPrefSaved] = useState(false);

  useEffect(() => {
    setVolume(device.volume);
  }, [device.volume]);

  // 滑块拖动只更新本地状态，停顿 300ms 后持久化，避免每个刻度都发请求。
  useEffect(() => {
    if (volume === device.volume) return;
    setDeviceSaved(false);
    const timer = setTimeout(() => {
      updateDeviceSettings({ volume })
        .then(() => setDeviceSaved(true))
        .catch(() => setError(t('errorGeneric')));
    }, 300);
    return () => clearTimeout(timer);
  }, [volume, device.volume, t]);

  const toggleMic = (): void => {
    setDeviceSaved(false);
    updateDeviceSettings({ micEnabled: !device.micEnabled })
      .then(() => setDeviceSaved(true))
      .catch(() => setError(t('errorGeneric')));
  };

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    api.get<ModelsDTO>('/api/models')
      .then(value => { if (!disposed) setModels(value); })
      .catch((err: unknown) => { if (!disposed) setError(err instanceof ApiError ? err.message : t('errorGeneric')); })
      .finally(() => { if (!disposed) setLoading(false); });
    return () => { disposed = true; };
  }, [t]);

  // 界面语言局部保存：服务端补丁语义只更新 ui_language，不动模型与课程偏好。
  const saveLanguage = async (): Promise<void> => {
    setLangSaving(true);
    setError(null);
    try {
      await api.put<SettingsDTO>('/api/settings', { uiLanguage: form.uiLanguage });
      setLangSaved(true);
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setLangSaving(false);
    }
  };

  // AI 模型局部保存：模型目录合法性由服务端校验，非法模型返回 MODEL_NOT_IN_CATALOG。
  const saveModel = async (): Promise<void> => {
    setModelSaving(true);
    setError(null);
    try {
      await api.put<SettingsDTO>('/api/settings', { modelId: form.modelId });
      setModelSaved(true);
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setModelSaving(false);
    }
  };

  // 课程偏好局部提交：只发送自然语言偏好，语料标签由服务端 LLM 提取后持久化。
  const submitPreferences = async () => {
    setPrefSaving(true);
    setError(null);
    try {
      await api.put<SettingsDTO>('/api/settings', {
        corpusNote: form.corpusNote,
      });
      setPrefSaved(true);
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setPrefSaving(false);
    }
  };

  if (loading) return <Spinner label={t('loading')} />;

  const defaultModel = models?.models.find(model => model.isDefault) ?? null;
  // 下拉框空值选项代表 modelId=null（跟随宿主默认模型），其余选项为具体模型 ID。
  const modelSelectValue = form.modelId ?? '';

  return (
    <div className="settings-view">
      {error && <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel={t('retry')} />}

      <Card>
        <h3 className="section-title"><Languages size={17} aria-hidden="true" /> {t('setUiLanguage')}</h3>
        <label className="sr-only" htmlFor="ui-language">{t('setUiLanguage')}</label>
        <div className="inline-form-row">
          <select
            id="ui-language"
            className="select-input"
            value={form.uiLanguage}
            onChange={event => { setLangSaved(false); setForm(prev => ({ ...prev, uiLanguage: event.target.value as Locale })); }}
          >
            {LOCALE_OPTIONS.map(option => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <PrimaryButton onClick={() => void saveLanguage()} disabled={langSaving}>
            {langSaved ? <><Check size={15} aria-hidden="true" /> {t('saved')}</> : langSaving ? t('loading') : t('save')}
          </PrimaryButton>
        </div>
      </Card>

      <Card>
        <h3 className="section-title"><Cpu size={17} aria-hidden="true" /> {t('setModel')}</h3>
        <p className="field-hint">{t('setModelHint')}</p>
        <p className="field-hint">💡 {t('setCreditsHint')}</p>
        <label className="sr-only" htmlFor="model-select">{t('setModel')}</label>
        <div className="inline-form-row">
          <select
            id="model-select"
            className="select-input"
            value={modelSelectValue}
            onChange={event => {
              setModelSaved(false);
              const next = event.target.value;
              setForm(prev => ({ ...prev, modelId: next === '' ? null : next }));
            }}
          >
            <option value="">
              {defaultModel ? `${t('setModelDefault')} · ${defaultModel.id}` : t('setModelDefault')}
            </option>
            {(models?.models ?? []).map(model => (
              <option key={model.id} value={model.id}>
                {`${model.id} · ${model.source}${model.isDefault ? ` · ${t('setModelDefault')}` : ''}${model.webSearch ? ' · web' : ''}`}
              </option>
            ))}
          </select>
          <PrimaryButton onClick={() => void saveModel()} disabled={modelSaving}>
            {modelSaved ? <><Check size={15} aria-hidden="true" /> {t('saved')}</> : modelSaving ? t('loading') : t('save')}
          </PrimaryButton>
        </div>
      </Card>

      <Card>
        <h3 className="section-title"><LibraryBig size={17} aria-hidden="true" /> {t('setCorpus')}</h3>
        <p className="field-hint">{t('setCorpusHint')}</p>
        <label className="field-label" htmlFor="corpus-note">{t('setCorpusNote')}</label>
        <textarea
          id="corpus-note"
          className="text-area"
          rows={3}
          value={form.corpusNote}
          placeholder={t('setCorpusNotePlaceholder')}
          onChange={event => { setPrefSaved(false); setForm(prev => ({ ...prev, corpusNote: event.target.value })); }}
        />
        <div className="action-row">
          <PrimaryButton onClick={() => void submitPreferences()} disabled={prefSaving}>
            {prefSaved ? <><Check size={15} aria-hidden="true" /> {t('saved')}</> : prefSaving ? t('loading') : t('submit')}
          </PrimaryButton>
        </div>
      </Card>

      <Card>
        <h3 className="section-title"><SlidersHorizontal size={17} aria-hidden="true" /> {t('setDevice')}</h3>
        <div className="device-row">
          <div className="device-row-text">
            <p className="field-label"><Volume2 size={14} aria-hidden="true" /> {t('setDeviceVolume')}</p>
            <p className="field-hint">{t('setDeviceVolumeHint')}</p>
          </div>
          <div className="volume-control">
            <input
              type="range"
              min={0}
              max={10}
              step={1}
              className="volume-slider"
              aria-label={t('setDeviceVolume')}
              value={volume}
              onChange={event => setVolume(Number(event.target.value))}
            />
            <span className="volume-value" aria-live="polite">{volume}</span>
          </div>
        </div>
        <div className="device-row">
          <div className="device-row-text">
            <p className="field-label"><Mic size={14} aria-hidden="true" /> {t('setMic')}</p>
            <p className="field-hint">{device.micEnabled ? t('setMicEnabledHint') : t('setMicDisabledHint')}</p>
          </div>
          <button
            type="button"
            className={device.micEnabled ? 'switch active' : 'switch'}
            role="switch"
            aria-checked={device.micEnabled}
            aria-label={t('setMic')}
            onClick={toggleMic}
          >
            <span className="switch-knob" />
          </button>
        </div>
        <MicTester t={t} />
        {deviceSaved && <p className="device-saved" role="status">✓ {t('saved')}</p>}
      </Card>

      <TokenUsageCard t={t} />
    </div>
  );
}
