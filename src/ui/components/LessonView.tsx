// ABOUTME: 今日课程：300 字材料、挖空练习本地预检 + 服务端权威评分、新词五段式精讲。

import { useCallback, useEffect, useState } from 'react';
import { BookOpenText, CheckCircle2, Lightbulb, RefreshCw, XCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import { normalizeAnswer, type LessonDTO, type SkillDTO } from '../../contracts/domain';
import type { MessageKey } from '../i18n';
import { Card, ErrorBanner, GhostButton, PrimaryButton, Spinner, Tag } from './ui';

type TFunc = (key: MessageKey) => string;

interface CompleteResponse {
  idempotent: boolean;
  xpGain: number;
  correct: number;
  total: number;
  totalXp: number;
  skill: SkillDTO;
}

interface LessonViewProps {
  t: TFunc;
  reload: () => Promise<void>;
}

export function LessonView({ t, reload }: LessonViewProps) {
  const [lesson, setLesson] = useState<LessonDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [result, setResult] = useState<CompleteResponse | null>(null);
  const [request, setRequest] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const value = await api.get<LessonDTO>('/api/lesson/today');
      setLesson(value);
      setAnswers({});
      setChecked(false);
      setResult(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load, request]);

  const isCorrect = (blankId: string, answer: string): boolean => {
    const item = lesson?.cloze.find(entry => entry.blankId === blankId);
    if (!item) return false;
    return normalizeAnswer(answers[blankId] ?? '') === normalizeAnswer(item.answer);
  };

  const complete = async () => {
    if (!lesson) return;
    try {
      const payload = lesson.cloze.map(item => ({ blankId: item.blankId, answer: answers[item.blankId] ?? '' }));
      const response = await api.post<CompleteResponse>('/api/lesson/complete', { clozeAnswers: payload });
      setResult(response);
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    }
  };

  const regenerate = async () => {
    if (!lesson || lesson.completed) return;
    if (!window.confirm(t('lessonRegenerateConfirm'))) return;
    setLoading(true);
    try {
      const value = await api.post<LessonDTO>('/api/lesson/regenerate');
      setLesson(value);
      setAnswers({});
      setChecked(false);
      setResult(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <Spinner label={t('lessonGenerating')} />;
  if (error) return <ErrorBanner message={error} onRetry={() => setRequest(value => value + 1)} retryLabel={t('retry')} />;
  if (!lesson) return null;

  return (
    <div className="lesson-view">
      <Card className="lesson-head">
        <div>
          <div className="lesson-title-row">
            <BookOpenText size={20} aria-hidden="true" className="icon-brand" />
            <h2>{lesson.topic}</h2>
            {lesson.status === 'fallback' && <Tag tone="warning">{t('lessonFallback')}</Tag>}
            {lesson.completed && <Tag tone="success">{t('lessonCompleted')}</Tag>}
          </div>
          <p className="lesson-meta">{lesson.lessonDate} · {lesson.sourceStyle}</p>
        </div>
        {!lesson.completed && (
          <GhostButton onClick={regenerate}>
            <RefreshCw size={15} aria-hidden="true" />
            {t('lessonRegenerate')}
          </GhostButton>
        )}
      </Card>

      {lesson.status === 'fallback' && (
        <p className="fallback-note">⚠️ {t('lessonFallbackNote')}{lesson.errorCode ? `（${lesson.errorCode}）` : ''}</p>
      )}

      <Card>
        <h3 className="section-title">{t('lessonPassage')}</h3>
        <p className="passage">{lesson.passage}</p>
      </Card>

      <Card>
        <h3 className="section-title">{t('lessonCloze')}</h3>
        <div className="cloze-list">
          {lesson.cloze.map(item => {
            const correct = checked ? isCorrect(item.blankId, item.answer) : null;
            return (
              <div key={item.blankId} className={`cloze-item ${correct === null ? '' : correct ? 'is-correct' : 'is-wrong'}`}>
                <p className="cloze-sentence">{item.sentence}</p>
                <div className="cloze-input-row">
                  <input
                    type="text"
                    className="cloze-input"
                    aria-label={item.blankId}
                    value={answers[item.blankId] ?? ''}
                    disabled={lesson.completed}
                    placeholder="____"
                    onChange={event => setAnswers(prev => ({ ...prev, [item.blankId]: event.target.value }))}
                  />
                  <span className="cloze-hint"><Lightbulb size={14} aria-hidden="true" /> {t('lessonBlankHint')}：{item.hint}</span>
                </div>
                {correct !== null && (
                  <p className="cloze-result">
                    {correct
                      ? <><CheckCircle2 size={15} aria-hidden="true" /> ✓ {item.answer}</>
                      : <><XCircle size={15} aria-hidden="true" /> {t('assessExplanation')}：{item.answer}</>}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        <div className="action-row">
          {!lesson.completed && (
            <GhostButton onClick={() => setChecked(true)} disabled={checked}>
              {checked ? t('lessonRecheck') : t('lessonCheck')}
            </GhostButton>
          )}
          {!lesson.completed && <PrimaryButton onClick={() => void complete()}>{t('lessonComplete')}</PrimaryButton>}
        </div>
        {result && (
          <div className="result-banner" role="status">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>+{result.xpGain} {t('lessonXpEarned')} · {t('lessonCorrect')} {result.correct}/{result.total}</span>
          </div>
        )}
        {lesson.completed && !result && (
          <div className="result-banner" role="status">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>+{lesson.xpEarned} {t('lessonXpEarned')} · {t('lessonCorrect')} {lesson.clozeCorrect}/{lesson.clozeTotal}</span>
          </div>
        )}
      </Card>

      <h3 className="section-title">{t('lessonWords')}（{lesson.words.length}）</h3>
      <div className="word-grid">
        {lesson.words.map(word => (
          <Card key={word.id} className="word-card">
            <div className="word-head">
              <div>
                <span className="word-term">{word.term}</span>
                <span className="word-romaji">{word.romanization}</span>
              </div>
              <Tag tone={word.mastery === 'mastered' ? 'success' : word.mastery === 'learning' ? 'brand' : 'neutral'}>
                {word.mastery === 'mastered' ? t('masteryMastered') : word.mastery === 'learning' ? t('masteryLearning') : t('masteryNew')}
              </Tag>
            </div>
            <dl className="word-detail">
              <dt>{t('wordOrigin')}</dt>
              <dd>{word.origin}</dd>
              <dt>{t('wordExplanation')}</dt>
              <dd>{word.explanation}</dd>
            </dl>
            <ul className="example-list">
              {word.examples.map((example, index) => (
                <li key={`${word.id}-${index}`}>
                  <p className="example-korean">{example.korean}</p>
                  <p className="example-translation">{example.translation}</p>
                  <p className="example-note">— {example.note}</p>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}
