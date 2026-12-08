// ABOUTME: 遗忘曲线复习队列：翻面卡片 + 四档评分，评分驱动服务端 SRS 调度。

import { useCallback, useEffect, useState } from 'react';
import { Brain, Eye, RotateCcw } from 'lucide-react';
import { api, ApiError } from '../api';
import type { WordDTO } from '../../contracts/domain';
import type { MessageKey } from '../i18n';
import { Card, EmptyState, ErrorBanner, ProgressBar, Spinner, Tag } from './ui';

type TFunc = (key: MessageKey) => string;

interface QueueResponse {
  words: WordDTO[];
  today: string;
}

interface SubmitResponse {
  word: WordDTO;
  xpGain: number;
  correct: boolean;
}

interface ReviewViewProps {
  t: TFunc;
  reload: () => Promise<void>;
}

const RATINGS = [
  { rating: 0, key: 'reviewAgain' as MessageKey, tone: 'danger' },
  { rating: 1, key: 'reviewHard' as MessageKey, tone: 'warning' },
  { rating: 2, key: 'reviewGood' as MessageKey, tone: 'brand' },
  { rating: 3, key: 'reviewEasy' as MessageKey, tone: 'success' },
];

export function ReviewView({ t, reload }: ReviewViewProps) {
  const [queue, setQueue] = useState<WordDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [sessionXp, setSessionXp] = useState(0);
  const [finished, setFinished] = useState(false);
  const [request, setRequest] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.get<QueueResponse>('/api/review/queue');
      setQueue(response.words);
      setIndex(0);
      setRevealed(false);
      setSessionXp(0);
      setFinished(response.words.length === 0);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load, request]);

  const submit = async (rating: number) => {
    const word = queue[index];
    if (!word) return;
    try {
      const response = await api.post<SubmitResponse>('/api/review/submit', { wordId: word.id, rating });
      setSessionXp(value => value + response.xpGain);
      if (index + 1 >= queue.length) {
        setFinished(true);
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
  if (finished) {
    return (
      <Card className="review-done">
        <Brain size={34} aria-hidden="true" className="icon-brand" />
        <h2>{t('reviewDone')}</h2>
        <p className="empty-hint">{sessionXp > 0 ? `+${sessionXp} ${t('reviewXp')}` : t('reviewEmptyHint')}</p>
        <EmptyState title={t('reviewEmpty')} hint={t('reviewEmptyHint')} />
      </Card>
    );
  }

  const word = queue[index];
  if (!word) return null;
  const progress = queue.length === 0 ? 0 : index / queue.length;

  return (
    <div className="review-view">
      <div className="review-progress-row">
        <span>{t('reviewProgress')} {index + 1}/{queue.length}</span>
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
