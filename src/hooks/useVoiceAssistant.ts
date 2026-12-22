import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeRms,
  downsampleFloat32,
  float32ToPcm16Base64,
  PcmPlaybackQueue,
  updateMediaSession,
} from '../lib/audioEngine';
import {
  extractVoiceFeature,
  getVoiceLockThresholdValue,
  scoreVoiceMatch,
} from '../lib/voicePrint';
import {
  apiUrl,
  isLocalApkWithoutBackend,
  liveWsUrl,
  MISSING_BACKEND_MESSAGE,
} from '../lib/apiBase';
import type {
  AssistantPreferences,
  ExecutedAction,
  ToolCallPayload,
  VisionImagePayload,
  VoiceProfile,
  VoiceState,
} from '../types';

// Minimal typing for browser Web Speech Recognition
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

interface UseVoiceAssistantOptions {
  preferences: AssistantPreferences;
  volume: number; // 0 - 100
  batterySaver: boolean;
  voiceProfile: VoiceProfile | null;
  deviceContextRef: React.MutableRefObject<Record<string, unknown>>;
  onExecuteTools: (calls: ToolCallPayload[]) => ExecutedAction[];
  onTurnMessages: (userText: string, assistantText: string, actions: ExecutedAction[]) => void;
  onSendTextChat: (
    text: string,
    isVoice: boolean,
    image?: VisionImagePayload | null
  ) => Promise<{
    reply: string;
    actions: ExecutedAction[];
  }>;
}

