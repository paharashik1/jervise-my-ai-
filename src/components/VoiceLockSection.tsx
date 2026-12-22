import React, { useState } from 'react';
import { Mic, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import type { VoiceLockThreshold, VoiceProfile } from '../types';
import {
  averageVoiceFeatures,
  getVoiceLockThresholdValue,
  recordVoiceSampleFeatures,
  scoreVoiceMatch,
  type VoiceFrameFeature,
} from '../lib/voicePrint';

interface VoiceLockSectionProps {
  enabled: boolean;
  threshold: VoiceLockThreshold;
  profile: VoiceProfile | null;
  onToggleEnabled: (next: boolean) => void;
  onChangeThreshold: (next: VoiceLockThreshold) => void;
  onSaveProfile: (profile: VoiceProfile | null) => void;
}

const PROMPTS = [
  '“Hello Jervise, main tumhara owner hoon”',
  '“Jervise, aaj mera kya schedule hai?”',
  '“Wi-Fi on karo aur mere notes dikhao”',
];

export const VoiceLockSection: React.FC<VoiceLockSectionProps> = ({
  enabled,
  threshold,
  profile,
  onToggleEnabled,
  onChangeThreshold,
  onSaveProfile,
}) => {
  const [enrolling, setEnrolling] = useState(false);
  const [testing, setTesting] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [level, setLevel] = useState(0);
  const [collected, setCollected] = useState<VoiceFrameFeature[]>([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [testScore, setTestScore] = useState<number | null>(null);

  const handleRecordEnrollmentStep = async () => {
    setErrorMsg('');
    setStatusMsg('');
    setTestScore(null);
    setEnrolling(true);
    try {
      const feats = await recordVoiceSampleFeatures(2700, setLevel);
      if (feats.length < 4) {
        setErrorMsg('Awaaz thodi dheemi thi — mic ke paas clear bolo aur phir try karo.');
        return;
      }
      const nextAll = [...collected, ...feats];
      const nextStep = stepIdx + 1;
      if (nextStep >= PROMPTS.length) {
        const avg = averageVoiceFeatures(nextAll);
        if (!avg) {
          setErrorMsg('Voice profile save nahi ho paya — ek baar phir record karo.');
          return;
        }
        const saved: VoiceProfile = {
          ...avg,
          label: 'Owner Voice',
          createdAt: new Date().toISOString(),
        };
        onSaveProfile(saved);
        onToggleEnabled(true);
        setCollected([]);
        setStepIdx(0);
        setStatusMsg('Your voiceprint is enrolled and Voice Lock is ON.');
      } else {
        setCollected(nextAll);
        setStepIdx(nextStep);
        setStatusMsg(`Sample ${nextStep} saved — now record sample ${nextStep + 1}.`);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Microphone access denied. Allow mic permission to enroll your voice.'
      );
    } finally {
      setEnrolling(false);
      setLevel(0);
    }
  };

  const handleTestVoice = async () => {
    if (!profile) return;
    setErrorMsg('');
    setStatusMsg('');
    setTesting(true);
    setTestScore(null);
    try {
      const feats = await recordVoiceSampleFeatures(2200, setLevel);
      if (feats.length < 3) {
        setErrorMsg('Awaaz detect nahi hui — clear bolo.');
        return;
      }
      const avg = averageVoiceFeatures(feats);
      if (!avg) return;
      const sampleScores = feats.map((f) => scoreVoiceMatch(profile, f));
      const meanScore =
        sampleScores.reduce((acc, v) => acc + v, 0) / Math.max(1, sampleScores.length);
      setTestScore(meanScore);
      const minNeeded = getVoiceLockThresholdValue(threshold);
      setStatusMsg(
        meanScore >= minNeeded
          ? `Verified (${Math.round(meanScore * 100)}% match) — Jervise recognizes you.`
          : `Not matched (${Math.round(meanScore * 100)}% match) — try speaking closer or switch to Relaxed.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not access microphone for test.'
      );
    } finally {
      setTesting(false);
      setLevel(0);
    }
  };

  const handleReset = () => {
    onSaveProfile(null);
    onToggleEnabled(false);
    setCollected([]);
    setStepIdx(0);
    setTestScore(null);
    setStatusMsg('Voiceprint cleared.');
    setErrorMsg('');
  };

  const pct = Math.round(level * 100);
  const minThresholdPct = Math.round(getVoiceLockThresholdValue(threshold) * 100);

  return (
    <section className="space-y-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-[#181a1e] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className={`h-4 w-4 mt-0.5 shrink-0 ${
              enabled && profile
                ? 'text-teal-600 dark:text-teal-400'
                : 'text-zinc-400'
            }`}
          />
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Voice Lock — Only My Voice{' '}
              <span className="text-xs font-normal text-zinc-500">
                · {profile ? 'Enrolled' : 'Not enrolled'}
              </span>
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Enroll 3 short phrases so Jervise focuses on your voice and ignores background voices inside Voice Mode. Your voice signature stays privately on this device (no raw audio uploaded).
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={!profile}
          onClick={() => onToggleEnabled(!enabled)}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
            enabled && profile ? 'bg-teal-600' : 'bg-zinc-300 dark:bg-zinc-700'
          }`}
          aria-pressed={enabled && Boolean(profile)}
          aria-label="Toggle Voice Lock"
        >
          <span
            className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
              enabled && profile ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Live level bar when recording */}
      {(enrolling || testing) && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
            <span>{enrolling ? `Recording sample ${stepIdx + 1} of 3…` : 'Listening to test voice…'}</span>
            <span>{pct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
            <div
              className="h-full bg-teal-600 transition-all duration-75"
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </div>
        </div>
      )}

      {/* Enrollment controls */}
      {!profile ? (
        <div className="space-y-2.5 pt-1">
          <div className="rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-900 px-3.5 py-2.5 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400">
              Step {stepIdx + 1} of {PROMPTS.length} — say clearly:
            </span>{' '}
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              {PROMPTS[stepIdx]}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={enrolling}
              onClick={() => void handleRecordEnrollmentStep()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-60 whitespace-nowrap"
            >
              <Mic className="h-3.5 w-3.5" />
              {enrolling ? 'Recording…' : `Record Sample ${stepIdx + 1}`}
            </button>
            {stepIdx > 0 && (
              <button
                type="button"
                disabled={enrolling}
                onClick={() => {
                  setCollected([]);
                  setStepIdx(0);
                  setStatusMsg('');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Start Over
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
              {profile.samples} voiced frames saved · threshold {minThresholdPct}%
              {testScore !== null && ` · last test ${Math.round(testScore * 100)}%`}
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1">
              {(['relaxed', 'balanced', 'strict'] as VoiceLockThreshold[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeThreshold(mode)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                    threshold === mode
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTestVoice()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-60 whitespace-nowrap"
            >
              <Mic className="h-3.5 w-3.5" />
              {testing ? 'Checking…' : 'Test My Voice'}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset Voiceprint
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <p className="text-xs text-teal-700 dark:text-teal-300">{statusMsg}</p>
      )}
      {errorMsg && (
        <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>
      )}

      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 leading-relaxed">
        Local acoustic matching works best against different speakers or background TV/crowd chatter. Very similar voices in noisy rooms may need Strict mode or re-enrolling in a quiet place.
      </p>
    </section>
  );
};
