// ABOUTME: 口语题麦克风按钮：MediaRecorder 录音上传 /api/test/voice 转写，回填文本答案后仍可手动修改；受设备麦克风开关控制。

import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Mic, Square } from 'lucide-react';
import { api } from '../api';
import { useDeviceSettings } from '../device-store';
import type { MessageKey } from '../i18n';

type TFunc = (key: MessageKey) => string;

interface VoiceResponse {
  transcript: string;
}

interface SpeakingMicButtonProps {
  t: TFunc;
  onTranscript: (transcript: string) => void;
}

export function SpeakingMicButton({ t, onTranscript }: SpeakingMicButtonProps) {
  const device = useDeviceSettings();
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [failed, setFailed] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const stopStream = (): void => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  };

  useEffect(() => () => {
    recorderRef.current?.state !== 'inactive' && recorderRef.current?.stop();
    stopStream();
  }, []);

  const stopRecording = (): void => {
    recorderRef.current?.stop();
    setRecording(false);
  };

  const startRecording = async (): Promise<void> => {
    setFailed(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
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
      recorder.onstop = async () => {
        stopStream();
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        setTranscribing(true);
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => reject(reader.error ?? new Error('read failed'));
            reader.readAsDataURL(new File([blob], 'voice.webm', { type: blob.type }));
          });
          const response = await api.post<VoiceResponse>('/api/test/voice', {
            fileName: 'voice.webm',
            mimeType: blob.type || 'audio/webm',
            sizeBytes: blob.size,
            dataBase64: dataUrl,
          });
          if (response.transcript.trim()) onTranscript(response.transcript.trim());
        } catch {
          // 转写失败不阻断答题，用户仍可手动输入文本答案。
          setFailed(true);
        } finally {
          setTranscribing(false);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      stopStream();
      setFailed(true);
    }
  };

  if (!device.micEnabled) {
    return (
      <button type="button" className="btn btn-ghost speaking-mic" disabled title={t('assessSpeakMicOff')}>
        <Mic size={15} aria-hidden="true" />
        {t('assessSpeakMicOff')}
      </button>
    );
  }

  return (
    <div className="speaking-mic-wrap">
      <button
        type="button"
        className={recording ? 'btn btn-primary speaking-mic recording-active' : 'btn btn-ghost speaking-mic'}
        disabled={transcribing}
        aria-pressed={recording}
        onClick={() => (recording ? stopRecording() : void startRecording())}
      >
        {transcribing
          ? <><LoaderCircle className="spin" size={15} aria-hidden="true" /> {t('assessSpeakTranscribing')}</>
          : recording
            ? <><Square size={15} aria-hidden="true" /> {t('micStop')}</>
            : <><Mic size={15} aria-hidden="true" /> {t('assessSpeakMic')}</>}
      </button>
      {failed && <small className="mic-error" role="alert">{t('micFailed')}</small>}
    </div>
  );
}
