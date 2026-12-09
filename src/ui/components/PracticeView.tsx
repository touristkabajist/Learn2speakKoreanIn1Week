// ABOUTME: 练习模块视图：AI 韩语导师聊天、语音输入（录音转写回填）、文件上传（图片/音频/文本）与附件回放。

import { useEffect, useRef, useState } from 'react';
import { Eraser, FileText, Image as ImageIcon, LoaderCircle, Mic, Paperclip, SendHorizontal, Square } from 'lucide-react';
import { api, ApiError } from '../api';
import {
  MAX_ATTACHMENTS,
  MAX_UPLOAD_BYTES,
  type AttachmentKind,
  type PracticeAttachmentDTO,
  type PracticeMessageDTO,
} from '../../contracts/domain';
import type { MessageKey } from '../i18n';
import { Card, EmptyState, ErrorBanner, Spinner } from './ui';
import { MarkdownLite } from './MarkdownLite';
import { useDeviceSettings } from '../device-store';
import { volumeFactor } from '../../contracts/domain';

type TFunc = (key: MessageKey) => string;

interface HistoryResponse {
  messages: PracticeMessageDTO[];
  userTurns: number;
}

interface ChatResponse {
  reply: PracticeMessageDTO;
  reminder: boolean;
  model: string;
}

interface UploadResponse {
  attachment: PracticeAttachmentDTO;
}

interface VoiceResponse {
  attachment: PracticeAttachmentDTO;
  transcript: string;
}

function clientKind(mimeType: string): AttachmentKind | null {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('text/') || mime === 'application/json') return 'text';
  return null;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(file);
  });
}

function fileUrl(attachment: PracticeAttachmentDTO): string {
  return `/api/practice/file?relativePath=${encodeURIComponent(attachment.relativePath)}`;
}

function AttachmentBlock({ attachment }: { attachment: PracticeAttachmentDTO }) {
  const device = useDeviceSettings();
  if (attachment.kind === 'image') {
    return <img className="chat-attachment-image" src={fileUrl(attachment)} alt={attachment.name} loading="lazy" />;
  }
  if (attachment.kind === 'audio') {
    return (
      <div className="chat-attachment-audio">
        <audio
          controls
          preload="none"
          src={fileUrl(attachment)}
          ref={element => {
            if (element) element.volume = volumeFactor(device.volume);
          }}
        />
        {attachment.transcript && <p className="chat-attachment-transcript">“{attachment.transcript}”</p>}
      </div>
    );
  }
  return (
    <span className="chat-attachment-chip">
      <FileText size={14} aria-hidden="true" />
      {attachment.name}
    </span>
  );
}

interface PracticeViewProps {
  t: TFunc;
}

