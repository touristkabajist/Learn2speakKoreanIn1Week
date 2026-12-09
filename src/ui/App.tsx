// ABOUTME: 应用外壳：首屏聚合加载、引导门禁、主导航与界面语言切换，业务视图按 Tab 挂载。

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Brain, Gauge, Home, MessagesSquare, Settings as SettingsIcon } from 'lucide-react';
import { api, ApiError } from './api';
import type { BootstrapDTO, Locale } from '../contracts/domain';
import { LOCALE_OPTIONS, makeT, type MessageKey } from './i18n';
import { Onboarding } from './components/Onboarding';
import { Dashboard } from './components/Dashboard';
import { LessonView } from './components/LessonView';
import { PracticeView } from './components/PracticeView';
import { ReviewView } from './components/ReviewView';
import { AssessmentView } from './components/AssessmentView';
import { SettingsView } from './components/SettingsView';
import { ErrorBanner, Spinner, Tag } from './components/ui';
import { initDeviceStore } from './device-store';

type Tab = 'dashboard' | 'lesson' | 'review' | 'practice' | 'assessment' | 'settings';
type TFunc = (key: MessageKey) => string;

const NAV_ITEMS: Array<{ tab: Tab; key: MessageKey; icon: typeof Home }> = [
  { tab: 'dashboard', key: 'navDashboard', icon: Home },
  { tab: 'lesson', key: 'navLesson', icon: BookOpen },
  { tab: 'review', key: 'navReview', icon: Brain },
  { tab: 'practice', key: 'navPractice', icon: MessagesSquare },
  { tab: 'assessment', key: 'navAssessment', icon: Gauge },
  { tab: 'settings', key: 'navSettings', icon: SettingsIcon },
];

export function App() {
  const [boot, setBoot] = useState<BootstrapDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [request, setRequest] = useState(0);

  const reload = useCallback(async () => {
    const next = await api.get<BootstrapDTO>('/api/bootstrap');
    setBoot(next);
  }, []);

  useEffect(() => {
    let disposed = false;
    setLoading(true);
    setError(null);
    api.get<BootstrapDTO>('/api/bootstrap')
      .then(value => { if (!disposed) setBoot(value); })
      .catch((err: unknown) => { if (!disposed) setError(err instanceof ApiError ? err.message : 'Failed to load'); })
      .finally(() => { if (!disposed) setLoading(false); });
    void initDeviceStore();
    return () => { disposed = true; };
  }, [request]);

  const locale: Locale = boot?.settings.uiLanguage ?? 'zh-CN';
  const t = useMemo<TFunc>(() => makeT(locale), [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = t('appName');
  }, [locale, t]);

  const switchLocale = async (next: Locale) => {
    if (next === locale || !boot) return;
    await api.put('/api/settings', { uiLanguage: next });
    await reload();
  };

  if (loading) {
    return (
      <div className="app-shell">
        <Spinner label={t('loading')} />
      </div>
    );
  }

  if (error || !boot) {
    return (
      <div className="app-shell">
        <ErrorBanner message={error ?? t('errorGeneric')} onRetry={() => setRequest(value => value + 1)} retryLabel={t('retry')} />
      </div>
    );
  }

  if (!boot.onboarded) {
    return <Onboarding locale={locale} t={t} onDone={reload} />;
  }

  return (
    <div className="app-frame" data-test-id="dashboard-ready">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">가</span>
          <div>
            <h1>{t('appName')}</h1>
            <p>{t('appTagline')}</p>
          </div>
        </div>
        <label className="sr-only" htmlFor="topbar-language">{t('setUiLanguage')}</label>
        <select
          id="topbar-language"
          className="select-input language-select"
          value={locale}
          onChange={event => void switchLocale(event.target.value as Locale)}
        >
          {LOCALE_OPTIONS.map(option => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </header>

      <div className="app-body">
        <nav className="sidenav" aria-label="primary">
          {NAV_ITEMS.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.tab}
                type="button"
                className={tab === item.tab ? 'nav-item active' : 'nav-item'}
                aria-current={tab === item.tab ? 'page' : undefined}
                onClick={() => setTab(item.tab)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{t(item.key)}</span>
                {item.tab === 'review' && boot.stats.reviewDue > 0 && <Tag tone="danger">{boot.stats.reviewDue}</Tag>}
              </button>
            );
          })}
        </nav>

        <main className="content">
          {tab === 'dashboard' && <Dashboard boot={boot} t={t} go={setTab} />}
          {tab === 'lesson' && <LessonView t={t} reload={reload} />}
          {tab === 'review' && <ReviewView t={t} reload={reload} />}
          {tab === 'practice' && <PracticeView t={t} />}
          {tab === 'assessment' && <AssessmentView t={t} weeklyTestDue={boot.stats.weeklyTestDue} reload={reload} />}
          {tab === 'settings' && <SettingsView boot={boot} t={t} reload={reload} />}
        </main>
      </div>

      <nav className="bottomnav" aria-label="primary mobile">
        {NAV_ITEMS.map(item => {
          const Icon = item.icon;
          return (
            <button
              key={item.tab}
              type="button"
              className={tab === item.tab ? 'nav-item active' : 'nav-item'}
              aria-current={tab === item.tab ? 'page' : undefined}
              onClick={() => setTab(item.tab)}
            >
              <Icon size={19} aria-hidden="true" />
              <span>{t(item.key)}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
