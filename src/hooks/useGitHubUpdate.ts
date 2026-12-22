import { useCallback, useEffect, useState } from 'react';
import { APP_VERSION } from '../lib/deviceDefaults';

export interface GitHubUpdateInfo {
  ok: boolean;
  repo: string;
  source: 'release' | 'commit' | 'none';
  latestVersion?: string;
  latestCommitSha?: string;
  tagName?: string;
  title?: string;
  notes?: string;
  publishedAt?: string;
  releaseUrl?: string;
  apkDownloadUrl?: string;
  apkFileName?: string;
  apkSizeBytes?: number;
  checkedAt?: string;
}

const DISMISSED_KEY = 'jervise_dismissed_update_v1';
const SEEN_COMMIT_KEY = 'jervise_seen_commit_v1';

/** Compare dotted semver strings (e.g. "1.2.0" vs "1.0.0"). Returns >0 if a > b. */
function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da - db;
  }
  return 0;
}

function readLocal(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function normalizeRepoSlug(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
}

export function safeGitHubHref(raw?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'github.com' ||
        parsed.hostname === 'www.github.com' ||
        parsed.hostname === 'objects.githubusercontent.com')
    ) {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function useGitHubUpdate(repoInput: string, autoCheckEnabled: boolean) {
  const [info, setInfo] = useState<GitHubUpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [dismissedId, setDismissedId] = useState<string>(() => readLocal(DISMISSED_KEY));
  const [seenCommit, setSeenCommit] = useState<string>(() => readLocal(SEEN_COMMIT_KEY));

  const checkForUpdates = useCallback(
    async (options?: { force?: boolean; revealDismissed?: boolean }) => {
      const slug = normalizeRepoSlug(repoInput);
      if (!slug || !slug.includes('/')) {
        if (options?.force) {
          setError('Enter a valid GitHub repo like owner/repo.');
        }
        return;
      }

      setChecking(true);
      setError('');
      try {
        const qs = new URLSearchParams({ repo: slug });
        if (options?.force) qs.set('force', '1');
        const res = await fetch(`/api/github-update?${qs.toString()}`);
        const data = (await res.json()) as GitHubUpdateInfo & { error?: string };
        if (!res.ok || !data.ok) {
          setError(data.error || 'Could not check GitHub updates.');
          return;
        }

        const sanitized: GitHubUpdateInfo = {
          ...data,
          releaseUrl: safeGitHubHref(data.releaseUrl),
          apkDownloadUrl: safeGitHubHref(data.apkDownloadUrl),
        };

        // First time observing a commit-only repo: store as baseline so we only alert on newer commits
        if (sanitized.source === 'commit' && sanitized.latestCommitSha) {
          const existing = readLocal(SEEN_COMMIT_KEY);
          if (!existing) {
            writeLocal(SEEN_COMMIT_KEY, sanitized.latestCommitSha);
            setSeenCommit(sanitized.latestCommitSha);
          }
        }

        if (options?.revealDismissed) {
          writeLocal(DISMISSED_KEY, '');
          setDismissedId('');
        }

        setInfo(sanitized);
      } catch {
        setError('Unable to reach update server right now.');
      } finally {
        setChecking(false);
      }
    },
    [repoInput]
  );

  // Automatic check shortly after boot when enabled
  useEffect(() => {
    if (!autoCheckEnabled) return;
    const timer = window.setTimeout(() => {
      void checkForUpdates();
    }, 1800);
    return () => window.clearTimeout(timer);
  }, [autoCheckEnabled, checkForUpdates]);

  const updateKey = info
    ? info.source === 'release'
      ? `release:${info.tagName || info.latestVersion || ''}`
      : info.source === 'commit'
        ? `commit:${info.latestCommitSha || ''}`
        : ''
    : '';

  const isReleaseNewer =
    Boolean(info && info.source === 'release' && info.latestVersion) &&
    compareVersions(info?.latestVersion || '0.0.0', APP_VERSION) > 0;

  const isCommitNewer =
    Boolean(info && info.source === 'commit' && info.latestCommitSha && seenCommit) &&
    info?.latestCommitSha !== seenCommit;

  const hasUpdate = isReleaseNewer || isCommitNewer;
  const showBanner = hasUpdate && Boolean(updateKey) && dismissedId !== updateKey;

  const dismissBanner = useCallback(() => {
    if (!updateKey) return;
    writeLocal(DISMISSED_KEY, updateKey);
    setDismissedId(updateKey);
    if (info?.source === 'commit' && info.latestCommitSha) {
      writeLocal(SEEN_COMMIT_KEY, info.latestCommitSha);
      setSeenCommit(info.latestCommitSha);
    }
  }, [info, updateKey]);

  return {
    currentVersion: APP_VERSION,
    info,
    checking,
    error,
    hasUpdate,
    showBanner,
    isReleaseNewer,
    isCommitNewer,
    checkForUpdates,
    dismissBanner,
  };
}
