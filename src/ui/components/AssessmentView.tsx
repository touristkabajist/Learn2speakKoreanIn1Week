// ABOUTME: 四维镭射图、TOPIK 等级、每周主动测评答题器与测评历史。

import { useCallback, useEffect, useState } from 'react';
import { ClipboardList, Gauge, PlayCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import type { AssessmentDTO, Dimension, SkillDTO, TestDTO } from '../../contracts/domain';
import type { MessageKey } from '../i18n';
import { Card, EmptyState, ErrorBanner, PrimaryButton, ProgressBar, Spinner, Tag } from './ui';
import { RadarChart } from './RadarChart';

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

type Mode = 'idle' | 'running' | 'result';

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
  const [questionIndex, setQuestionIndex] = useState(0);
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

  const startTest = async () => {
    setError(null);
    try {
      const generated = await api.post<TestDTO>('/api/test/start');
      setTest(generated);
      setAnswers({});
      setQuestionIndex(0);
      setResult(null);
      setMode('running');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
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

  const dimensionLabels = {
    listening: t('dimListening'),
    reading: t('dimReading'),
    writing: t('dimWriting'),
    speaking: t('dimSpeaking'),
  };

  if (loading) return <Spinner label={t('loading')} />;
  if (error) return <ErrorBanner message={error} onRetry={() => setRequest(value => value + 1)} retryLabel={t('retry')} />;
  if (!assessment) return null;

  if (mode === 'running' && test) {
    const question = test.questions[questionIndex];
    const answered = Boolean(answers[question.id]?.trim());
    return (
      <div className="test-runner">
        {test.fallback && <p className="fallback-note">⚠️ {t('assessTestFallback')}</p>}
        <div className="review-progress-row">
          <span>{t('assessQuestion')} {questionIndex + 1} {t('assessOf')} {test.questions.length}</span>
          <Tag tone="brand">{t(DIMENSION_KEYS[question.dimension])}</Tag>
        </div>
        <ProgressBar value={(questionIndex + 1) / test.questions.length} />
        <Card className="test-question">
          <p className="test-prompt">{question.prompt}</p>
          {question.choices ? (
            <div className="choice-list">
              {question.choices.map(choice => (
                <button
                  key={choice}
                  type="button"
                  className={answers[question.id] === choice ? 'choice active' : 'choice'}
                  onClick={() => setAnswers(prev => ({ ...prev, [question.id]: choice }))}
                >
                  {choice}
                </button>
              ))}
            </div>
          ) : (
            <input
              type="text"
              className="cloze-input large"
              aria-label={t('assessFillBlank')}
              placeholder={t('assessFillBlank')}
              value={answers[question.id] ?? ''}
              onChange={event => setAnswers(prev => ({ ...prev, [question.id]: event.target.value }))}
            />
          )}
        </Card>
        <div className="action-row split">
          <button type="button" className="btn btn-ghost" disabled={questionIndex === 0} onClick={() => setQuestionIndex(value => value - 1)}>
            {t('back')}
          </button>
          {questionIndex + 1 < test.questions.length ? (
            <PrimaryButton disabled={!answered} onClick={() => setQuestionIndex(value => value + 1)}>{t('next')}</PrimaryButton>
          ) : (
            <PrimaryButton disabled={!answered} onClick={() => void submitTest()}>{t('assessSubmitTest')}</PrimaryButton>
          )}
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
