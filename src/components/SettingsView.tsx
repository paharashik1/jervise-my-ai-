import React, { useState } from 'react';
import {
  Battery,
  BatteryCharging,
  Bell,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Lock,
  Mic,
  Moon,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Sun,
  Trash2,
  Volume2,
  Zap,
} from 'lucide-react';
import type { WakeWordStatus } from '../hooks/useWakeWord';
import type { GitHubUpdateInfo } from '../hooks/useGitHubUpdate';
import { DEFAULT_GITHUB_REPO } from '../lib/deviceDefaults';
import { getBackendUrl, saveBackendUrl } from '../lib/apiBase';
import { PWAInstallButton } from './PWAInstallButton';
import { VoiceLockSection } from './VoiceLockSection';
import type {
  AssistantPreferences,
  BatteryTelemetry,
  DeviceSettings,
  LanguageMode,
  VoiceEngineMode,
  VoicePersona,
  VoiceProfile,
} from '../types';

interface SettingsViewProps {
  preferences: AssistantPreferences;
  settings: DeviceSettings;
  voices: VoicePersona[];
  battery: BatteryTelemetry;
  wakeLockActive: boolean;
  wakeWordStatus: WakeWordStatus;
  isAndroid: boolean;
  onArmWakeWord: () => void;
  onUpdatePreferences: (patch: Partial<AssistantPreferences>) => void;
  onToggleSetting: (key: keyof DeviceSettings, value?: boolean | number) => void;
  onPreviewVoice: (voiceId: string) => void;
  onStopPreview: () => void;
  previewingVoiceId: string | null;
  onClearHistory: () => void;
  appVersion: string;
  updateInfo: GitHubUpdateInfo | null;
  updateChecking: boolean;
  updateError: string;
  hasUpdate: boolean;
  onCheckUpdates: () => void;
  onMarkReleaseInstalled?: (version?: string) => void;
  appUpdateAvailable?: boolean;
  appUpdateUpdating?: boolean;
  onApplyAppUpdate?: () => void;
  voiceProfile: VoiceProfile | null;
  onSaveVoiceProfile: (profile: VoiceProfile | null) => void;
}

