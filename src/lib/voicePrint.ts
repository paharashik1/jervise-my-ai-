import type { VoiceLockThreshold, VoiceProfile } from '../types';

export const VOICEPRINT_STORAGE_KEY = 'jervise_voiceprint_v1';

const NUM_BANDS = 16;

export interface VoiceFrameFeature {
  bands: number[]; // length 16, L2-normalized log energy across 100-4000 Hz
  pitchHz: number; // estimated fundamental frequency proxy (70..380 Hz)
  centroid: number; // normalized spectral centroid (0..1)
  rms: number;
}

export function getVoiceLockThresholdValue(mode: VoiceLockThreshold): number {
  if (mode === 'strict') return 0.85;
  if (mode === 'relaxed') return 0.67;
  return 0.76; // balanced
}

export function loadVoiceProfile(): VoiceProfile | null {
  try {
    const raw = localStorage.getItem(VOICEPRINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VoiceProfile;
    if (
      parsed &&
      Array.isArray(parsed.bands) &&
      parsed.bands.length === NUM_BANDS &&
      typeof parsed.pitchMean === 'number'
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveVoiceProfile(profile: VoiceProfile | null): void {
  try {
    if (!profile) {
      localStorage.removeItem(VOICEPRINT_STORAGE_KEY);
      return;
    }
    localStorage.setItem(VOICEPRINT_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage quota errors
  }
}

function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    sumSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(sumSq);
  if (norm < 1e-6) return vec.map(() => 0);
  return vec.map((v) => v / norm);
}

/** Lightweight autocorrelation pitch estimate in the human speech range (75-360 Hz). */
function estimatePitchHz(samples: Float32Array, sampleRate: number): number {
  const minLag = Math.max(8, Math.floor(sampleRate / 360));
  const maxLag = Math.min(Math.floor(samples.length / 2) - 1, Math.floor(sampleRate / 75));
  if (maxLag <= minLag) return 0;

  let bestLag = 0;
  let bestCorr = 0;
  let energy = 0;
  for (let i = 0; i < samples.length; i++) {
    energy += samples[i] * samples[i];
  }
  if (energy < 1e-4) return 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const limit = samples.length - lag;
    for (let i = 0; i < limit; i++) {
      corr += samples[i] * samples[i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestLag === 0 || bestCorr / energy < 0.28) return 0;
  return sampleRate / bestLag;
}

/** Extract compact 16-band vocal spectral signature from live AnalyserNode buffers. */
export function extractVoiceFeature(
  freqData: Uint8Array,
  timeData: Float32Array,
  sampleRate: number
): VoiceFrameFeature {
  let rmsSum = 0;
  for (let i = 0; i < timeData.length; i++) {
    rmsSum += timeData[i] * timeData[i];
  }
  const rms = Math.sqrt(rmsSum / Math.max(1, timeData.length));

  const nyquist = sampleRate / 2;
  const binHz = nyquist / Math.max(1, freqData.length);
  const minHz = 100;
  const maxHz = Math.min(4000, nyquist - binHz);

  // Logarithmically spaced frequency bands capture human vocal formants well
  const bands = new Array<number>(NUM_BANDS).fill(0);
  let weightedSum = 0;
  let totalMag = 0;

  for (let b = 0; b < NUM_BANDS; b++) {
    const f0 = minHz * Math.pow(maxHz / minHz, b / NUM_BANDS);
    const f1 = minHz * Math.pow(maxHz / minHz, (b + 1) / NUM_BANDS);
    const i0 = Math.max(0, Math.floor(f0 / binHz));
    const i1 = Math.min(freqData.length - 1, Math.max(i0, Math.ceil(f1 / binHz)));
    let acc = 0;
    let cnt = 0;
    for (let i = i0; i <= i1; i++) {
      const mag = freqData[i] / 255;
      acc += mag;
      cnt += 1;
      weightedSum += mag * (i * binHz);
      totalMag += mag;
    }
    const mean = cnt > 0 ? acc / cnt : 0;
    bands[b] = Math.log1p(mean * 10);
  }

  const centroidHz = totalMag > 1e-5 ? weightedSum / totalMag : 0;
  const centroid = Math.max(0, Math.min(1, centroidHz / 4000));
  const pitchHz = rms > 0.022 ? estimatePitchHz(timeData, sampleRate) : 0;

  return {
    bands: l2Normalize(bands),
    pitchHz,
    centroid,
    rms,
  };
}

export function averageVoiceFeatures(features: VoiceFrameFeature[]): Omit<VoiceProfile, 'label' | 'createdAt'> | null {
  if (features.length === 0) return null;
  const bands = new Array<number>(NUM_BANDS).fill(0);
  let pitchSum = 0;
  let pitchCnt = 0;
  let centroidSum = 0;

  for (const f of features) {
    for (let b = 0; b < NUM_BANDS; b++) {
      bands[b] += f.bands[b];
    }
    if (f.pitchHz >= 75 && f.pitchHz <= 360) {
      pitchSum += f.pitchHz;
      pitchCnt += 1;
    }
    centroidSum += f.centroid;
  }

  const avgBands = l2Normalize(bands.map((v) => v / features.length));
  return {
    bands: avgBands,
    pitchMean: pitchCnt > 0 ? pitchSum / pitchCnt : 0,
    centroidMean: centroidSum / features.length,
    samples: features.length,
  };
}

/** Score similarity between an enrolled voice profile and a live voice feature (0..1). */
export function scoreVoiceMatch(
  profile: VoiceProfile,
  feature: VoiceFrameFeature
): number {
  let dot = 0;
  for (let i = 0; i < NUM_BANDS; i++) {
    dot += (profile.bands[i] || 0) * (feature.bands[i] || 0);
  }
  const spectralSim = Math.max(0, Math.min(1, dot));

  const centroidDiff = Math.abs(profile.centroidMean - feature.centroid);
  const centroidSim = Math.max(0, 1 - centroidDiff * 2.4);

  if (profile.pitchMean > 0 && feature.pitchHz > 0) {
    const semitoneDiff = Math.abs(12 * Math.log2(feature.pitchHz / profile.pitchMean));
    // Human speaking voice typically fluctuates within ~4-5 semitones; different speakers diverge strongly
    const pitchSim = Math.max(0, 1 - semitoneDiff / 14);
    return spectralSim * 0.56 + pitchSim * 0.28 + centroidSim * 0.16;
  }

  return spectralSim * 0.76 + centroidSim * 0.24;
}

/** Capture a short microphone enrollment or test sample and extract voiced-frame features. */
export async function recordVoiceSampleFeatures(
  durationMs = 2600,
  onLevel?: (level: number) => void
): Promise<VoiceFrameFeature[]> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone access is not available in this browser.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    },
  });

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.25;
  source.connect(analyser);

  const freqBuf = new Uint8Array(analyser.frequencyBinCount);
  const timeBuf = new Float32Array(analyser.fftSize);
  const collected: VoiceFrameFeature[] = [];

  try {
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const id = window.setInterval(() => {
        analyser.getByteFrequencyData(freqBuf);
        analyser.getFloatTimeDomainData(timeBuf);
        const feat = extractVoiceFeature(freqBuf, timeBuf, ctx.sampleRate);
        onLevel?.(Math.min(1, feat.rms * 7));
        // Keep only clear voiced frames above ambient room noise
        if (feat.rms > 0.02) {
          collected.push(feat);
        }
        if (performance.now() - start >= durationMs) {
          window.clearInterval(id);
          resolve();
        }
      }, 65);
    });
  } finally {
    onLevel?.(0);
    stream.getTracks().forEach((t) => t.stop());
    if (ctx.state !== 'closed') {
      await ctx.close().catch(() => {});
    }
  }

  return collected;
}
