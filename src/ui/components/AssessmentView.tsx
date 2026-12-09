// ABOUTME: 四维镭射图、TOPIK 等级、每周主动测评同页答题器（听力播放/口语录音）与测评历史。

import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Gauge, PlayCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import {
  countAnsweredQuestions,
  type AssessmentDTO,
  type Dimension,
  type SkillDTO,
  type TestDTO,
} from '../../contracts/domain';
import type { MessageKey } from '../i18n';
import { Card, EmptyState, ErrorBanner, PrimaryButton, ProgressBar, Spinner, Tag } from './ui';
import { RadarChart } from './RadarChart';
import { SkillTrendChart } from './SkillTrendChart';
import { AudioPlayButton } from './AudioPlayButton';
import { SpeakingMicButton } from './SpeakingMicButton';

type TFunc = (key: MessageKey) => string;

interface DimensionResult {
  dimension: Dimension;
  correct: number;
  total: number;
  pct: number;
}

interface TestResultResponse {
  correct: number;
  total: number;
  dimensions: DimensionResult[];
  skill: SkillDTO;
  xpGain: number;
  totalXp: number;
}

interface AssessmentViewProps {
  t: TFunc;
  weeklyTestDue: boolean;
  reload: () => Promise<void>;
}

type Mode = 'idle' | 'starting' | 'running' | 'result';

const DIMENSION_KEYS: Record<Dimension, MessageKey> = {
  listening: 'dimListening',
  reading: 'dimReading',
  writing: 'dimWriting',
  speaking: 'dimSpeaking',
};