const WAKE_STATUS_TEXT: Record<WakeWordStatus, string> = {
  off: 'Off',
  ready: 'Tap Enable Mic to start standby listening',
  listening: 'Standby listening active',
  paused: 'Paused during active Voice Mode',
  android_only: 'Available on Android devices only',
  unsupported: 'Not supported in this browser',
  blocked: 'Microphone permission blocked',
};

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  settings,
  voices,
  battery,
  wakeLockActive,
  wakeWordStatus,
  isAndroid,
  onArmWakeWord,
  onUpdatePreferences,
  onToggleSetting,
  onPreviewVoice,
  onStopPreview,
  previewingVoiceId,
  onClearHistory,
  appVersion,
  updateInfo,
  updateChecking,
  updateError,
  hasUpdate,
  onCheckUpdates,
  onMarkReleaseInstalled,
  appUpdateAvailable = false,
  appUpdateUpdating = false,
  onApplyAppUpdate,
  voiceProfile,
  onSaveVoiceProfile,
}) => {
  const [webhookDraft, setWebhookDraft] = useState(preferences.companionWebhookUrl);
  const [savedWebhook, setSavedWebhook] = useState(false);
  const [wakeDraft, setWakeDraft] = useState(
    preferences.wakeWords || 'hello jervise, jervise'
  );
  const [savedWake, setSavedWake] = useState(false);
  const [repoDraft, setRepoDraft] = useState(
    preferences.githubRepo || DEFAULT_GITHUB_REPO
  );
  const [savedRepo, setSavedRepo] = useState(false);
  const [copiedApkLink, setCopiedApkLink] = useState(false);
  const [backendDraft, setBackendDraft] = useState(() => getBackendUrl());
  const [backendStatus, setBackendStatus] = useState<{
    kind: 'idle' | 'testing' | 'ok' | 'error';
    text: string;
  }>({ kind: 'idle', text: '' });

  const formatApkSize = (bytes?: number) => {
    if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
    const mb = bytes / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
  };

  const formatShortDate = (iso?: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  const handleCopyApkLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedApkLink(true);
      window.setTimeout(() => setCopiedApkLink(false), 2000);
    } catch {
      // Clipboard unavailable in some WebViews
    }
  };

  const handleSaveBackend = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = saveBackendUrl(backendDraft);
    if (!res.ok) {
      setBackendStatus({ kind: 'error', text: res.error || 'Invalid URL' });
      return;
    }
    setBackendDraft(res.url);
    if (!res.url) {
      setBackendStatus({ kind: 'ok', text: 'Cleared. Using same-origin server.' });
      return;
    }
    setBackendStatus({ kind: 'testing', text: 'Testing connection…' });
    try {
      const check = await fetch(`${res.url}/api/health`, { cache: 'no-store' });
      const ct = check.headers.get('content-type') || '';
      if (!check.ok || !ct.includes('application/json')) {
        setBackendStatus({
          kind: 'error',
          text: 'Server reached, but /api/health did not return Jervise JSON.',
        });
        return;
      }
      const data = (await check.json()) as { ok?: boolean; service?: string };
      if (data?.ok) {
        setBackendStatus({
          kind: 'ok',
          text: `Connected to ${data.service || 'Jervise'} server! AI Chat & Voice are now active.`,
        });
      } else {
        setBackendStatus({ kind: 'error', text: 'Server responded without ok status.' });
      }
    } catch {
      setBackendStatus({
        kind: 'error',
        text: 'Could not reach that server URL. Make sure it is deployed publicly over HTTPS.',
      });
    }
  };

  const handleSaveRepo = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = repoDraft
      .trim()
      .replace(/^https?:\/\/github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/\/+$/, '');
    const next = cleaned || DEFAULT_GITHUB_REPO;
    setRepoDraft(next);
    onUpdatePreferences({ githubRepo: next });
    setSavedRepo(true);
    window.setTimeout(() => setSavedRepo(false), 2000);
  };

  const handleSaveWebhook = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdatePreferences({ companionWebhookUrl: webhookDraft.trim() });
    setSavedWebhook(true);
    window.setTimeout(() => setSavedWebhook(false), 2000);
  };

  const handleSaveWakeWords = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = wakeDraft.trim() || 'hello jervise, jervise';
    setWakeDraft(cleaned);
    onUpdatePreferences({ wakeWords: cleaned });
    setSavedWake(true);
    window.setTimeout(() => setSavedWake(false), 2000);
  };

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-[#111214] px-5 sm:px-8 py-6">
      <div className="mx-auto max-w-3xl space-y-8 pb-10">
        <div className="border-b border-zinc-200 dark:border-zinc-800 pb-5">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Settings
          </h1>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Customize Jervise’s trigger word, Indian human voice style, Hindi, Bengali, and English understanding, barge-in interruption, and battery optimization.
          </p>
        </div>

        {/* App Updates (One-tap Web/PWA + Android APK from GitHub Releases) */}
        <section className="space-y-4 rounded-2xl border border-teal-500/35 bg-gradient-to-br from-teal-500/[0.06] via-white to-cyan-500/[0.04] dark:from-teal-950/35 dark:via-[#181a1e] dark:to-cyan-950/20 p-5 sm:p-6 shadow-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  Update Jervise
                </h2>
                <span className="rounded-lg bg-zinc-200/80 dark:bg-zinc-800 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 tabular-nums">
                  v{appVersion}
                </span>
                {hasUpdate || appUpdateAvailable ? (
                  <span className="rounded-lg bg-teal-600/15 border border-teal-500/30 px-2 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                    Update Available
                  </span>
                ) : updateInfo && !updateError ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    Already updated
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Every push to GitHub automatically builds a new Android APK release. Check here to download and install the latest build.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdatePreferences({
                  autoCheckUpdates: !preferences.autoCheckUpdates,
                })
              }
              title="Auto-check for updates on app open"
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                preferences.autoCheckUpdates ? 'bg-teal-600' : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
              aria-pressed={preferences.autoCheckUpdates}
              aria-label="Toggle automatic update checks"
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                  preferences.autoCheckUpdates ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={updateChecking}
              onClick={onCheckUpdates}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-teal-500 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${updateChecking ? 'animate-spin' : ''}`} />
              {updateChecking ? 'Checking…' : 'Check for Updates'}
            </button>

            {appUpdateAvailable && onApplyAppUpdate && (
              <button
                type="button"
                disabled={appUpdateUpdating}
                onClick={onApplyAppUpdate}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-emerald-500 transition-colors whitespace-nowrap disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${appUpdateUpdating ? 'animate-spin' : ''}`} />
                {appUpdateUpdating ? 'Updating App…' : 'Reload Web App'}
              </button>
            )}

            {updateInfo?.apkDownloadUrl && (
              <>
                <a
                  href={updateInfo.apkDownloadUrl}
                  download={updateInfo.apkFileName || 'jervise-update.apk'}
                  onClick={() => onMarkReleaseInstalled?.(updateInfo.latestVersion)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold shadow-sm transition-opacity hover:opacity-90 whitespace-nowrap ${
                    hasUpdate
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950'
                      : 'border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100'
                  }`}
                >
                  <Download className="h-4 w-4" />
                  {hasUpdate ? 'Download Update APK' : 'Re-download APK'}
                  {updateInfo.tagName ? ` (${updateInfo.tagName})` : ''}
                </a>
                {hasUpdate && onMarkReleaseInstalled && (
                  <button
                    type="button"
                    onClick={() => onMarkReleaseInstalled(updateInfo.latestVersion)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Already updated
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyApkLink(updateInfo.apkDownloadUrl!)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
                  title="Copy direct APK link (open in Chrome if Android WebView blocks download)"
                >
                  {copiedApkLink ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Link
                    </>
                  )}
                </button>
              </>
            )}
          </div>

          {updateError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {updateError}
            </div>
          )}

          {!updateError && updateInfo && (
            <div
              className={`rounded-xl border p-3.5 text-xs space-y-2 ${
                !hasUpdate && !appUpdateAvailable
                  ? 'border-emerald-500/35 bg-emerald-500/10 dark:bg-emerald-950/30'
                  : 'border-zinc-200/80 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex items-center gap-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                  {!hasUpdate && !appUpdateAvailable && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span>
                    {updateInfo.source === 'release'
                      ? hasUpdate
                        ? `New release ready: ${updateInfo.tagName || `v${updateInfo.latestVersion}`}`
                        : `You are already on the updated version (${updateInfo.tagName || `v${appVersion}`})`
                      : updateInfo.source === 'commit'
                        ? hasUpdate
                          ? `New push detected (${updateInfo.latestCommitSha}) — APK building on GitHub`
                          : `You are already on the updated version (${updateInfo.latestCommitSha})`
                        : 'You are already on the updated version.'}
                  </span>
                </div>
                {updateInfo.releaseUrl && (
                  <a
                    href={updateInfo.releaseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-300 hover:underline whitespace-nowrap"
                  >
                    <ExternalLink className="h-3 w-3" />
                    View on GitHub
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                {updateInfo.apkSizeBytes ? (
                  <span>APK size: {formatApkSize(updateInfo.apkSizeBytes)}</span>
                ) : updateInfo.source === 'release' ? (
                  <span className="text-amber-600 dark:text-amber-400">APK file not attached yet</span>
                ) : null}
                {updateInfo.publishedAt && (
                  <span>Released: {formatShortDate(updateInfo.publishedAt)}</span>
                )}
                {updateInfo.checkedAt && (
                  <span>
                    Checked:{' '}
                    {new Date(updateInfo.checkedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                )}
              </div>

              {updateInfo.apkDownloadUrl && (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Tip: If downloading inside the Android APK doesn&apos;t start automatically, tap <strong>Copy Link</strong> and paste it into Chrome to install the update.
                </p>
              )}
            </div>
          )}

          <form onSubmit={handleSaveRepo} className="space-y-1.5 border-t border-zinc-200/70 dark:border-zinc-800/70 pt-3">
            <label className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              GitHub Repository (owner/repo)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={repoDraft}
                onChange={(e) => setRepoDraft(e.target.value)}
                placeholder={DEFAULT_GITHUB_REPO}
                className="flex-1 min-w-[200px] rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
              <button
                type="submit"
                className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                {savedRepo ? 'Saved' : 'Save Repo'}
              </button>
            </div>
          </form>
        </section>

        {/* Backend Server URL (connects standalone Android APK to a live Jervise server) */}
        <section
          id="backend-server-settings"
          className="scroll-mt-6 space-y-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-[#181a1e] p-4 sm:p-5"
        >
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Backend Server URL <span className="text-xs font-normal text-zinc-500">· Required for Android APK AI Chat & Voice</span>
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Inside a local Android APK, paste your publicly deployed Jervise HTTPS URL (e.g. Render, Railway, or Cloud Run). Leave blank when using the web app directly.
            </p>
          </div>
          <form onSubmit={(e) => void handleSaveBackend(e)} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              inputMode="url"
              value={backendDraft}
              onChange={(e) => {
                setBackendDraft(e.target.value);
                if (backendStatus.kind !== 'idle') setBackendStatus({ kind: 'idle', text: '' });
              }}
              placeholder="https://your-jervise-server.com"
              className="flex-1 min-w-[200px] rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
            />
            <button
              type="submit"
              disabled={backendStatus.kind === 'testing'}
              className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 whitespace-nowrap disabled:opacity-60"
            >
              {backendStatus.kind === 'testing' ? 'Testing…' : 'Save & Test'}
            </button>
          </form>
          {backendStatus.text && (
            <p
              className={`text-xs ${
                backendStatus.kind === 'ok'
                  ? 'text-teal-700 dark:text-teal-300'
                  : backendStatus.kind === 'error'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-zinc-500'
              }`}
            >
              {backendStatus.text}
            </p>
          )}
        </section>

        {/* Native App Installation (PWA) */}
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-[#181a1e] p-4 sm:p-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Install Jervise as an App
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Installs on Android, iPhone, and Desktop with app icon, home-screen shortcuts, offline shell, and fullscreen standalone window.
            </p>
          </div>
          <PWAInstallButton variant="settings" />
        </section>

        {/* Trigger Word / Wake Word (Android Only) */}
        <section className="space-y-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-[#181a1e] p-4 sm:p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <Mic className={`h-4 w-4 mt-0.5 shrink-0 ${isAndroid ? 'text-teal-600 dark:text-teal-400' : 'text-zinc-400'}`} />
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Trigger Word Activation <span className="text-xs font-normal text-zinc-500">· Android only</span>
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {isAndroid
                    ? `Say your trigger word anytime to wake Jervise hands-free and start listening. Status: ${WAKE_STATUS_TEXT[wakeWordStatus]}.`
                    : 'Hands-free trigger word standby is available only on Android devices. On desktop or iOS, tap Voice Mode or the mic icon to talk.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!isAndroid}
              onClick={() => {
                if (!isAndroid) return;
                const next = !preferences.wakeWordEnabled;
                onUpdatePreferences({ wakeWordEnabled: next });
                if (next) {
                  window.setTimeout(() => onArmWakeWord(), 80);
                }
              }}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
                isAndroid && preferences.wakeWordEnabled ? 'bg-teal-600' : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
              aria-pressed={isAndroid && preferences.wakeWordEnabled}
              aria-label="Toggle trigger word activation"
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                  isAndroid && preferences.wakeWordEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <form
            onSubmit={(e) => {
              if (!isAndroid) {
                e.preventDefault();
                return;
              }
              handleSaveWakeWords(e);
            }}
            className="space-y-2 pt-1"
          >
            <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Trigger word(s) — separate multiple phrases with a comma
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                disabled={!isAndroid}
                value={wakeDraft}
                onChange={(e) => setWakeDraft(e.target.value)}
                placeholder="hello jervise, jervise"
                className="flex-1 min-w-[200px] rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500 disabled:opacity-50 disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                disabled={!isAndroid}
                className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {savedWake ? 'Saved' : 'Save Word'}
              </button>
              <button
                type="button"
                disabled={!isAndroid}
                onClick={() => {
                  const def = 'hello jervise, jervise';
                  setWakeDraft(def);
                  onUpdatePreferences({ wakeWords: def });
                }}
                title="Reset to default trigger word"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Default
              </button>
            </div>
            {isAndroid &&
              (wakeWordStatus === 'ready' || wakeWordStatus === 'blocked') &&
              preferences.wakeWordEnabled && (
                <button
                  type="button"
                  onClick={onArmWakeWord}
                  className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-teal-600/35 bg-teal-600/10 px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-600/15"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Enable Mic Standby
                </button>
              )}
          </form>
        </section>

        {/* Personal Voice Recognition / Speaker Lock */}
        <VoiceLockSection
          enabled={Boolean(preferences.voiceLockEnabled)}
          threshold={preferences.voiceLockThreshold || 'balanced'}
          profile={voiceProfile}
          onToggleEnabled={(next) => onUpdatePreferences({ voiceLockEnabled: next })}
          onChangeThreshold={(next) => onUpdatePreferences({ voiceLockThreshold: next })}
          onSaveProfile={onSaveVoiceProfile}
        />

        {/* Voice Persona Selection */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Voice Style & Personality
            </h2>
            <span className="text-xs text-zinc-500">Gemini 3.8 Expressive TTS & Live</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {voices.map((v) => {
              const selected =
                preferences.voiceId === v.id || preferences.voiceId === v.voiceName;
              const isPreviewing = previewingVoiceId === v.id;
              return (
                <div
                  key={v.id}
                  onClick={() => onUpdatePreferences({ voiceId: v.id })}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onUpdatePreferences({ voiceId: v.id });
                    }
                  }}
                  className={`flex items-start justify-between rounded-xl border p-3.5 cursor-pointer transition-colors ${
                    selected
                      ? 'border-teal-600/50 bg-teal-600/10'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#181a1e] hover:bg-zinc-100 dark:hover:bg-zinc-800/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {v.name}{' '}
                      <span className="text-xs font-normal text-zinc-500">
                        · {v.styleLabel}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                      {v.vibe}
                    </div>
                    <div className="mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
                      {v.gender} · {v.tone}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isPreviewing) onStopPreview();
                      else onPreviewVoice(v.id);
                    }}
                    aria-label={isPreviewing ? 'Stop preview' : `Preview ${v.name}`}
                    className="ml-3 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    {isPreviewing ? (
                      <Square className="h-3 w-3 fill-current" />
                    ) : (
                      <Play className="h-3 w-3 fill-current" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Language & Voice Engine */}
        <section className="space-y-4 border-t border-zinc-200 dark:border-zinc-800 pt-6">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Conversation & Barge-In
          </h2>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Language Preference
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Auto understands Hindi, Hinglish, Bengali, Banglish, and Indian English naturally.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'hi-IN', label: 'Hindi' },
                  { id: 'bn-IN', label: 'Bengali' },
                  { id: 'en-IN', label: 'English' },
                ] as Array<{ id: LanguageMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ language: opt.id })}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    preferences.language === opt.id
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Default Voice Engine
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Live Voice uses full-duplex native speech with instant interruption; TTS uses turn-based natural audio + RMS barge-in.
              </div>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1">
              {(
                [
                  { id: 'live', label: 'Live Voice' },
                  { id: 'tts', label: 'Natural TTS' },
                ] as Array<{ id: VoiceEngineMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePreferences({ voiceEngine: opt.id })}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    preferences.voiceEngine === opt.id
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Auto-speak chat replies
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Read typed assistant replies aloud automatically using your selected voice.
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdatePreferences({ autoSpeakReplies: !preferences.autoSpeakReplies })
              }
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                preferences.autoSpeakReplies ? 'bg-teal-600' : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
              aria-pressed={preferences.autoSpeakReplies}
              aria-label="Toggle auto speak replies"
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                  preferences.autoSpeakReplies ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-2 font-medium text-zinc-900 dark:text-zinc-100">
                <Volume2 className="h-4 w-4 text-zinc-500" />
                Interrupt Sensitivity (TTS Mode)
              </span>
              <span className="font-mono text-xs tabular-nums text-zinc-500">
                {preferences.bargeInSensitivity} / 10
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              value={preferences.bargeInSensitivity}
              onChange={(e) =>
                onUpdatePreferences({ bargeInSensitivity: Number(e.target.value) })
              }
              aria-label="Interrupt sensitivity"
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>
        </section>

        {/* Battery Optimization & Background Continuity */}
        <section className="space-y-4 border-t border-zinc-200 dark:border-zinc-800 pt-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Battery & Background Continuity
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 tabular-nums">
              {battery.charging ? (
                <BatteryCharging className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              ) : (
                <Battery className="h-3.5 w-3.5 text-zinc-400" />
              )}
              {battery.supported
                ? `${battery.level}%${battery.charging ? ' · Charging' : ''}`
                : 'Power API unavailable'}
            </span>
          </div>

          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-4 py-3.5 bg-zinc-50/50 dark:bg-[#181a1e]">
              <div className="flex items-start gap-3">
                <Zap className="h-4 w-4 text-teal-600 dark:text-teal-400 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Eco Battery Saver
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Drops voice visualizer to 18 FPS, reduces transitions, and pauses mic polling when tab is hidden.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleSetting('batterySaver', !settings.batterySaver)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  settings.batterySaver ? 'bg-teal-600' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
                aria-pressed={settings.batterySaver}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                    settings.batterySaver ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-3.5 bg-zinc-50/50 dark:bg-[#181a1e]">
              <div className="flex items-start gap-3">
                <Lock className="h-4 w-4 text-zinc-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Keep Screen Awake {wakeLockActive ? '· Active' : ''}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Uses the Screen Wake Lock API so voice sessions stay open hands-free.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onToggleSetting('wakeLockEnabled', !settings.wakeLockEnabled)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  settings.wakeLockEnabled ? 'bg-teal-600' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
                aria-pressed={settings.wakeLockEnabled}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                    settings.wakeLockEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-3.5 bg-zinc-50/50 dark:bg-[#181a1e]">
              <div className="flex items-start gap-3">
                <Bell className="h-4 w-4 text-zinc-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    Background Timer Alerts
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400">
                    Sends browser notifications when timers finish even if you switch tabs.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onToggleSetting('notificationsEnabled', !settings.notificationsEnabled)
                }
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  settings.notificationsEnabled ? 'bg-teal-600' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
                aria-pressed={settings.notificationsEnabled}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                    settings.notificationsEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        </section>

        {/* Appearance & Companion Bridge */}
        <section className="space-y-4 border-t border-zinc-200 dark:border-zinc-800 pt-6">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Appearance & Device Bridge
          </h2>

          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Color Theme
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Switch between calm charcoal dark and clean daylight light mode.
              </div>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1">
              <button
                type="button"
                onClick={() => onUpdatePreferences({ theme: 'dark' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  preferences.theme === 'dark'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500'
                }`}
              >
                <Moon className="h-3.5 w-3.5" />
                Dark
              </button>
              <button
                type="button"
                onClick={() => onUpdatePreferences({ theme: 'light' })}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium ${
                  preferences.theme === 'light'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500'
                }`}
              >
                <Sun className="h-3.5 w-3.5" />
                Light
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveWebhook} className="space-y-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-[#181a1e] p-4">
            <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              Optional Companion Webhook (Android / Desktop Automation)
            </div>
            <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Because browsers sandbox OS hardware (Wi-Fi, Bluetooth, Hotspot, system app launching), hub toggles update immediately inside Jervise. To trigger real device hardware via Tasker, MacroDroid, Termux, or macOS Shortcuts, paste a local webhook URL below.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <input
                type="url"
                value={webhookDraft}
                onChange={(e) => setWebhookDraft(e.target.value)}
                placeholder="https://192.168.1.10:8080/jervise-hook"
                className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
              <button
                type="submit"
                className="rounded-lg bg-zinc-900 dark:bg-white px-4 py-2 text-xs font-medium text-white dark:text-zinc-950 hover:opacity-90 whitespace-nowrap"
              >
                {savedWebhook ? 'Saved' : 'Save'}
              </button>
            </div>
          </form>

          <div className="flex items-center justify-between pt-2">
            <div>
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Clear Conversation History
              </div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">
                Removes saved chats from this browser.
              </div>
            </div>
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/30 px-3.5 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear All
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