export function PracticeView({ t }: PracticeViewProps) {
  const device = useDeviceSettings();
  const [messages, setMessages] = useState<PracticeMessageDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<PracticeAttachmentDTO[]>([]);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let disposed = false;
    api.get<HistoryResponse>('/api/practice/history')
      .then(value => { if (!disposed) setMessages(value.messages); })
      .catch((err: unknown) => { if (!disposed) setError(err instanceof ApiError ? err.message : t('errorGeneric')); })
      .finally(() => { if (!disposed) setLoading(false); });
    return () => {
      disposed = true;
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach(track => track.stop());
    };
  }, [t]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending, recording]);

  const fail = (err: unknown, fallbackKey: MessageKey): void => {
    setError(err instanceof ApiError ? err.message : t(fallbackKey));
  };

  const uploadFiles = async (files: FileList | File[]): Promise<void> => {
    const list = Array.from(files);
    if (list.length === 0) return;
    setError(null);
    setUploading(true);
    try {
      for (const file of list) {
        if (pending.length >= MAX_ATTACHMENTS) { setError(t('attachLimit')); break; }
        if (file.size > MAX_UPLOAD_BYTES) { setError(t('attachTooLarge')); continue; }
        if (!clientKind(file.type)) { setError(t('attachUnsupported')); continue; }
        const dataBase64 = await readAsDataUrl(file);
        const response = await api.post<UploadResponse>('/api/practice/upload', {
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          dataBase64,
        });
        setPending(prev => [...prev, response.attachment]);
      }
    } catch (err) {
      fail(err, 'practiceError');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const stopRecording = (): void => {
    recorderRef.current?.stop();
    setRecording(false);
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const startRecording = async (): Promise<void> => {
    setError(null);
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
        stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        setTranscribing(true);
        try {
          const dataBase64 = await readAsDataUrl(new File([blob], 'voice.webm', { type: blob.type }));
          const response = await api.post<VoiceResponse>('/api/practice/voice', {
            fileName: 'voice.webm',
            mimeType: blob.type || 'audio/webm',
            sizeBytes: blob.size,
            dataBase64,
          });
          setDraft(prev => [prev, response.transcript].filter(Boolean).join(' '));
          setPending(prev => [...prev, response.attachment].slice(-MAX_ATTACHMENTS));
        } catch (err) {
          fail(err, 'micFailed');
        } finally {
          setTranscribing(false);
        }
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecordingSeconds(0);
      setRecording(true);
      timerRef.current = setInterval(() => setRecordingSeconds(value => value + 1), 1000);
    } catch {
      setError(t('micDenied'));
    }
  };

  const send = async (): Promise<void> => {
    const message = draft.trim();
    if ((!message && pending.length === 0) || sending) return;
    setSending(true);
    setError(null);
    const attachments = pending;
    try {
      const response = await api.post<ChatResponse>('/api/practice/chat', { message, attachments });
      setMessages(prev => [
        ...prev,
        { id: -Date.now(), role: 'user', content: message, turnIndex: response.reply.turnIndex, reminder: false, createdAt: new Date().toISOString(), attachments },
        response.reply,
      ]);
      setDraft('');
      setPending([]);
    } catch (err) {
      fail(err, 'practiceError');
    } finally {
      setSending(false);
    }
  };

  const reset = async (): Promise<void> => {
    if (!window.confirm(t('practiceResetConfirm'))) return;
    try {
      await api.post<{ ok: boolean }>('/api/practice/reset');
      setMessages([]);
      setPending([]);
      setError(null);
    } catch (err) {
      fail(err, 'practiceError');
    }
  };

  if (loading) return <Spinner label={t('loading')} />;

  return (
    <div className="practice-view">
      <Card className="practice-head">
        <div>
          <h2>{t('practiceTitle')}</h2>
          <p className="field-hint">{t('practiceSubtitle')}</p>
        </div>
        {messages.length > 0 && (
          <button type="button" className="btn btn-ghost" onClick={() => void reset()}>
            <Eraser size={15} aria-hidden="true" />
            {t('practiceReset')}
          </button>
        )}
      </Card>

      {error && <ErrorBanner message={error} onRetry={() => setError(null)} retryLabel={t('retry')} />}

      <Card className="chat-card">
        <div className="chat-scroll" ref={scrollRef}>
          {messages.length === 0
            ? <EmptyState title={t('practiceEmpty')} hint={t('practiceSubtitle')} />
            : messages.map(message => (
              <div key={message.id} className={message.role === 'user' ? 'chat-row chat-user' : 'chat-row chat-assistant'}>
                <div className={`chat-bubble ${message.reminder ? 'has-reminder' : ''}`}>
                  {message.reminder && <p className="chat-reminder">⚠️ {t('practiceReminder')}</p>}
                  {message.attachments.length > 0 && (
                    <div className="chat-attachment-list">
                      {message.attachments.map(attachment => <AttachmentBlock key={attachment.relativePath} attachment={attachment} />)}
                    </div>
                  )}
                  {message.content && <div className="chat-content"><MarkdownLite text={message.content} /></div>}
                </div>
              </div>
            ))}
          {(sending || transcribing) && (
            <div className="chat-row chat-assistant">
              <div className="chat-bubble chat-pending">
                <LoaderCircle className="spin" size={16} aria-hidden="true" />
                {transcribing ? t('micTranscribing') : '…'}
              </div>
            </div>
          )}
        </div>

        {pending.length > 0 && (
          <div className="pending-attachments">
            {pending.map((attachment, index) => (
              <span key={attachment.relativePath} className="pending-chip">
                {attachment.kind === 'image' ? <ImageIcon size={13} aria-hidden="true" /> : <FileText size={13} aria-hidden="true" />}
                {attachment.name}
                <button
                  type="button"
                  className="pending-remove"
                  aria-label={attachment.name}
                  onClick={() => setPending(prev => prev.filter((_, itemIndex) => itemIndex !== index))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        {recording && (
          <div className="recording-bar" role="status">
            <span className="recording-dot" aria-hidden="true" />
            <Mic size={15} aria-hidden="true" />
            <span>{String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:{String(recordingSeconds % 60).padStart(2, '0')}</span>
          </div>
        )}

        <div className="chat-toolbar">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="sr-only"
            accept="image/*,audio/*,text/*,.json,.md,.csv"
            onChange={event => {
              if (event.target.files) void uploadFiles(event.target.files);
            }}
          />
          <button
            type="button"
            className="btn btn-ghost tool-btn"
            disabled={uploading || transcribing || sending}
            title={t('attachFile')}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? <LoaderCircle className="spin" size={17} aria-hidden="true" /> : <Paperclip size={17} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className={recording ? 'btn btn-primary tool-btn recording-active' : 'btn btn-ghost tool-btn'}
            disabled={!device.micEnabled || uploading || transcribing || sending}
            title={device.micEnabled ? (recording ? t('micStop') : t('micStart')) : t('setMicDisabledHint')}
            onClick={() => (recording ? stopRecording() : void startRecording())}
          >
            {recording ? <Square size={16} aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}
          </button>
        </div>

        <div className="chat-input-row">
          <textarea
            className="text-area chat-input"
            rows={2}
            value={draft}
            placeholder={t('practicePlaceholder')}
            onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <button type="button" className="btn btn-primary chat-send" disabled={sending || (!draft.trim() && pending.length === 0)} onClick={() => void send()}>
            <SendHorizontal size={16} aria-hidden="true" />
            {t('practiceSend')}
          </button>
        </div>
      </Card>
    </div>
  );
}