export function useVoiceAssistant({
  preferences,
  volume,
  batterySaver,
  voiceProfile,
  deviceContextRef,
  onExecuteTools,
  onTurnMessages,
  onSendTextChat,
}: UseVoiceAssistantOptions) {
  const [isVoiceModeOpen, setIsVoiceModeOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [activeEngine, setActiveEngine] = useState<'live' | 'tts'>(preferences.voiceEngine);
  const [isMuted, setIsMuted] = useState(false);
  const [userCaption, setUserCaption] = useState('');
  const [assistantCaption, setAssistantCaption] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [lastActionBanner, setLastActionBanner] = useState<string>('');
  const [isDictating, setIsDictating] = useState(false);
  const [voiceLockStatus, setVoiceLockStatus] = useState<'off' | 'ready' | 'verified' | 'blocked'>('off');
  const [visionMode, setVisionMode] = useState<'off' | 'camera' | 'screen'>('off');
  const [visionFacing, setVisionFacing] = useState<'environment' | 'user'>('environment');
  const [visionStream, setVisionStream] = useState<MediaStream | null>(null);

  const voiceStateRef = useRef<VoiceState>('idle');
  const isMutedRef = useRef(false);
  const isVoiceModeRef = useRef(false);
  const prefsRef = useRef(preferences);
  const volumeRef = useRef(volume);
  const batterySaverRef = useRef(batterySaver);
  const voiceProfileRef = useRef<VoiceProfile | null>(voiceProfile);
  const ownerVerifiedUntilRef = useRef(0);
  const ttsLastScoreRef = useRef<number[]>([]);
  const visionModeRef = useRef<'off' | 'camera' | 'screen'>('off');
  const visionStreamRef = useRef<MediaStream | null>(null);
  const visionVideoElRef = useRef<HTMLVideoElement | null>(null);
  const visionIntervalRef = useRef<number | null>(null);
  const visionCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live WS refs
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const pcmQueueRef = useRef<PcmPlaybackQueue | null>(null);
  const liveUserBufRef = useRef('');
  const liveAssistantBufRef = useRef('');
  const livePendingActionsRef = useRef<ExecutedAction[]>([]);

  // TTS + Barge-in refs
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const bargeInStreamRef = useRef<MediaStream | null>(null);
  const bargeInCtxRef = useRef<AudioContext | null>(null);
  const bargeInIntervalRef = useRef<number | null>(null);
  const bargeInHitsRef = useRef(0);
  const chatAbortRef = useRef<AbortController | null>(null);
  const dictationRecRef = useRef<SpeechRecognitionLike | null>(null);
  const bannerTimeoutRef = useRef<number | null>(null);
  const fatalTtsRecErrorRef = useRef(false);

  useEffect(() => {
    voiceStateRef.current = voiceState;
  }, [voiceState]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isVoiceModeRef.current = isVoiceModeOpen;
  }, [isVoiceModeOpen]);

  useEffect(() => {
    prefsRef.current = preferences;
  }, [preferences]);

  useEffect(() => {
    volumeRef.current = volume;
    pcmQueueRef.current?.setVolume(volume / 100);
    if (ttsAudioRef.current) {
      ttsAudioRef.current.volume = Math.max(0, Math.min(1, volume / 100));
    }
  }, [volume]);

  useEffect(() => {
    batterySaverRef.current = batterySaver;
  }, [batterySaver]);

  useEffect(() => {
    voiceProfileRef.current = voiceProfile;
    if (!preferences.voiceLockEnabled || !voiceProfile) {
      setVoiceLockStatus('off');
    } else {
      setVoiceLockStatus('ready');
    }
  }, [preferences.voiceLockEnabled, voiceProfile]);

  useEffect(() => {
    visionModeRef.current = visionMode;
  }, [visionMode]);

  // Capture a compact JPEG frame (max 768px) from active camera or screen share
  const captureVisionSnapshot = useCallback((): VisionImagePayload | null => {
    const video = visionVideoElRef.current;
    if (!video || !visionStreamRef.current || video.readyState < 2 || !video.videoWidth) {
      return null;
    }
    const maxW = visionModeRef.current === 'screen' ? 960 : 640;
    const scale = Math.min(1, maxW / video.videoWidth);
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    if (!visionCanvasRef.current) {
      visionCanvasRef.current = document.createElement('canvas');
    }
    const canvas = visionCanvasRef.current;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    const comma = dataUrl.indexOf(',');
    const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : '';
    if (!base64) return null;
    return { data: base64, mimeType: 'image/jpeg' };
  }, []);

  const stopVision = useCallback(() => {
    if (visionIntervalRef.current !== null) {
      window.clearInterval(visionIntervalRef.current);
      visionIntervalRef.current = null;
    }
    if (visionStreamRef.current) {
      visionStreamRef.current.getTracks().forEach((t) => t.stop());
      visionStreamRef.current = null;
    }
    if (visionVideoElRef.current) {
      visionVideoElRef.current.srcObject = null;
    }
    setVisionStream(null);
    setVisionMode('off');
    visionModeRef.current = 'off';
  }, []);

  const ensureVisionVideoEl = useCallback((stream: MediaStream) => {
    if (!visionVideoElRef.current) {
      const vid = document.createElement('video');
      vid.muted = true;
      vid.playsInline = true;
      vid.autoplay = true;
      visionVideoElRef.current = vid;
    }
    visionVideoElRef.current.srcObject = stream;
    void visionVideoElRef.current.play().catch(() => {});
  }, []);

  const startVisionFramePump = useCallback(() => {
    if (visionIntervalRef.current !== null) {
      window.clearInterval(visionIntervalRef.current);
    }
    // At most 1 frame per second per Gemini Live API guidelines
    visionIntervalRef.current = window.setInterval(() => {
      if (visionModeRef.current === 'off') return;
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        const snap = captureVisionSnapshot();
        if (snap) {
          wsRef.current.send(JSON.stringify({ type: 'video', video: snap.data }));
        }
      }
    }, 1050);
  }, [captureVisionSnapshot]);

  const startCameraVision = useCallback(
    async (facing?: 'environment' | 'user') => {
      const nextFacing = facing || visionFacing;
      stopVision();
      setErrorMessage('');
      if (!navigator.mediaDevices?.getUserMedia) {
        setErrorMessage('Camera is not supported in this browser.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: nextFacing, width: { ideal: 960 }, height: { ideal: 720 } },
          audio: false,
        });
        visionStreamRef.current = stream;
        setVisionStream(stream);
        setVisionFacing(nextFacing);
        setVisionMode('camera');
        visionModeRef.current = 'camera';
        ensureVisionVideoEl(stream);
        startVisionFramePump();
        stream.getVideoTracks()[0]?.addEventListener('ended', stopVision);
      } catch {
        setErrorMessage('Camera permission denied. Allow camera access to show items to Jervise.');
      }
    },
    [ensureVisionVideoEl, startVisionFramePump, stopVision, visionFacing]
  );

  const flipCamera = useCallback(async () => {
    if (visionModeRef.current !== 'camera') return;
    const next = visionFacing === 'environment' ? 'user' : 'environment';
    await startCameraVision(next);
  }, [startCameraVision, visionFacing]);

  const startScreenVision = useCallback(async () => {
    stopVision();
    setErrorMessage('');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setErrorMessage('Screen sharing is not supported on this browser/device.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 5, max: 10 } },
        audio: false,
      });
      visionStreamRef.current = stream;
      setVisionStream(stream);
      setVisionMode('screen');
      visionModeRef.current = 'screen';
      ensureVisionVideoEl(stream);
      startVisionFramePump();
      stream.getVideoTracks()[0]?.addEventListener('ended', stopVision);
    } catch {
      setErrorMessage('Screen sharing was cancelled or blocked.');
    }
  }, [ensureVisionVideoEl, startVisionFramePump, stopVision]);

  const showActionBanner = useCallback((text: string) => {
    setLastActionBanner(text);
    if (bannerTimeoutRef.current !== null) window.clearTimeout(bannerTimeoutRef.current);
    bannerTimeoutRef.current = window.setTimeout(() => {
      setLastActionBanner('');
    }, 3500);
  }, []);

  // Stop any active TTS audio playback (for interruption / barge-in / manual stop)
  const stopTtsPlayback = useCallback(() => {
    ttsAbortRef.current?.abort();
    ttsAbortRef.current = null;
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.src = '';
      } catch {
        // ignore
      }
      ttsAudioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingMessageId(null);
    updateMediaSession('Jervise', 'paused');
  }, []);

  // Play natural human voice via Gemini 3.8 TTS (/api/tts)
  const speakText = useCallback(
    async (
      text: string,
      options?: {
        messageId?: string;
        voiceId?: string;
        language?: string;
        onEnd?: () => void;
      }
    ) => {
      stopTtsPlayback();
      const cleaned = text.trim();
      if (!cleaned) {
        options?.onEnd?.();
        return;
      }

      const controller = new AbortController();
      ttsAbortRef.current = controller;
      if (options?.messageId) {
        setSpeakingMessageId(options.messageId);
      }
      setVoiceState((prev) => (isVoiceModeRef.current ? 'speaking' : prev));
      updateMediaSession('Speaking response', 'playing', () => {
        stopTtsPlayback();
        if (isVoiceModeRef.current) setVoiceState('listening');
      });

      try {
        if (isLocalApkWithoutBackend()) {
          throw new Error(MISSING_BACKEND_MESSAGE);
        }
        const res = await fetch(apiUrl('/api/tts'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            text: cleaned,
            voice: options?.voiceId || prefsRef.current.voiceId,
            language: options?.language || prefsRef.current.language,
          }),
        });

        const ct = res.headers.get('content-type') || '';
        if (!res.ok) {
          const data = ct.includes('application/json')
            ? ((await res.json().catch(() => ({}))) as { error?: string })
            : {};
          throw new Error(data.error || 'Voice synthesis failed.');
        }
        if (!ct.includes('application/json')) {
          throw new Error(MISSING_BACKEND_MESSAGE);
        }

        const data = (await res.json()) as { audioBase64: string; mimeType?: string };
        if (controller.signal.aborted) return;

        const mime = data.mimeType || 'audio/wav';
        const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
        audio.volume = Math.max(0, Math.min(1, volumeRef.current / 100));
        ttsAudioRef.current = audio;

        await new Promise<void>((resolve, reject) => {
          audio.onended = () => resolve();
          audio.onerror = () => reject(new Error('Audio playback failed.'));
          audio.onpause = () => resolve();
          void audio.play().catch(reject);
        });

        if (!controller.signal.aborted && ttsAudioRef.current === audio) {
          ttsAudioRef.current = null;
          setSpeakingMessageId(null);
          updateMediaSession('Jervise', 'none');
          options?.onEnd?.();
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        console.warn('TTS error, falling back gracefully:', err);
        setSpeakingMessageId(null);
        // Subtle fallback to browser SpeechSynthesis if server TTS fails temporarily
        if ('speechSynthesis' in window && !controller.signal.aborted) {
          const utter = new SpeechSynthesisUtterance(cleaned);
          utter.lang = /[\u0980-\u09FF]/.test(cleaned)
            ? 'bn-IN'
            : /[\u0900-\u097F]/.test(cleaned)
              ? 'hi-IN'
              : 'en-IN';
          utter.volume = Math.max(0, Math.min(1, volumeRef.current / 100));
          utter.onend = () => {
            setSpeakingMessageId(null);
            options?.onEnd?.();
          };
          utter.onerror = () => {
            setSpeakingMessageId(null);
            options?.onEnd?.();
          };
          window.speechSynthesis.speak(utter);
        } else {
          options?.onEnd?.();
        }
      }
    },
    [stopTtsPlayback]
  );

  // Stop barge-in mic energy monitor
  const stopBargeInMonitor = useCallback(() => {
    if (bargeInIntervalRef.current !== null) {
      window.clearInterval(bargeInIntervalRef.current);
      bargeInIntervalRef.current = null;
    }
    if (bargeInCtxRef.current && bargeInCtxRef.current.state !== 'closed') {
      void bargeInCtxRef.current.close().catch(() => {});
    }
    bargeInCtxRef.current = null;
    if (bargeInStreamRef.current) {
      bargeInStreamRef.current.getTracks().forEach((t) => t.stop());
      bargeInStreamRef.current = null;
    }
    bargeInHitsRef.current = 0;
  }, []);

  // Stop SpeechRecognition loop
  const stopTtsRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
  }, []);

  // Clean up Live WebSocket session
  const teardownLiveSession = useCallback(() => {
    if (micProcessorRef.current) {
      try {
        micProcessorRef.current.disconnect();
      } catch {
        // ignore
      }
      micProcessorRef.current = null;
    }
    if (micAudioCtxRef.current && micAudioCtxRef.current.state !== 'closed') {
      void micAudioCtxRef.current.close().catch(() => {});
    }
    micAudioCtxRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    pcmQueueRef.current?.stopAll();
    liveUserBufRef.current = '';
    liveAssistantBufRef.current = '';
    livePendingActionsRef.current = [];
  }, []);

  // Interrupt Vayu immediately when the user speaks or taps Interrupt
  const interruptSpeaking = useCallback(() => {
    stopTtsPlayback();
    pcmQueueRef.current?.stopAll();
    chatAbortRef.current?.abort();
    setAudioLevel(0);
    if (isVoiceModeRef.current) {
      setVoiceState('listening');
    }
  }, [stopTtsPlayback]);

  // Forward ref for restarting recognition inside TTS callbacks
  const startTtsRecognitionRef = useRef<() => void>(() => {});

  // Smart Voice Mode (Natural TTS + Web Speech + Real-time RMS Barge-In)
  const startBargeInMonitor = useCallback(async () => {
    stopBargeInMonitor();
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      bargeInStreamRef.current = stream;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      bargeInCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const freqBuf = new Uint8Array(analyser.frequencyBinCount);

      const intervalMs = batterySaverRef.current ? 160 : 85;
      bargeInIntervalRef.current = window.setInterval(() => {
        if (!isVoiceModeRef.current || isMutedRef.current) {
          setAudioLevel(0);
          return;
        }
        analyser.getFloatTimeDomainData(buf);
        const rms = computeRms(buf);
        if (voiceStateRef.current === 'listening') {
          setAudioLevel(Math.min(1, rms * 6));
          // Voice Lock acoustic match sampling in TTS Mode
          if (prefsRef.current.voiceLockEnabled && voiceProfileRef.current && rms > 0.024) {
            analyser.getByteFrequencyData(freqBuf);
            const feat = extractVoiceFeature(freqBuf, buf, ctx.sampleRate);
            const score = scoreVoiceMatch(voiceProfileRef.current, feat);
            ttsLastScoreRef.current.push(score);
            if (ttsLastScoreRef.current.length > 24) ttsLastScoreRef.current.shift();
            const minReq = getVoiceLockThresholdValue(prefsRef.current.voiceLockThreshold);
            if (score >= minReq) {
              ownerVerifiedUntilRef.current = Date.now() + 2000;
              setVoiceLockStatus('verified');
            } else if (Date.now() > ownerVerifiedUntilRef.current) {
              setVoiceLockStatus('blocked');
            }
          }
        }

        // True Barge-In: If user speaks while Vayu is speaking, cut speech instantly!
        if (voiceStateRef.current === 'speaking') {
          // Sensitivity 1..10 maps threshold from 0.14 (less sensitive) down to 0.045 (very sensitive)
          const sens = prefsRef.current.bargeInSensitivity;
          const threshold = 0.15 - sens * 0.01;
          if (rms > threshold) {
            // Respect Voice Lock during barge-in too
            if (prefsRef.current.voiceLockEnabled && voiceProfileRef.current) {
              analyser.getByteFrequencyData(freqBuf);
              const feat = extractVoiceFeature(freqBuf, buf, ctx.sampleRate);
              const score = scoreVoiceMatch(voiceProfileRef.current, feat);
              const minReq = getVoiceLockThresholdValue(prefsRef.current.voiceLockThreshold);
              if (score < minReq) {
                setVoiceLockStatus('blocked');
                return;
              }
              setVoiceLockStatus('verified');
            }
            bargeInHitsRef.current += 1;
            if (bargeInHitsRef.current >= 2) {
              bargeInHitsRef.current = 0;
              stopTtsPlayback();
              setVoiceState('listening');
              setAssistantCaption('');
              setUserCaption('Listening...');
              startTtsRecognitionRef.current();
            }
          } else {
            bargeInHitsRef.current = Math.max(0, bargeInHitsRef.current - 1);
          }
        }
      }, intervalMs);
    } catch {
      // Mic permission handled elsewhere
    }
  }, [stopBargeInMonitor, stopTtsPlayback]);

  const handleTtsUserUtterance = useCallback(
    async (transcript: string) => {
      const text = transcript.trim();
      if (!text || !isVoiceModeRef.current) return;

      // Verify Voice Lock match in TTS mode before acting on speech
      if (
        prefsRef.current.voiceLockEnabled &&
        voiceProfileRef.current &&
        ttsLastScoreRef.current.length > 0
      ) {
        const scores = ttsLastScoreRef.current;
        ttsLastScoreRef.current = [];
        const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
        const maxScore = Math.max(...scores);
        const minReq = getVoiceLockThresholdValue(prefsRef.current.voiceLockThreshold);
        if (avgScore < minReq - 0.04 && maxScore < minReq) {
          setVoiceLockStatus('blocked');
          showActionBanner('Voice Lock · Ignored non-owner voice');
          setUserCaption('');
          return;
        }
        setVoiceLockStatus('verified');
      } else {
        ttsLastScoreRef.current = [];
      }

      stopTtsRecognition();
      setUserCaption(text);
      setAssistantCaption('');
      setVoiceState('thinking');
      setErrorMessage('');

      try {
        const snapshot = visionModeRef.current !== 'off' ? captureVisionSnapshot() : null;
        const result = await onSendTextChat(text, true, snapshot);
        if (!isVoiceModeRef.current) return;
        setAssistantCaption(result.reply);
        if (result.actions.length > 0) {
          showActionBanner(`${result.actions[0].label} · ${result.actions[0].detail}`);
        }
        await speakText(result.reply, {
          onEnd: () => {
            if (isVoiceModeRef.current && !isMutedRef.current) {
              setVoiceState('listening');
              startTtsRecognitionRef.current();
            }
          },
        });
      } catch (err) {
        if (!isVoiceModeRef.current) return;
        setErrorMessage(err instanceof Error ? err.message : 'Something went wrong.');
        setVoiceState('listening');
        startTtsRecognitionRef.current();
      }
    },
    [captureVisionSnapshot, onSendTextChat, showActionBanner, speakText, stopTtsRecognition]
  );

  const startTtsRecognition = useCallback(() => {
    stopTtsRecognition();
    if (!isVoiceModeRef.current || isMutedRef.current) return;
    if (isLocalApkWithoutBackend()) {
      setErrorMessage(MISSING_BACKEND_MESSAGE);
      setVoiceState('idle');
      return;
    }
    fatalTtsRecErrorRef.current = false;

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setErrorMessage('Speech recognition is not supported in this browser. You can type below.');
      return;
    }

    const rec = new SpeechRec();
    // Match user's selected Indian language (bn-IN, en-IN, or hi-IN which also catches Hinglish)
    rec.lang =
      prefsRef.current.language === 'bn-IN'
        ? 'bn-IN'
        : prefsRef.current.language === 'en-IN'
          ? 'en-IN'
          : 'hi-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalBuffer = '';
    let silenceTimer: number | null = null;

    rec.onstart = () => {
      if (voiceStateRef.current !== 'speaking' && voiceStateRef.current !== 'thinking') {
        setVoiceState('listening');
      }
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      if (isMutedRef.current) return;

      // Also barge in if speech recognition catches speech while Vayu is speaking
      if (voiceStateRef.current === 'speaking') {
        stopTtsPlayback();
        setVoiceState('listening');
      }

      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const chunk = res[0]?.transcript || '';
        if (res.isFinal) {
          finalBuffer += `${chunk} `;
        } else {
          interim += chunk;
        }
      }

      const combined = `${finalBuffer}${interim}`.trim();
      if (combined) {
        setUserCaption(combined);
      }

      if (silenceTimer !== null) window.clearTimeout(silenceTimer);
      if (combined) {
        silenceTimer = window.setTimeout(() => {
          const toSend = `${finalBuffer}${interim}`.trim();
          finalBuffer = '';
          if (toSend) {
            void handleTtsUserUtterance(toSend);
          }
        }, 1250);
      }
    };

    rec.onerror = (event: { error: string }) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        fatalTtsRecErrorRef.current = true;
        setErrorMessage('Microphone permission denied. Please allow mic access in your phone settings.');
      } else if (event.error === 'network') {
        fatalTtsRecErrorRef.current = true;
        setErrorMessage(
          isLocalApkWithoutBackend()
            ? MISSING_BACKEND_MESSAGE
            : 'Speech recognition needs a live internet connection inside WebView. Check your connection or type below.'
        );
      } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setErrorMessage(`Voice input issue: ${event.error}`);
      }
    };

    rec.onend = () => {
      // Never restart after network/permission errors or hidden tabs — each start()
      // triggers Android's built-in microphone beep sound.
      if (
        !fatalTtsRecErrorRef.current &&
        !document.hidden &&
        !isLocalApkWithoutBackend() &&
        isVoiceModeRef.current &&
        !isMutedRef.current &&
        voiceStateRef.current === 'listening'
      ) {
        window.setTimeout(() => {
          if (
            !fatalTtsRecErrorRef.current &&
            !document.hidden &&
            isVoiceModeRef.current &&
            !isMutedRef.current &&
            voiceStateRef.current === 'listening'
          ) {
            // Recreate a fresh SpeechRecognition instance (re-calling start() on the old instance breaks on Android)
            startTtsRecognitionRef.current();
          }
        }, 900);
      }
    };

    recognitionRef.current = rec;
    try {
      rec.start();
    } catch {
      // ignore already started
    }
  }, [handleTtsUserUtterance, stopTtsPlayback, stopTtsRecognition]);

  useEffect(() => {
    startTtsRecognitionRef.current = startTtsRecognition;
  }, [startTtsRecognition]);

  // Start Smart TTS Mode
  const startTtsVoiceMode = useCallback(async () => {
    teardownLiveSession();
    setActiveEngine('tts');
    setUserCaption('');
    setAssistantCaption('');
    if (isLocalApkWithoutBackend()) {
      setErrorMessage(MISSING_BACKEND_MESSAGE);
      setVoiceState('idle');
      return;
    }
    setErrorMessage('');
    setVoiceState('listening');
    const isAndroidUa =
      typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '');
    // Avoid dual-mic lock on Android where getUserMedia blocks SpeechRecognition from receiving audio
    if (!isAndroidUa) {
      await startBargeInMonitor();
    }
    startTtsRecognition();
  }, [startBargeInMonitor, startTtsRecognition, teardownLiveSession]);

  // Start Gemini Live Full-Duplex WebSocket Mode (gemini-4-live)
  const startLiveVoiceMode = useCallback(async (overrideVoiceId?: string) => {
    stopTtsRecognition();
    stopBargeInMonitor();
    stopTtsPlayback();
    teardownLiveSession();

    setActiveEngine('live');
    setVoiceState('connecting');
    setErrorMessage('');
    setUserCaption('');
    setAssistantCaption('');

    if (!pcmQueueRef.current) {
      pcmQueueRef.current = new PcmPlaybackQueue({
        volume: volumeRef.current / 100,
        onSpeakingChange: (speaking) => {
          if (!isVoiceModeRef.current) return;
          setVoiceState((prev) => {
            if (speaking) return 'speaking';
            if (prev === 'speaking') return 'listening';
            return prev;
          });
          updateMediaSession('Jervise Live Conversation', speaking ? 'playing' : 'paused');
        },
        onLevel: (lvl) => {
          if (voiceStateRef.current === 'speaking') {
            setAudioLevel(lvl);
          }
        },
      });
    } else {
      pcmQueueRef.current.setVolume(volumeRef.current / 100);
    }
    // Unlock audio output immediately inside the user gesture for Android/iOS
    pcmQueueRef.current.unlock();

    let micStream: MediaStream;
    try {
      micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = micStream;
    } catch {
      setErrorMessage('Microphone permission denied. Please enable microphone access.');
      setVoiceState('idle');
      return;
    }

    if (isLocalApkWithoutBackend()) {
      setErrorMessage(MISSING_BACKEND_MESSAGE);
      setVoiceState('idle');
      return;
    }

    const chosenVoice = overrideVoiceId || prefsRef.current.voiceId;
    const wsUrl = liveWsUrl(chosenVoice, prefsRef.current.language);

    let didOpen = false;
    let fellBack = false;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    const fallbackToTts = () => {
      if (fellBack || !isVoiceModeRef.current) return;
      fellBack = true;
      void startTtsVoiceMode();
    };

    const connectTimeout = window.setTimeout(() => {
      if (!didOpen && isVoiceModeRef.current) {
        fallbackToTts();
      }
    }, 6500);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type?: string;
          data?: string;
          text?: string;
          error?: string;
          calls?: ToolCallPayload[];
        };

        if (msg.type === 'ready') {
          didOpen = true;
          window.clearTimeout(connectTimeout);
          setVoiceState('listening');

          // Push live device hub context
          ws.send(
            JSON.stringify({
              type: 'context',
              deviceContext: deviceContextRef.current,
            })
          );

          // Begin streaming 16kHz PCM mic input + optional Voice Lock analyser
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const micCtx = new AudioCtx();
          micAudioCtxRef.current = micCtx;
          if (micCtx.state === 'suspended') {
            void micCtx.resume().catch(() => {});
          }
          const source = micCtx.createMediaStreamSource(micStream);
          const lockAnalyser = micCtx.createAnalyser();
          lockAnalyser.fftSize = 1024;
          lockAnalyser.smoothingTimeConstant = 0.25;
          const lockFreqBuf = new Uint8Array(lockAnalyser.frequencyBinCount);
          const lockTimeBuf = new Float32Array(lockAnalyser.fftSize);
          const processor = micCtx.createScriptProcessor(4096, 1, 1);
          micProcessorRef.current = processor;

          // Keep processor alive with silent gain node (avoids feedback loop)
          const silentGain = micCtx.createGain();
          silentGain.gain.value = 0;

          processor.onaudioprocess = (e) => {
            if (isMutedRef.current || ws.readyState !== WebSocket.OPEN) return;
            const raw = e.inputBuffer.getChannelData(0);
            const rms = computeRms(raw);
            if (voiceStateRef.current === 'listening') {
              setAudioLevel(Math.min(1, rms * 6.5));
            }

            // Personal Voice Lock gating (only filters speech above noise floor with smooth hangover)
            if (prefsRef.current.voiceLockEnabled && voiceProfileRef.current && rms > 0.022) {
              lockAnalyser.getByteFrequencyData(lockFreqBuf);
              lockAnalyser.getFloatTimeDomainData(lockTimeBuf);
              const feat = extractVoiceFeature(lockFreqBuf, lockTimeBuf, micCtx.sampleRate);
              const score = scoreVoiceMatch(voiceProfileRef.current, feat);
              const minReq = getVoiceLockThresholdValue(prefsRef.current.voiceLockThreshold);
              if (score >= minReq) {
                ownerVerifiedUntilRef.current = Date.now() + 1800;
                setVoiceLockStatus('verified');
              } else if (Date.now() > ownerVerifiedUntilRef.current) {
                setVoiceLockStatus('blocked');
                return;
              }
            }

            const downsampled = downsampleFloat32(raw, micCtx.sampleRate, 16000);
            const base64 = float32ToPcm16Base64(downsampled);
            ws.send(JSON.stringify({ type: 'audio', audio: base64 }));
          };

          source.connect(lockAnalyser);
          source.connect(processor);
          processor.connect(silentGain);
          silentGain.connect(micCtx.destination);

          if (visionModeRef.current !== 'off') {
            startVisionFramePump();
          }
        } else if (msg.type === 'audio' && msg.data) {
          pcmQueueRef.current?.enqueueBase64Pcm(msg.data);
        } else if (msg.type === 'interrupted') {
          // Native server-side barge-in interruption!
          pcmQueueRef.current?.stopAll();
          setVoiceState('listening');
          if (liveAssistantBufRef.current.trim()) {
            onTurnMessages(
              liveUserBufRef.current.trim(),
              `${liveAssistantBufRef.current.trim()}`,
              livePendingActionsRef.current
            );
            liveUserBufRef.current = '';
            liveAssistantBufRef.current = '';
            livePendingActionsRef.current = [];
          }
          setAssistantCaption('');
        } else if (msg.type === 'input_transcript' && msg.text) {
          liveUserBufRef.current += msg.text;
          setUserCaption(liveUserBufRef.current.trim());
        } else if (msg.type === 'output_transcript' && msg.text) {
          liveAssistantBufRef.current += msg.text;
          setAssistantCaption(liveAssistantBufRef.current.trim());
        } else if (msg.type === 'turn_complete') {
          const u = liveUserBufRef.current.trim();
          const a = liveAssistantBufRef.current.trim();
          const acts = [...livePendingActionsRef.current];
          if (u || a || acts.length > 0) {
            onTurnMessages(u, a, acts);
          }
          liveUserBufRef.current = '';
          liveAssistantBufRef.current = '';
          livePendingActionsRef.current = [];
        } else if (msg.type === 'tool_call' && Array.isArray(msg.calls)) {
          const executed = onExecuteTools(msg.calls);
          livePendingActionsRef.current.push(...executed);
          if (executed.length > 0) {
            showActionBanner(`${executed[0].label} · ${executed[0].detail}`);
          }
        } else if (msg.type === 'error') {
          window.clearTimeout(connectTimeout);
          if (!didOpen) {
            fallbackToTts();
          } else {
            setErrorMessage(msg.error || 'Live session interrupted.');
          }
        }
      } catch (e) {
        console.error('Live WS parse error', e);
      }
    };

    ws.onerror = () => {
      window.clearTimeout(connectTimeout);
      if (!didOpen) fallbackToTts();
    };

    ws.onclose = () => {
      window.clearTimeout(connectTimeout);
      if (!didOpen && isVoiceModeRef.current) {
        fallbackToTts();
      }
    };
  }, [
    deviceContextRef,
    onExecuteTools,
    onTurnMessages,
    showActionBanner,
    startTtsRecognition,
    startTtsVoiceMode,
    stopBargeInMonitor,
    stopTtsPlayback,
    stopTtsRecognition,
    teardownLiveSession,
  ]);

  const openVoiceMode = useCallback(
    async (overrideEngine?: 'live' | 'tts') => {
      setIsVoiceModeOpen(true);
      isVoiceModeRef.current = true;
      setIsMuted(false);
      isMutedRef.current = false;
      // Pre-unlock audio output synchronously within the user tap gesture (critical on Android/iOS)
      if (!pcmQueueRef.current) {
        pcmQueueRef.current = new PcmPlaybackQueue({
          volume: volumeRef.current / 100,
          onSpeakingChange: (speaking) => {
            if (!isVoiceModeRef.current) return;
            setVoiceState((prev) => {
              if (speaking) return 'speaking';
              if (prev === 'speaking') return 'listening';
              return prev;
            });
            updateMediaSession('Jervise Live Conversation', speaking ? 'playing' : 'paused');
          },
          onLevel: (lvl) => {
            if (voiceStateRef.current === 'speaking') {
              setAudioLevel(lvl);
            }
          },
        });
      }
      pcmQueueRef.current.unlock();
      const engine = overrideEngine || prefsRef.current.voiceEngine;
      if (engine === 'live') {
        await startLiveVoiceMode();
      } else {
        await startTtsVoiceMode();
      }
    },
    [startLiveVoiceMode, startTtsVoiceMode]
  );

  const closeVoiceMode = useCallback(() => {
    setIsVoiceModeOpen(false);
    isVoiceModeRef.current = false;
    setVoiceState('idle');
    setAudioLevel(0);
    setUserCaption('');
    setAssistantCaption('');
    setErrorMessage('');
    stopTtsPlayback();
    stopTtsRecognition();
    stopBargeInMonitor();
    stopVision();
    teardownLiveSession();
    updateMediaSession('Jervise', 'none');
  }, [stopBargeInMonitor, stopTtsPlayback, stopTtsRecognition, stopVision, teardownLiveSession]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (next) {
        setAudioLevel(0);
        if (activeEngine === 'tts') stopTtsRecognition();
      } else if (activeEngine === 'tts' && voiceStateRef.current === 'listening') {
        startTtsRecognition();
      }
      return next;
    });
  }, [activeEngine, startTtsRecognition, stopTtsRecognition]);

  const switchEngineInVoiceMode = useCallback(
    async (next: 'live' | 'tts') => {
      if (next === 'live') {
        await startLiveVoiceMode();
      } else {
        await startTtsVoiceMode();
      }
    },
    [startLiveVoiceMode, startTtsVoiceMode]
  );

  const switchVoiceInVoiceMode = useCallback(
    async (nextVoiceId: string) => {
      prefsRef.current = { ...prefsRef.current, voiceId: nextVoiceId };
      if (!isVoiceModeRef.current) return;
      if (activeEngine === 'live') {
        await startLiveVoiceMode(nextVoiceId);
      } else {
        stopTtsPlayback();
        setVoiceState('listening');
        startTtsRecognition();
      }
    },
    [activeEngine, startLiveVoiceMode, startTtsRecognition, stopTtsPlayback]
  );

  // Send quick text prompt while inside Voice Mode
  const sendVoiceModeText = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (activeEngine === 'live' && wsRef.current?.readyState === WebSocket.OPEN) {
        liveUserBufRef.current = trimmed;
        setUserCaption(trimmed);
        wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
      } else {
        await handleTtsUserUtterance(trimmed);
      }
    },
    [activeEngine, handleTtsUserUtterance]
  );

  // Single-shot mic dictation for Chat input bar
  const toggleDictation = useCallback(
    (onTranscript: (text: string) => void) => {
      if (isDictating && dictationRecRef.current) {
        dictationRecRef.current.stop();
        setIsDictating(false);
        return;
      }

      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
      if (!SpeechRec) {
        setErrorMessage('Speech dictation is not supported in this browser.');
        return;
      }

      const rec = new SpeechRec();
      rec.lang =
        prefsRef.current.language === 'bn-IN'
          ? 'bn-IN'
          : prefsRef.current.language === 'en-IN'
            ? 'en-IN'
            : 'hi-IN';
      rec.continuous = false;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => setIsDictating(true);
      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let out = '';
        for (let i = 0; i < event.results.length; i++) {
          out += event.results[i][0]?.transcript || '';
        }
        onTranscript(out.trim());
      };
      rec.onerror = () => setIsDictating(false);
      rec.onend = () => setIsDictating(false);

      dictationRecRef.current = rec;
      try {
        rec.start();
      } catch {
        setIsDictating(false);
      }
    },
    [isDictating]
  );

  // Battery-friendly pause when tab is hidden in Battery Saver mode
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && batterySaverRef.current && voiceStateRef.current === 'listening' && activeEngine === 'tts') {
        // Lighten polling load automatically
        stopBargeInMonitor();
      } else if (!document.hidden && isVoiceModeRef.current && activeEngine === 'tts' && !bargeInStreamRef.current) {
        void startBargeInMonitor();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [activeEngine, startBargeInMonitor, stopBargeInMonitor]);

  // Dispose audio & vision resources on unmount
  useEffect(() => {
    return () => {
      stopTtsPlayback();
      stopTtsRecognition();
      stopBargeInMonitor();
      stopVision();
      teardownLiveSession();
      void pcmQueueRef.current?.dispose();
    };
  }, [stopBargeInMonitor, stopTtsPlayback, stopTtsRecognition, stopVision, teardownLiveSession]);

  return {
    isVoiceModeOpen,
    voiceState,
    activeEngine,
    isMuted,
    userCaption,
    assistantCaption,
    errorMessage,
    audioLevel,
    speakingMessageId,
    lastActionBanner,
    isDictating,
    voiceLockStatus,
    visionMode,
    visionFacing,
    visionStream,
    openVoiceMode,
    closeVoiceMode,
    toggleMute,
    interruptSpeaking,
    switchEngineInVoiceMode,
    switchVoiceInVoiceMode,
    sendVoiceModeText,
    speakText,
    stopTtsPlayback,
    toggleDictation,
    startCameraVision,
    startScreenVision,
    stopVision,
    flipCamera,
    captureVisionSnapshot,
  };
}
