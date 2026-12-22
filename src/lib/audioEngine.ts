// Lightweight PCM encoding/decoding + gapless 24kHz playback queue for Gemini Live API
// and WAV playback helpers for Gemini 3.8 TTS

export function float32ToPcm16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

export function downsampleFloat32(
  input: Float32Array,
  inputSampleRate: number,
  outputSampleRate: number
): Float32Array {
  if (inputSampleRate === outputSampleRate) return input;
  const ratio = inputSampleRate / outputSampleRate;
  const outLength = Math.floor(input.length / ratio);
  const result = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : 0;
  }
  return result;
}

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

export class PcmPlaybackQueue {
  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private volume = 0.85;
  private onSpeakingChange?: (speaking: boolean) => void;
  private onLevel?: (level: number) => void;
  private idleTimer: number | null = null;

  constructor(options?: {
    volume?: number;
    onSpeakingChange?: (speaking: boolean) => void;
    onLevel?: (level: number) => void;
  }) {
    if (typeof options?.volume === 'number') this.volume = options.volume;
    this.onSpeakingChange = options?.onSpeakingChange;
    this.onLevel = options?.onLevel;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.ctx = new AudioCtx({ sampleRate: 24000 });
      } catch {
        // Some Android WebViews reject forced sampleRate — default rate auto-resamples 24kHz buffers
        this.ctx = new AudioCtx();
      }
      this.gainNode = this.ctx.createGain();
      this.gainNode.gain.value = this.volume;
      this.gainNode.connect(this.ctx.destination);
      this.nextStartTime = this.ctx.currentTime;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /** Must be called inside a user tap/click gesture on Android/iOS so audio output is unlocked. */
  unlock() {
    try {
      const ctx = this.ensureContext();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      // Play a 1-sample silent buffer to firmly unlock the hardware output channel on mobile
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(this.gainNode || ctx.destination);
      src.start(0);
    } catch {
      // ignore if audio unavailable
    }
  }

  setVolume(vol01: number) {
    this.volume = Math.max(0, Math.min(1, vol01));
    if (this.gainNode) {
      this.gainNode.gain.value = this.volume;
    }
  }

  enqueueBase64Pcm(base64: string) {
    const ctx = this.ensureContext();
    const samples = base64ToFloat32Pcm(base64);
    if (samples.length === 0) return;

    const level = Math.min(1, computeRms(samples) * 4.5);
    this.onLevel?.(level);

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gainNode!);

    const now = ctx.currentTime;
    if (this.nextStartTime < now + 0.02) {
      this.nextStartTime = now + 0.04;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;

    const wasEmpty = this.activeSources.size === 0;
    this.activeSources.add(source);
    if (wasEmpty) {
      this.onSpeakingChange?.(true);
    }

    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.idleTimer = window.setTimeout(() => {
          if (this.activeSources.size === 0) {
            this.onSpeakingChange?.(false);
            this.onLevel?.(0);
          }
        }, 180);
      }
    };
  }

  stopAll() {
    if (this.idleTimer !== null) {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // source may have already ended
      }
    }
    this.activeSources.clear();
    if (this.ctx) {
      this.nextStartTime = this.ctx.currentTime;
    }
    this.onSpeakingChange?.(false);
    this.onLevel?.(0);
  }

  isPlaying(): boolean {
    return this.activeSources.size > 0;
  }

  async dispose() {
    this.stopAll();
    if (this.ctx && this.ctx.state !== 'closed') {
      try {
        await this.ctx.close();
      } catch {
        // ignore
      }
    }
    this.ctx = null;
    this.gainNode = null;
  }
}

export function updateMediaSession(title: string, state: 'playing' | 'paused' | 'none', onStop?: () => void) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: 'Jervise Voice Assistant',
    });
    navigator.mediaSession.playbackState = state;
    if (onStop) {
      navigator.mediaSession.setActionHandler('pause', onStop);
      navigator.mediaSession.setActionHandler('stop', onStop);
    }
  } catch {
    // Media Session unsupported in sandboxed frames
  }
}
