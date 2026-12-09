// ABOUTME: 听力播放按钮：优先播放 Host TTS 音频（音量跟随设备设置）；音频缺失时降级为浏览器语音合成朗读，均不可用才提示。

import { useEffect, useRef, useState } from 'react';
import { Play, Square, VolumeX } from 'lucide-react';
import { useDeviceSettings } from '../device-store';
import { volumeFactor } from '../../contracts/domain';
import type { MessageKey } from '../i18n';

type TFunc = (key: MessageKey) => string;

interface AudioPlayButtonProps {
  /** Host TTS 音频地址；null 表示服务端未生成（如额度不足），走浏览器朗读降级。 */
  src: string | null;
  /** 浏览器语音合成降级用纯韩语文本。 */
  fallbackText: string | null;
  t: TFunc;
}

function browserSpeechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

export function AudioPlayButton({ src, fallbackText, t }: AudioPlayButtonProps) {
  const device = useDeviceSettings();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  const stopAll = (): void => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (browserSpeechAvailable()) window.speechSynthesis.cancel();
    setPlaying(false);
  };

  useEffect(() => () => {
    audioRef.current?.pause();
    audioRef.current = null;
    if (browserSpeechAvailable()) window.speechSynthesis.cancel();
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volumeFactor(device.volume);
  }, [device.volume]);

  const canUseBrowserSpeech = browserSpeechAvailable() && Boolean(fallbackText && fallbackText.trim());

  if (!src && !canUseBrowserSpeech) {
    return (
      <span className="audio-play audio-unavailable" title={t('assessListenUnavailable')}>
        <VolumeX size={15} aria-hidden="true" />
        {t('assessListenUnavailable')}
      </span>
    );
  }

  const playBrowserSpeech = (): void => {
    if (!fallbackText) return;
    const utterance = new SpeechSynthesisUtterance(fallbackText);
    utterance.lang = 'ko-KR';
    utterance.volume = volumeFactor(device.volume);
    const voices = window.speechSynthesis.getVoices();
    const koreanVoice = voices.find(voice => voice.lang.toLowerCase().startsWith('ko'));
    if (koreanVoice) utterance.voice = koreanVoice;
    utterance.onend = () => setPlaying(false);
    utterance.onerror = () => {
      setPlaying(false);
      setFailed(true);
    };
    setFailed(false);
    setPlaying(true);
    window.speechSynthesis.speak(utterance);
  };

  const playHostAudio = (): void => {
    if (!src) return;
    setFailed(false);
    const audio = new Audio(src);
    audio.volume = volumeFactor(device.volume);
    audio.onended = () => {
      setPlaying(false);
      audioRef.current = null;
    };
    audio.onerror = () => {
      setPlaying(false);
      setFailed(true);
      audioRef.current = null;
    };
    audioRef.current = audio;
    setPlaying(true);
    void audio.play().catch(() => {
      setPlaying(false);
      setFailed(true);
      audioRef.current = null;
    });
  };

  const toggle = (): void => {
    if (playing) {
      stopAll();
      return;
    }
    if (src) playHostAudio();
    else playBrowserSpeech();
  };

  return (
    <button
      type="button"
      className={playing ? 'btn btn-primary audio-play' : 'btn btn-ghost audio-play'}
      onClick={toggle}
      aria-pressed={playing}
    >
      {playing ? <Square size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
      {playing ? t('assessStopAudio') : t('assessListen')}
      {failed && <small className="audio-failed">{t('assessListenUnavailable')}</small>}
    </button>
  );
}
