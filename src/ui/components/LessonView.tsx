// ABOUTME: 今日课程：300 字材料、挖空练习本地预检 + 服务端权威评分、新词五段式精讲；支持当日历史回看与按自然语言需求重新生成。

import { useCallback, useEffect, useState } from 'react';
import { Archive, BookOpenText, CheckCircle2, Lightbulb, RefreshCw, XCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import {
  normalizeAnswer,
  type LessonDTO,
  type LessonHistoryDTO,
  type LessonHistoryEntryDTO,
  type SkillDTO,
} from '../../contracts/domain';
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

function formatTime(iso: string): string {
  if (!iso) return '';
  return iso.includes('T') ? iso.replace('T', ' ').slice(0, 19) : iso;
}

function chipTime(iso: string): string {
  return formatTime(iso).slice(11, 16);
}

/** 当日课程历史条：归档版本可点击回看，活跃版本为当前课程、不可点击。 */
function HistoryBar({ history, onSelect, t }: { history: LessonHistoryDTO; onSelect: (key: string) => void; t: TFunc }) {
  if (history.lessons.length <= 1) return null;
  return (
    <Card className="lesson-history-card">
      <h3 className="section-title"><Archive size={17} aria-hidden="true" /> {t('lessonHistoryTitle')}（{history.lessons.length}）</h3>
      <div className="lesson-history-bar">
        {history.lessons.map(entry => (
          <button
            key={entry.key}
            type="button"
            className={entry.isActive ? 'lesson-history-chip active' : 'lesson-history-chip'}
            onClick={() => { if (!entry.isActive) onSelect(entry.key); }}
            disabled={entry.isActive}
            title={entry.userRequest ? `${t('lessonRegenRequest')}：${entry.userRequest}` : entry.topic}
          >
            <span className="lesson-history-time">{chipTime(entry.createdAt)}</span>
            <span className="lesson-history-topic">{entry.topic}</span>
            {entry.isActive && <Tag tone="brand">{t('lessonHistoryCurrent')}</Tag>}
          </button>
        ))}
      </div>
    </Card>
  );
}

/** 归档课程只读视图：展示完整快照内容，不提供答题、结课与重新生成操作。 */
function ArchivedView({ entry, t, onBack }: { entry: LessonHistoryEntryDTO; t: TFunc; onBack: () => void }) {
  return (
    <div className="lesson-view">
      <Card className="lesson-head">
        <div>
          <div className="lesson-title-row">
            <BookOpenText size={20} aria-hidden="true" className="icon-brand" />
            <h2>{entry.topic}</h2>
            <Tag tone="neutral">{t('lessonHistoryArchived')}</Tag>
            {entry.status === 'fallback' && <Tag tone="warning">{t('lessonFallback')}</Tag>}
          </div>
          <p className="lesson-meta">{entry.lessonDate} · {entry.sourceStyle} · {formatTime(entry.createdAt)}</p>
          {entry.userRequest && (
            <p className="lesson-history-request">💬 {t('lessonRegenRequest')}：{entry.userRequest}</p>
          )}
        </div>
        <GhostButton onClick={onBack}>{t('lessonHistoryBack')}</GhostButton>
      </Card>

      <p className="fallback-note">📖 {t('lessonHistoryReadonly')}</p>

      <Card>
        <h3 className="section-title">{t('lessonPassage')}</h3>
        <p className="passage">{entry.passage}</p>
      </Card>

      <Card>
        <h3 className="section-title">{t('lessonCloze')}</h3>
        <div className="cloze-list">
          {entry.cloze.map(item => (
            <div key={item.blankId} className="cloze-item">
              <p className="cloze-sentence">{item.sentence}</p>
              <p className="cloze-result">
                <CheckCircle2 size={15} aria-hidden="true" /> {item.answer}
              </p>
              <span className="cloze-hint"><Lightbulb size={14} aria-hidden="true" /> {t('lessonBlankHint')}：{item.hint}</span>
            </div>
          ))}
        </div>
      </Card>

      <h3 className="section-title">{t('lessonWords')}（{entry.words.length}）</h3>
      <div className="word-grid">
        {entry.words.map((word, index) => (
          <Card key={`${entry.key}-${index}`} className="word-card">
            <div className="word-head">
              <div>
                <span className="word-term">{word.term}</span>
                <span className="word-romaji">{word.romanization}</span>
              </div>
            </div>
            <dl className="word-detail">
              <dt>{t('wordOrigin')}</dt>
              <dd>{word.origin}</dd>
              <dt>{t('wordExplanation')}</dt>
              <dd>{word.explanation}</dd>
            </dl>
            <ul className="example-list">
              {word.examples.map((example, exampleIndex) => (
                <li key={`${entry.key}-${index}-${exampleIndex}`}>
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

export function LessonView({ t, reload }: LessonViewProps) {
  const [lesson, setLesson] = useState<LessonDTO | null>(null);
  const [history, setHistory] = useState<LessonHistoryDTO>({ lessons: [] });
  const [viewingKey, setViewingKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [result, setResult] = useState<CompleteResponse | null>(null);
  const [request, setRequest] = useState(0);
  const [wish, setWish] = useState('');
  const [regenerating, setRegenerating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [value, historyValue] = await Promise.all([
        api.get<LessonDTO>('/api/lesson/today'),
        api.get<LessonHistoryDTO>('/api/lesson/history'),
      ]);
      setLesson(value);
      setHistory(historyValue);
      setAnswers({});
      setChecked(false);
      setResult(null);
      setViewingKey(null);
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

  // 归档式重新生成：当前课程由服务端快照进历史表，可带自然语言需求引导 LLM 重新生成。
  const regenerate = async () => {
    if (!lesson || lesson.completed || regenerating) return;
    setRegenerating(true);
    setError(null);
    try {
      await api.post<LessonDTO>('/api/lesson/regenerate', { userRequest: wish.trim() });
      setWish('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setRegenerating(false);
    }
  };

  if (loading) return <Spinner label={t('lessonGenerating')} />;
  if (error) return <ErrorBanner message={error} onRetry={() => setRequest(value => value + 1)} retryLabel={t('retry')} />;
  if (!lesson) return null;

  const viewing = viewingKey ? history.lessons.find(entry => entry.key === viewingKey) ?? null : null;
  if (viewing) {
    return <ArchivedView entry={viewing} t={t} onBack={() => setViewingKey(null)} />;
  }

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
      </Card>

      {lesson.status === 'fallback' && (
        <p className="fallback-note">⚠️ {t('lessonFallbackNote')}{lesson.errorCode ? `（${lesson.errorCode}）` : ''}</p>
      )}

      <HistoryBar history={history} onSelect={setViewingKey} t={t} />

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

      <Card className="lesson-regen-card">
        <h3 className="section-title"><RefreshCw size={17} aria-hidden="true" /> {t('lessonRegenerate')}</h3>
        <p className="field-hint">{t('lessonRegenWishHint')}</p>
        <textarea
          className="text-area"
          rows={3}
          maxLength={500}
          value={wish}
          disabled={lesson.completed || regenerating}
          placeholder={t('lessonRegenWishPlaceholder')}
          onChange={event => setWish(event.target.value)}
        />
        <div className="action-row">
          <PrimaryButton onClick={() => void regenerate()} disabled={lesson.completed || regenerating}>
            <RefreshCw size={15} aria-hidden="true" />
            {regenerating ? t('generating') : t('lessonRegenerate')}
          </PrimaryButton>
        </div>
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
