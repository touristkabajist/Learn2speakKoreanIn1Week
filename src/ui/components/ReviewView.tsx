// ABOUTME: 遗忘曲线复习：到期/全量资产两种队列（全量按熟悉程度从低到高），翻面卡片+四档评分，完成后回看今日复习内容。

import { useCallback, useEffect, useState } from 'react';
import { Brain, CheckCircle2, Eye, RotateCcw, XCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import type { ReviewQueueDTO, ReviewRoundSummaryDTO, ReviewScope, WordDTO } from '../../contracts/domain';
import type { MessageKey } from '../i18n';
import { Card, EmptyState, ErrorBanner, ProgressBar, SegmentedControl, Spinner, Tag } from './ui';

type TFunc = (key: MessageKey) => string;

interface SubmitResponse {
  word: WordDTO;
  xpGain: number;
  correct: boolean;
}

interface ReviewViewProps {
  t: TFunc;
  reload: () => Promise<void>;
}

const RATINGS: Array<{ rating: number; key: MessageKey; tone: 'danger' | 'warning' | 'brand' | 'success' }> = [
  { rating: 0, key: 'reviewAgain', tone: 'danger' },
  { rating: 1, key: 'reviewHard', tone: 'warning' },
  { rating: 2, key: 'reviewGood', tone: 'brand' },
  { rating: 3, key: 'reviewEasy', tone: 'success' },
];

const RATING_KEYS: MessageKey[] = ['reviewAgain', 'reviewHard', 'reviewGood', 'reviewEasy'];

export function ReviewView({ t, reload }: ReviewViewProps) {
  const [scope, setScope] = useState<ReviewScope>('due');
  const [queueInfo, setQueueInfo] = useState<ReviewQueueDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionXp, setSessionXp] = useState(0);
  const [finished, setFinished] = useState(false);
  const [summary, setSummary] = useState<ReviewRoundSummaryDTO | null>(null);
  const [request, setRequest] = useState(0);

  const load = useCallback(async (nextScope: ReviewScope) => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<ReviewQueueDTO>(`/api/review/queue?scope=${nextScope}`);
      setQueueInfo(response);
      setIndex(0);
      setRevealed(false);
      setSessionXp(0);
      setSummary(null);
      setFinished(response.words.length === 0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load(scope);
  }, [load, scope, request]);

  const switchScope = (next: ReviewScope): void => {
    if (next === scope) return;
    setScope(next);
  };

  const submit = async (rating: number) => {
    const word = queueInfo?.words[index];
    if (!word) return;
    try {
      const response = await api.post<SubmitResponse>('/api/review/submit', { wordId: word.id, rating });
      setSessionXp(value => value + response.xpGain);
      if (index + 1 >= (queueInfo?.words.length ?? 0)) {
        setFinished(true);
        try {
          setSummary(await api.get<ReviewRoundSummaryDTO>('/api/review/round-summary'));
        } catch {
          setSummary(null);
        }
      } else {
        setIndex(value => value + 1);
      }
      setRevealed(false);
      await reload();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    }
  };

  if (loading) return <Spinner label={t('loading')} />;
  if (error) return <ErrorBanner message={error} onRetry={() => setRequest(value => value + 1)} retryLabel={t('retry')} />;
  if (!queueInfo) return null;

  const scopeOptions = [
    { value: 'due' as ReviewScope, label: t('reviewScopeDue') },
    { value: 'all' as ReviewScope, label: t('reviewScopeAll') },
  ];

  if (finished) {
    return (
      <div className="review-view">
        <Card className="review-done">
          <Brain size={34} aria-hidden="true" className="icon-brand" />
          <h2>{t('reviewDone')}</h2>
          <p className="empty-hint">{sessionXp > 0 ? `+${sessionXp} ${t('reviewXp')}` : t('reviewEmptyHint')}</p>
          <div className="review-scope-bar">
            <SegmentedControl options={scopeOptions} value={scope} onChange={switchScope} ariaLabel={t('reviewProgress')} />
            <Tag tone="brand">{t('reviewAssetTotal')} {queueInfo.total}</Tag>
            <Tag tone="warning">{t('reviewDueLabel')} {queueInfo.dueCount}</Tag>
          </div>
        </Card>

        {summary && summary.entries.length > 0 ? (
          <Card className="review-round-card">
            <h3 className="section-title">{t('reviewRoundTitle')}</h3>
            <p className="field-hint">{t('reviewRoundHint')}</p>
            <div className="round-stats">
              <Tag tone="brand">{t('reviewReviewedTotal')} {summary.total}</Tag>
              <Tag tone="success">{t('reviewCorrectTotal')} {summary.correct}</Tag>
              <Tag tone="danger">{t('reviewWrongTotal')} {summary.total - summary.correct}</Tag>
            </div>
            <ul className="round-entry-list">
              {summary.entries.map((entry, entryIndex) => (
                <li key={`${entry.word.id}-${entry.reviewedAt}-${entryIndex}`} className="round-entry">
                  <details>
                    <summary className="round-entry-head">
                      <span className="round-entry-term">{entry.word.term}</span>
                      <span className="round-entry-romaji">{entry.word.romanization}</span>
                      <Tag tone={entry.word.mastery === 'mastered' ? 'success' : entry.word.mastery === 'learning' ? 'brand' : 'neutral'}>
                        {entry.word.mastery === 'mastered' ? t('masteryMastered') : entry.word.mastery === 'learning' ? t('masteryLearning') : t('masteryNew')}
                      </Tag>
                      <Tag tone={entry.correct ? 'success' : 'danger'}>
                        {entry.correct ? <CheckCircle2 size={13} aria-hidden="true" /> : <XCircle size={13} aria-hidden="true" />}
                        {t(RATING_KEYS[entry.rating] ?? 'reviewGood')}
                      </Tag>
                    </summary>
                    <div className="round-entry-detail">
                      <dl className="word-detail">
                        <dt>{t('wordRomanization')}</dt>
                        <dd>{entry.word.romanization}</dd>
                        <dt>{t('wordOrigin')}</dt>
                        <dd>{entry.word.origin}</dd>
                        <dt>{t('wordExplanation')}</dt>
                        <dd>{entry.word.explanation}</dd>
                      </dl>
                      <ul className="example-list">
                        {entry.word.examples.map((example, exampleIndex) => (
                          <li key={`${entry.word.id}-ex-${exampleIndex}`}>
                            <p className="example-korean">{example.korean}</p>
                            <p className="example-translation">{example.translation}</p>
                            <p className="example-note">— {example.note}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
        ) : (
          <Card>
            <EmptyState title={scope === 'all' ? t('reviewAllEmpty') : t('reviewEmpty')} hint={t('reviewEmptyHint')} />
          </Card>
        )}

        <button type="button" className="btn btn-primary review-reset" onClick={() => setRequest(value => value + 1)}>
          <RotateCcw size={14} aria-hidden="true" />
          {t('reviewAnotherRound')}
        </button>
      </div>
    );
  }

  const word = queueInfo.words[index];
  if (!word) return null;
  const progress = queueInfo.words.length === 0 ? 0 : index / queueInfo.words.length;

  return (
    <div className="review-view">
      <div className="review-scope-bar">
        <SegmentedControl options={scopeOptions} value={scope} onChange={switchScope} ariaLabel={t('reviewProgress')} />
        <Tag tone="brand">{t('reviewAssetTotal')} {queueInfo.total}</Tag>
        <Tag tone="warning">{t('reviewDueLabel')} {queueInfo.dueCount}</Tag>
      </div>

      <div className="review-progress-row">
        <span>{t('reviewProgress')} {index + 1}/{queueInfo.words.length}</span>
        <Tag tone="brand">+{sessionXp} XP</Tag>
      </div>
      <ProgressBar value={progress} />

      <Card className={`flashcard ${revealed ? 'revealed' : ''}`}>
        <div className="flashcard-front">
          <Tag tone={word.mastery === 'mastered' ? 'success' : word.mastery === 'learning' ? 'brand' : 'neutral'}>
            {word.mastery === 'mastered' ? t('masteryMastered') : word.mastery === 'learning' ? t('masteryLearning') : t('masteryNew')}
          </Tag>
          <h2 className="flashcard-term">{word.term}</h2>
          <p className="word-romaji large">{word.romanization}</p>
          {!revealed && (
            <button type="button" className="btn btn-primary reveal-btn" onClick={() => setRevealed(true)}>
              <Eye size={16} aria-hidden="true" />
              {t('reviewReveal')}
            </button>
          )}
        </div>

        {revealed && (
          <div className="flashcard-back">
            <dl className="word-detail">
              <dt>{t('wordRomanization')}</dt>
              <dd>{word.romanization}</dd>
              <dt>{t('wordOrigin')}</dt>
              <dd>{word.origin}</dd>
              <dt>{t('wordExplanation')}</dt>
              <dd>{word.explanation}</dd>
            </dl>
            <ul className="example-list">
              {word.examples.map((example, exampleIndex) => (
                <li key={`${word.id}-${exampleIndex}`}>
                  <p className="example-korean">{example.korean}</p>
                  <p className="example-translation">{example.translation}</p>
                  <p className="example-note">— {example.note}</p>
                </li>
              ))}
            </ul>
            <div className="rating-row">
              {RATINGS.map(item => (
                <button
                  key={item.rating}
                  type="button"
                  className={`rating-btn rating-${item.tone}`}
                  onClick={() => void submit(item.rating)}
                >
                  {t(item.key)}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>

      <button type="button" className="btn btn-ghost review-reset" onClick={() => setRequest(value => value + 1)}>
        <RotateCcw size={14} aria-hidden="true" />
        {t('retry')}
      </button>
    </div>
  );
}
