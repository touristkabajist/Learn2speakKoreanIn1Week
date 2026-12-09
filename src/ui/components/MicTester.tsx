// ABOUTME: 话筒测试：实时电平表 + 短录音本地回放，不写库不上传；麦克风总开关关闭时禁用。

import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Mic, Square, Volume2 } from 'lucide-react';
import { useDeviceSettings } from '../device-store';
import { volumeFactor } from '../../contracts/domain';
import type { MessageKey } from '../i18n';

type TFunc = (key: MessageKey) => string;
type TestPhase = 'idle' | 'requesting' | 'recording' | 'recorded' | 'denied';
type PermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported';

interface MicTesterProps {
  t: TFunc;
}

const PERMISSION_LABEL: Record<Exclude<PermissionState, 'unsupported'>, MessageKey> = {
  granted: 'micPermGranted',
  prompt: 'micPermPrompt',
  denied: 'micPermDenied',
};

export function MicTester({ t }: MicTesterProps) {
  const device = useDeviceSettings();
  const [phase, setPhase] = useState<TestPhase>('idle');
  const [level, setLevel] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [permission, setPermission] = useState<PermissionState>('unsupported');
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const contextRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const clipRef = useRef<string | null>(null);

  useEffect(() => {
    if (!navigator.permissions?.query) return;
    let cancelled = false;
    navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then(result => {
        if (cancelled) return;
        setPermission(result.state as PermissionState);
        result.onchange = () => {
          if (!cancelled) setPermission(result.state as PermissionState);
        };
      })
      .catch(() => {
        if (!cancelled) setPermission('unsupported');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const stopMeter = (): void => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    void contextRef.current?.close().catch(() => undefined);
    contextRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  };

  useEffect(() => () => {
    stopMeter();
    if (clipRef.current) URL.revokeObjectURL(clipRef.current);
  }, []);

  const start = async (): Promise<void> => {
    setPhase('requesting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const AudioContextCtor = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) throw new Error('AudioContext unsupported');
      const context = new AudioContextCtor();
      contextRef.current = context;
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const samples = new Uint8Array(analyser.frequencyBinCount);
      const tick = (): void => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (let i = 0; i < samples.length; i += 1) {
          const deviation = (samples[i] - 128) / 128;
          sum += deviation * deviation;
        }
        setLevel(Math.min(1, Math.sqrt(sum / samples.length) * 3));
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      const preferredMime = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ].find(mime => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) ?? '';
      const recorder = new MediaRecorder(stream, preferredMime ? { mimeType: preferredMime } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = event => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (clipRef.current) URL.revokeObjectURL(clipRef.current);
        const url = URL.createObjectURL(blob);
        clipRef.current = url;
        setClipUrl(url);
      };
      recorderRef.current = recorder;
      recorder.start();
      setSeconds(0);
      timerRef.current = setInterval(() => setSeconds(value => value + 1), 1000);
      setPhase('recording');
    } catch {
      stopMeter();
      setPhase('denied');
    }
  };

  const stop = (): void => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    stopMeter();
    setLevel(0);
    setPhase('recorded');
  };

  const retest = (): void => {
    setPhase('idle');
    setLevel(0);
    setSeconds(0);
  };

  const disabled = !device.micEnabled;

  return (
    <div className="mic-tester">
      <div className="mic-tester-head">
        <p className="field-label">{t('micTest')}</p>
        {permission !== 'unsupported' && (
          <span className={`mic-permission permission-${permission}`}>
            {t('micPermission')}：{t(PERMISSION_LABEL[permission])}
          </span>
        )}
      </div>

      {phase === 'recording' && (
        <div className="mic-meter" role="progressbar" aria-valuenow={Math.round(level * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="mic-meter-fill" style={{ width: `${Math.round(level * 100)}%` }} />
        </div>
      )}

      <div className="mic-tester-actions">
        {phase === 'requesting' && (
          <button type="button" className="btn btn-ghost" disabled>
            <LoaderCircle className="spin" size={15} aria-hidden="true" />
            {t('loading')}
          </button>
        )}
        {(phase === 'idle' || phase === 'denied') && (
          <button type="button" className="btn btn-primary" disabled={disabled} onClick={() => void start()}>
            <Mic size={15} aria-hidden="true" />
            {t('micTestStart')}
          </button>
        )}
        {phase === 'recording' && (
          <button type="button" className="btn btn-primary recording-active" onClick={stop}>
            <Square size={15} aria-hidden="true" />
            {t('micTestStop')} · {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
          </button>
        )}
        {phase === 'recorded' && (
          <button type="button" className="btn btn-ghost" onClick={retest}>
            <Mic size={15} aria-hidden="true" />
            {t('micTestRetest')}
          </button>
        )}
        {disabled && <p className="field-hint">{t('setMicDisabledHint')}</p>}
        {phase === 'denied' && <p className="mic-error" role="alert">{t('micDenied')}</p>}
        {phase === 'recording' && <p className="field-hint">{t('micTestRecording')}</p>}
      </div>

      {phase === 'recorded' && clipUrl && (
        <div className="mic-playback">
          <Volume2 size={15} aria-hidden="true" />
          <audio
            controls
            preload="none"
            src={clipUrl}
            ref={element => {
              if (element) element.volume = volumeFactor(device.volume);
            }}
          />
          <span className="field-hint">{t('micTestPlayback')}</span>
        </div>
      )}
    </div>
  );
}