export function AssessmentView({ t, weeklyTestDue, reload }: AssessmentViewProps) {
  const [assessment, setAssessment] = useState<AssessmentDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('idle');
  const [test, setTest] = useState<TestDTO | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<TestResultResponse | null>(null);
  const [request, setRequest] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setAssessment(await api.get<AssessmentDTO>('/api/assessment'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load, request]);

  // 点击后立即切到等待态（快速跳转测评页），习题生成期间明确提示耐心等待。
  const startTest = async () => {
    setError(null);
    setMode('starting');
    try {
      const generated = await api.post<TestDTO>('/api/test/start');
      setTest(generated);
      setAnswers({});
      setResult(null);
      setMode('running');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
      setMode('idle');
    }
  };

  const submitTest = async () => {
    if (!test) return;
    try {
      const payload = test.questions.map(question => ({
        questionId: question.id,
        answer: answers[question.id] ?? '',
      }));
      const response = await api.post<TestResultResponse>('/api/test/submit', { answers: payload });
      setResult(response);
      setMode('result');
      await reload();
      setRequest(value => value + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    }
  };

  const confirmSubmit = () => {
    if (!test) return;
    const ids = test.questions.map(question => question.id);
    const answered = countAnsweredQuestions(ids, answers);
    const message = answered < test.questions.length
      ? `${t('assessSubmitConfirm')}\n${t('assessUnansweredWarn')}（${answered}/${test.questions.length}）`
      : t('assessSubmitConfirm');
    if (!window.confirm(message)) return;
    void submitTest();
  };

  const setAnswer = (questionId: string, value: string): void => {
    setAnswers(prev => ({ ...prev, [questionId]: value }));
  };

  const dimensionLabels = {
    listening: t('dimListening'),
    reading: t('dimReading'),
    writing: t('dimWriting'),
    speaking: t('dimSpeaking'),
  };

  if (loading) return <Spinner label={t('loading')} />;
  if (error) return <ErrorBanner message={error} onRetry={() => setRequest(value => value + 1)} retryLabel={t('retry')} />;
  if (!assessment) return null;

  if (mode === 'starting') {
    return (
      <div className="test-starting" role="status">
        <Spinner label={t('assessStarting')} />
      </div>
    );
  }

  if (mode === 'running' && test) {
    const ids = test.questions.map(question => question.id);
    const answeredCount = countAnsweredQuestions(ids, answers);
    return (
      <div className="test-runner test-single-page">
        {test.fallback && <p className="fallback-note">⚠️ {t('assessTestFallback')}</p>}
        <div className="test-summary-bar">
          <Tag tone="brand">{t('assessAnswered')} {answeredCount}/{test.questions.length}</Tag>
          <span className="field-hint">{t('assessSinglePageHint')}</span>
        </div>

        {test.questions.map((question, index) => {
          const value = answers[question.id] ?? '';
          const answered = value.trim().length > 0;
          return (
            <Card key={question.id} className={answered ? 'test-question is-answered' : 'test-question'}>
              <div className="review-progress-row">
                <span className="question-number">{t('assessItem')} {index + 1}</span>
                <Tag tone="brand">{t(DIMENSION_KEYS[question.dimension])}</Tag>
                {answered && <Tag tone="success">✓</Tag>}
              </div>
              <p className="test-prompt">{question.prompt}</p>

              {question.dimension === 'listening' && (
                <div className="question-audio">
                  <AudioPlayButton
                    src={question.audioPath ? `/api/test/media?relativePath=${encodeURIComponent(question.audioPath)}` : null}
                    fallbackText={question.listenText}
                    t={t}
                  />
                </div>
              )}

              {question.choices ? (
                <div className="choice-list">
                  {question.choices.map(choice => (
                    <button
                      key={choice}
                      type="button"
                      className={value === choice ? 'choice active' : 'choice'}
                      aria-pressed={value === choice}
                      onClick={() => setAnswer(question.id, choice)}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-answer-row">
                  {question.dimension === 'speaking' && (
                    <SpeakingMicButton t={t} onTranscript={transcript => setAnswer(question.id, transcript)} />
                  )}
                  <input
                    type="text"
                    className="cloze-input large"
                    aria-label={t('assessFillBlank')}
                    placeholder={t('assessFillBlank')}
                    value={value}
                    onChange={event => setAnswer(question.id, event.target.value)}
                  />
                </div>
              )}
            </Card>
          );
        })}

        <div className="test-submit-bar">
          <PrimaryButton onClick={confirmSubmit}>
            <PlayCircle size={16} aria-hidden="true" />
            {t('assessSubmitTest')}
          </PrimaryButton>
        </div>
      </div>
    );
  }

  if (mode === 'result' && result) {
    const mergedSkills = assessment.skills.map(skill => (skill.langCode === 'ko' ? result.skill : skill));
    return (
      <div className="test-result">
        <Card className="result-card">
          <h2>🏆 {t('assessResult')}</h2>
          <p className="result-score">{result.correct}/{result.total} · +{result.xpGain} XP</p>
          <div className="dimension-result-grid">
            {result.dimensions.map(item => (
              <div key={item.dimension} className="dimension-tile">
                <span>{t(DIMENSION_KEYS[item.dimension])}</span>
                <strong>{Math.round(item.pct * 100)}%</strong>
                <ProgressBar value={item.pct} />
                <small>{item.correct}/{item.total}</small>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <h3 className="section-title">{t('assessRadar')}</h3>
          <RadarChart skills={mergedSkills} dimensionLabels={dimensionLabels} size={300} />
        </Card>
        <div className="action-row">
          <PrimaryButton onClick={() => setMode('idle')}>{t('assessBack')}</PrimaryButton>
        </div>
      </div>
    );
  }

  return (
    <div className="assessment-view">
      <Card className="test-entry">
        <div>
          <h2><ClipboardList size={20} aria-hidden="true" /> {t('assessTitle')}</h2>
          <p className="field-hint">{weeklyTestDue ? t('assessTestDue') : t('dashMissionTestOk')}</p>
        </div>
        <PrimaryButton onClick={() => void startTest()}>
          <PlayCircle size={16} aria-hidden="true" />
          {t('assessStartTest')}
        </PrimaryButton>
      </Card>

      {error && <ErrorBanner message={error} onRetry={() => setRequest(value => value + 1)} retryLabel={t('retry')} />}

      <Card>
        <h3 className="section-title"><Gauge size={17} aria-hidden="true" /> {t('assessRadar')}</h3>
        <RadarChart skills={assessment.skills} dimensionLabels={dimensionLabels} size={300} />
      </Card>

      <Card>
        <h3 className="section-title">{t('assessTopik')}</h3>
        <div className="topik-row">
          <div>
            <p className="topik-band">{assessment.topik.bandName}</p>
            <p className="field-hint">
              {t('assessTopikWords')}：{assessment.topik.wordCount}
              {assessment.topik.nextThreshold !== null && ` · ${t('assessTopikNext')} ${assessment.topik.nextThreshold}`}
            </p>
          </div>
          <strong className="topik-percent">{Math.round(assessment.topik.progress * 100)}%</strong>
        </div>
        <ProgressBar value={assessment.topik.progress} />
        <div className="topik-mastery">
          <div className="mastery-head">
            <span>{t('assessMasteryRate')}</span>
            <strong>{Math.round(assessment.topik.masteryRate * 100)}%</strong>
          </div>
          <ProgressBar value={assessment.topik.masteryRate} />
          <p className="field-hint mastery-breakdown">
            {t('assessWordBreakdown')}：{t('masteryMastered')} {assessment.topik.masteredWords} ·
            {t('masteryLearning')} {assessment.topik.learningWords} · {t('masteryNew')} {assessment.topik.newWords} ·
            {t('assessEffectiveWords')} {assessment.topik.effectiveWords}
          </p>
        </div>
      </Card>

      <Card>
        <h3 className="section-title">{t('assessTrend')}</h3>
        <p className="field-hint">{t('assessTrendCaption')}</p>
        {assessment.trend.points.length === 0
          ? <EmptyState title={t('assessNoTrend')} />
          : <SkillTrendChart trend={assessment.trend} t={t} />}
      </Card>

      <Card>
        <h3 className="section-title">{t('assessTestHistory')}</h3>
        {assessment.tests.length === 0 ? (
          <EmptyState title={t('assessNoTests')} />
        ) : (
          <ul className="test-history">
            {assessment.tests.map(item => (
              <li key={item.id}>
                <span>{new Date(item.takenAt).toLocaleString()}</span>
                <Tag tone="brand">{item.correctCount}/{item.questionCount}</Tag>
                <small>{item.model}</small>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
