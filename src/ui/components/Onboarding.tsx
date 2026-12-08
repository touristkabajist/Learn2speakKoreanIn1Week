// ABOUTME: 欢迎向导：多轮 Q&A 对话。第一问经服务端 NLU 分类为单一/歧义/小众三种走向，确认母语后进入第二问并生成画像。

import { useRef, useState } from 'react';
import { Languages, MessageCircleQuestion, Sparkles } from 'lucide-react';
import { api, ApiError } from '../api';
import type { Locale, NativeCandidateDTO, NativeClassifyDTO, SkillDTO } from '../../contracts/domain';
import { LOCALE_OPTIONS, type MessageKey } from '../i18n';
import { Card, ErrorBanner, PrimaryButton, Spinner } from './ui';
import { RadarChart } from './RadarChart';

type TFunc = (key: MessageKey) => string;

interface OnboardingResponse {
  skills: SkillDTO[];
  onboardingSource: string;
  errorCode: string;
  uiLanguage: Locale;
}

interface Bubble {
  id: number;
  role: 'user' | 'assistant';
  text: string;
}

type Step = 'native' | 'ambiguous' | 'niche' | 'other' | 'analyzing' | 'result';

interface OnboardingProps {
  locale: Locale;
  t: TFunc;
  onDone: () => Promise<void>;
}

let bubbleSeq = 0;
const nextId = (): number => {
  bubbleSeq += 1;
  return bubbleSeq;
};

export function Onboarding({ locale, t, onDone }: OnboardingProps) {
  const [step, setStep] = useState<Step>('native');
  const [transcript, setTranscript] = useState<Bubble[]>([
    { id: nextId(), role: 'assistant', text: t('obWelcome') },
    { id: nextId(), role: 'assistant', text: `${t('obStep1Title')} ${t('obStep1Hint')}` },
  ]);
  const [nativeInput, setNativeInput] = useState('');
  const [otherText, setOtherText] = useState('');
  const [classification, setClassification] = useState<NativeClassifyDTO | null>(null);
  const [confirmed, setConfirmed] = useState<NativeCandidateDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OnboardingResponse | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);

  const pushBubble = (role: Bubble['role'], text: string): void => {
    setTranscript(prev => [...prev, { id: nextId(), role, text }]);
  };

  const classify = async (): Promise<void> => {
    const text = nativeInput.trim();
    if (!text) {
      setError(t('obNeedNative'));
      return;
    }
    setError(null);
    pushBubble('user', text);
    setNativeInput('');
    try {
      const verdict = await api.post<NativeClassifyDTO>('/api/onboarding/classify-native', { text });
      setClassification(verdict);
      if (verdict.kind === 'single' && verdict.candidates.length > 0) {
        selectConfirmed(verdict.candidates[0]);
      } else if (verdict.kind === 'ambiguous') {
        pushBubble('assistant', t('obAmbiguous'));
        setStep('ambiguous');
      } else {
        pushBubble('assistant', `${t('obNicheTitle')} ${t('obNicheHint')}`);
        setStep('niche');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    }
  };

  const selectConfirmed = (candidate: NativeCandidateDTO): void => {
    setConfirmed(candidate);
    pushBubble('assistant', `${t('obConfirmed')}${candidate.label}`);
    pushBubble('assistant', `${t('obStep2Title')} ${t('obStep2Hint')}`);
    setStep('other');
  };

  const submitProfile = async (): Promise<void> => {
    if (!confirmed) {
      setError(t('obNeedNative'));
      return;
    }
    setError(null);
    setStep('analyzing');
    try {
      const response = await api.post<OnboardingResponse>('/api/onboarding', {
        nativeCode: confirmed.code,
        nativeLabel: confirmed.label,
        otherText: otherText.trim(),
      });
      setResult(response);
      setStep('result');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
      setStep('other');
    }
  };

  const dimensionLabels = {
    listening: t('dimListening'),
    reading: t('dimReading'),
    writing: t('dimWriting'),
    speaking: t('dimSpeaking'),
  };

  return (
    <div className="onboarding-shell" data-test-id="onboarding-flow">
      <Card className="onboarding-card">
        <div className="onboarding-head">
          <span className="onboarding-logo"><Languages size={22} aria-hidden="true" /></span>
          <h1>{t('appName')}</h1>
          <p>{t('appTagline')}</p>
        </div>

        {error && <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel={t('retry')} />}

        <div className="qa-transcript" ref={transcriptRef} aria-live="polite">
          {transcript.map(bubble => (
            <div key={bubble.id} className={bubble.role === 'user' ? 'qa-bubble qa-user' : 'qa-bubble qa-assistant'}>
              {bubble.role === 'assistant' && <MessageCircleQuestion size={15} aria-hidden="true" className="qa-icon" />}
              <span>{bubble.text}</span>
            </div>
          ))}
        </div>

        {(step === 'native') && (
          <div className="qa-input-row">
            <textarea
              className="text-area"
              rows={2}
              value={nativeInput}
              placeholder={t('obStep1Placeholder')}
              onChange={event => setNativeInput(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  void classify();
                }
              }}
            />
            <PrimaryButton onClick={() => void classify()}>{t('submit')}</PrimaryButton>
          </div>
        )}

        {step === 'ambiguous' && classification && (
          <div className="candidate-grid">
            {classification.candidates.map(candidate => (
              <button key={candidate.code} type="button" className="candidate-btn" onClick={() => selectConfirmed(candidate)}>
                {candidate.label}
              </button>
            ))}
            <button type="button" className="candidate-btn ghost" onClick={() => setStep('native')}>
              {t('obRetryInput')}
            </button>
          </div>
        )}

        {step === 'niche' && (
          <div className="candidate-grid">
            {LOCALE_OPTIONS.map(option => (
              <button
                key={option.value}
                type="button"
                className="candidate-btn"
                onClick={() => selectConfirmed({ code: option.value, label: option.label, uiLocale: option.value })}
              >
                {option.label}
              </button>
            ))}
            <button type="button" className="candidate-btn ghost" onClick={() => setStep('native')}>
              {t('obRetryInput')}
            </button>
          </div>
        )}

        {step === 'other' && (
          <div className="onboarding-step">
            <textarea
              id="other-input"
              className="text-area"
              rows={4}
              value={otherText}
              placeholder={t('obStep2Placeholder')}
              onChange={event => setOtherText(event.target.value)}
            />
            <div className="action-row">
              <PrimaryButton onClick={() => void submitProfile()}>
                <Sparkles size={16} aria-hidden="true" />
                {t('obSubmit')}
              </PrimaryButton>
            </div>
          </div>
        )}

        {step === 'analyzing' && <Spinner label={t('obAnalyzing')} />}

        {step === 'result' && result && (
          <div className="onboarding-result">
            <h2>{t('obResultTitle')}</h2>
            <p className="field-hint">{t('obResultHint')}</p>
            <RadarChart skills={result.skills} dimensionLabels={dimensionLabels} size={320} />
            {result.errorCode && <p className="fallback-note">{t('errorFallback')}（{result.errorCode}）</p>}
            <div className="action-row">
              <PrimaryButton onClick={() => void onDone()}>{t('obEnter')}</PrimaryButton>
            </div>
          </div>
        )}
      </Card>
      <p className="onboarding-locale-hint" aria-hidden="true">{locale}</p>
    </div>
  );
}
