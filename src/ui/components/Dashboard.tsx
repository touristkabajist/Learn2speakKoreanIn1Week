// ABOUTME: 游戏化主页：等级经验、连续打卡、今日任务、徽章、学习日历与能力镭射缩略图。

import { Award, CalendarDays, Flame, Target, Trophy } from 'lucide-react';
import type { BootstrapDTO } from '../../contracts/domain';
import type { MessageKey } from '../i18n';
import { Card, ProgressBar, Tag } from './ui';
import { RadarChart } from './RadarChart';

type TFunc = (key: MessageKey) => string;
type Tab = 'dashboard' | 'lesson' | 'review' | 'assessment' | 'settings';

const BADGE_LABELS: Record<string, MessageKey> = {
  first_lesson: 'badgeFirstLesson',
  streak_3: 'badgeStreak3',
  streak_7: 'badgeStreak7',
  words_10: 'badgeWords10',
  words_50: 'badgeWords50',
  first_test: 'badgeFirstTest',
  xp_500: 'badgeXp500',
};

interface DashboardProps {
  boot: BootstrapDTO;
  t: TFunc;
  go: (tab: Tab) => void;
}

export function Dashboard({ boot, t, go }: DashboardProps) {
  const { stats, skills } = boot;
  const dimensionLabels = {
    listening: t('dimListening'),
    reading: t('dimReading'),
    writing: t('dimWriting'),
    speaking: t('dimSpeaking'),
  };

  return (
    <div className="dashboard">
      <Card className="hero-card">
        <div className="hero-main">
          <p className="hero-greeting">{t('dashHello')}，{boot.profile?.nativeLabel ?? ''} 👋</p>
          <h2>
            {t('dashLevel')} {stats.level}
            <Tag tone="brand">{t('dashXp')} {stats.xp}</Tag>
          </h2>
          <ProgressBar value={stats.levelProgress} />
        </div>
        <div className="hero-stats">
          <div className="hero-stat">
            <Flame size={20} aria-hidden="true" className="icon-flame" />
            <strong>{stats.streak}</strong>
            <span>{t('dashStreak')}（{t('dashDayUnit')}）</span>
          </div>
          <div className="hero-stat">
            <CalendarDays size={20} aria-hidden="true" />
            <strong>{stats.daysActive}</strong>
            <span>{t('dashCalendar')}</span>
          </div>
          <div className="hero-stat">
            <Trophy size={20} aria-hidden="true" />
            <strong>{stats.wordsMastered}</strong>
            <span>{t('dashWords')}</span>
          </div>
        </div>
      </Card>

      <h3 className="section-title"><Target size={17} aria-hidden="true" /> {t('dashMissions')}</h3>
      <div className="mission-grid">
        <button type="button" className="mission-card" onClick={() => go('lesson')}>
          <span className="mission-icon lesson-icon">📖</span>
          <strong>{t('dashMissionLesson')}</strong>
          <p>{t('dashMissionLessonDesc')}</p>
          <span className="mission-cta">{t('dashStart')} →</span>
        </button>
        <button type="button" className="mission-card" onClick={() => go('review')}>
          <span className="mission-icon review-icon">🧠</span>
          <strong>{t('dashMissionReview')}</strong>
          <p>{t('dashMissionReviewDesc')}</p>
          <span className="mission-cta">
            {stats.reviewDue > 0 && <Tag tone="danger">{stats.reviewDue}</Tag>} {t('dashStart')} →
          </span>
        </button>
        <button type="button" className="mission-card" onClick={() => go('assessment')}>
          <span className="mission-icon test-icon">🎯</span>
          <strong>{t('dashMissionTest')}</strong>
          <p>{stats.weeklyTestDue ? t('dashMissionTestDue') : t('dashMissionTestOk')}</p>
          <span className="mission-cta">
            {stats.weeklyTestDue && <Tag tone="warning">{t('assessTestDue')}</Tag>} {t('dashStart')} →
          </span>
        </button>
      </div>

      <div className="dashboard-columns">
        <Card>
          <h3 className="section-title"><Award size={17} aria-hidden="true" /> {t('dashBadges')}</h3>
          <ul className="badge-grid">
            {stats.badges.map(badge => (
              <li key={badge.id} className={badge.earned ? 'badge earned' : 'badge locked'}>
                <span className="badge-medal">{badge.earned ? '🏅' : '🔒'}</span>
                <span>{t(BADGE_LABELS[badge.id] ?? 'badgeFirstLesson')}</span>
              </li>
            ))}
          </ul>
          <h3 className="section-title calendar-title"><CalendarDays size={17} aria-hidden="true" /> {t('dashCalendar')}</h3>
          <div className="heatmap" role="img" aria-label="learning calendar">
            {stats.calendar.map(day => (
              <span
                key={day.day}
                className={day.xp > 0 ? 'heat on' : 'heat'}
                title={`${day.day} · ${day.xp} XP`}
                style={day.xp > 0 ? { opacity: Math.min(1, 0.45 + day.xp / 120) } : undefined}
              />
            ))}
          </div>
        </Card>
        <Card>
          <h3 className="section-title">{t('dashSkills')}</h3>
          {skills.length > 0
            ? <RadarChart skills={skills} dimensionLabels={dimensionLabels} size={272} />
            : <p className="empty-hint">{t('notOnboarded')}</p>}
        </Card>
      </div>
    </div>
  );
}
