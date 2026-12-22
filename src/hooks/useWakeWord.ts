import { useCallback, useEffect, useRef, useState } from 'react';
import type { LanguageMode } from '../types';
import { isLocalApkWithoutBackend } from '../lib/apiBase';

export type WakeWordStatus =
  | 'off'
  | 'ready'
  | 'listening'
  | 'paused'
  | 'android_only'
  | 'unsupported'
  | 'blocked';

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent || '');
}

interface SpeechRecResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface SpeechRecEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecResultLike>;
}
interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const JARVIS_VARIANTS = [
  'hello jervise',
  'hey jervise',
  'hello jarvis',
  'hey jarvis',
  'hello jervis',
  'hey jervis',
  'hello jarcise',
  'hello jarvise',
  'jervise',
  'jarvis',
  'jervis',
  'jarcise',
  'jarvise',
  'jarvish',
  'jervish',
  'जार्विस',
  'हेलो जार्विस',
  'हे जार्विस',
  'জারভিস',
  'হ্যালো জারভিস',
  'হে জারভিস',
];

function normalizePhrase(input: string): string {
  return input
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildWakeVariants(rawWakeWords: string): string[] {
  const custom = rawWakeWords
    .split(',')
    .map((s) => normalizePhrase(s))
    .filter((s) => s.length >= 2);

  const out = new Set<string>(custom);

  // Add phonetic STT variants when the user configures a Jervise/Jarvis-like trigger word
  const usesJarvisFamily = custom.some((p) =>
    /j[ae]r[cv]?is|jarvish|jervish|जार्विस|জারভিস/.test(p)
  );
  if (usesJarvisFamily || custom.length === 0) {
    JARVIS_VARIANTS.forEach((v) => out.add(v));
  }

  // Sort longest first so "hello jervise wifi on" strips the full greeting cleanly
  return Array.from(out).sort((a, b) => b.length - a.length);
}

export function matchWakePhrase(
  transcript: string,
  variants: string[]
): { matched: boolean; phrase: string; commandAfter: string } {
  const clean = normalizePhrase(transcript);
  if (!clean) return { matched: false, phrase: '', commandAfter: '' };

  for (const variant of variants) {
    const idx = clean.indexOf(variant);
    if (idx !== -1) {
      // Ensure word-boundary match so "service" inside unrelated word doesn't falsely fire
      const beforeChar = idx > 0 ? clean[idx - 1] : ' ';
      const afterIdx = idx + variant.length;
      const afterChar = afterIdx < clean.length ? clean[afterIdx] : ' ';
      if (beforeChar === ' ' && afterChar === ' ') {
        return {
          matched: true,
          phrase: variant,
          commandAfter: clean.slice(afterIdx).trim(),
        };
      }
    }
  }

  return { matched: false, phrase: '', commandAfter: '' };
}

interface UseWakeWordOptions {
  enabled: boolean;
  wakeWords: string;
  language: LanguageMode;
  paused: boolean; // true when active Voice Mode is open
  onTrigger: (info: { phrase: string; commandAfter: string }) => void;
}

export function useWakeWord({
  enabled,
  wakeWords,
  language,
  paused,
  onTrigger,
}: UseWakeWordOptions) {
  const isAndroid = isAndroidDevice();

  const [status, setStatus] = useState<WakeWordStatus>(() => {
    if (!isAndroid) return 'android_only';
    const hasRec =
      typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
          (window as unknown as { webkitSpeechRecognition?: unknown })
            .webkitSpeechRecognition
      );
    if (!hasRec) return 'unsupported';
    return enabled ? 'ready' : 'off';
  });

  const recRef = useRef<SpeechRecLike | null>(null);
  const enabledRef = useRef(enabled);
  const pausedRef = useRef(paused);
  const variantsRef = useRef<string[]>(buildWakeVariants(wakeWords));
  const lastTriggerAtRef = useRef(0);
  const onTriggerRef = useRef(onTrigger);
  const restartTimerRef = useRef<number | null>(null);
  const fatalErrorRef = useRef(false);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    variantsRef.current = buildWakeVariants(wakeWords);
  }, [wakeWords]);

  useEffect(() => {
    onTriggerRef.current = onTrigger;
  }, [onTrigger]);

  const stopListener = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (recRef.current) {
      try {
        recRef.current.onend = null;
        recRef.current.abort();
      } catch {
        // ignore
      }
      recRef.current = null;
    }
  }, []);

  const startListener = useCallback(() => {
    stopListener();
    if (!isAndroid) {
      setStatus('android_only');
      return;
    }
    if (!enabledRef.current) {
      setStatus('off');
      return;
    }
    if (pausedRef.current || isLocalApkWithoutBackend()) {
      setStatus(pausedRef.current ? 'paused' : 'off');
      return;
    }
    fatalErrorRef.current = false;

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecLike })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setStatus('unsupported');
      return;
    }

    const rec = new SpeechRec();
    rec.lang =
      language === 'bn-IN' ? 'bn-IN' : language === 'hi-IN' ? 'hi-IN' : 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 2;

    rec.onstart = () => {
      setStatus('listening');
    };

    rec.onresult = (event: SpeechRecEventLike) => {
      if (!enabledRef.current || pausedRef.current) return;
      const now = Date.now();
      if (now - lastTriggerAtRef.current < 2600) return;

      let latestText = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        latestText += ` ${event.results[i][0]?.transcript || ''}`;
      }

      const match = matchWakePhrase(latestText, variantsRef.current);
      if (match.matched) {
        lastTriggerAtRef.current = now;
        stopListener();
        setStatus('paused');
        onTriggerRef.current({
          phrase: match.phrase,
          commandAfter: match.commandAfter,
        });
      }
    };

    rec.onerror = (event: { error: string }) => {
      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed' ||
        event.error === 'network'
      ) {
        fatalErrorRef.current = true;
        setStatus(event.error === 'network' ? 'off' : 'blocked');
        stopListener();
      } else if (event.error === 'aborted' || event.error === 'no-speech') {
        // expected in continuous standby
      }
    };

    rec.onend = () => {
      recRef.current = null;
      if (!enabledRef.current) {
        setStatus('off');
        return;
      }
      if (pausedRef.current) {
        setStatus('paused');
        return;
      }
      // Do NOT restart in a tight loop on fatal errors, hidden tabs, or offline APKs
      // (each SpeechRecognition.start() plays Android's OS microphone beep sound).
      if (fatalErrorRef.current || document.hidden || isLocalApkWithoutBackend()) {
        return;
      }
      restartTimerRef.current = window.setTimeout(() => {
        if (
          enabledRef.current &&
          !pausedRef.current &&
          !fatalErrorRef.current &&
          !document.hidden
        ) {
          startListener();
        }
      }, 1800);
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setStatus('ready');
    }
  }, [isAndroid, language, stopListener]);

  // Synchronize listener lifecycle with enabled & paused state (Android only)
  useEffect(() => {
    if (!isAndroid) {
      stopListener();
      setStatus('android_only');
      return;
    }
    if (!enabled) {
      stopListener();
      setStatus((prev) => (prev === 'unsupported' ? 'unsupported' : 'off'));
      return;
    }
    if (paused) {
      stopListener();
      setStatus((prev) => (prev === 'unsupported' ? 'unsupported' : 'paused'));
      return;
    }
    startListener();
    return () => {
      stopListener();
    };
  }, [enabled, isAndroid, paused, startListener, stopListener]);

  return {
    status,
    isAndroid,
    armWakeWord: startListener,
    disarmWakeWord: stopListener,
  };
}
