import { useCallback, useEffect, useState } from 'react';
import { APP_VERSION } from '../lib/deviceDefaults';
import { apiUrl, isLocalApkWithoutBackend } from '../lib/apiBase';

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
const ACK_RELEASE_KEY = 'jervise_ack_release_v1';

function isStandaloneApk(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.location.protocol === 'capacitor:' ||
    (window.location.hostname === 'localhost' && window.location.port === '')
  );
}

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

const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/;

async function fetchGitHubUpdateDirect(
  slug: string
): Promise<{ info: GitHubUpdateInfo | null; error?: string }> {
  if (!GITHUB_REPO_PATTERN.test(slug)) {
    return { info: null, error: 'Enter a valid GitHub repo like owner/repo.' };
  }
  const [owner, repo] = slug.split('/');
  const encodedOwner = encodeURIComponent(owner);
  const encodedRepo = encodeURIComponent(repo);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };

  // 1. Try latest published release (contains APK download asset)
  const relRes = await fetch(
    `https://api.github.com/repos/${encodedOwner}/${encodedRepo}/releases/latest`,
    { headers, cache: 'no-store' }
  );
  if (relRes.status === 403 || relRes.status === 429) {
    return {
      info: null,
      error: 'GitHub rate limit reached. Please wait a minute and try again.',
    };
  }
  if (relRes.ok) {
    const rel = (await relRes.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
      assets?: Array<{
        name?: string;
        size?: number;
        browser_download_url?: string;
      }>;
    };
    const apkAsset = (rel.assets || []).find(
      (a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith('.apk')
    );
    const tagName = rel.tag_name || '';
    const latestVersion = tagName.replace(/^v/i, '') || undefined;
    return {
      info: {
        ok: true,
        repo: slug,
        source: 'release',
        latestVersion,
        tagName: tagName || undefined,
        title: rel.name || tagName || 'Latest Release',
        notes: typeof rel.body === 'string' ? rel.body.slice(0, 600) : undefined,
        publishedAt: rel.published_at,
        releaseUrl: safeGitHubHref(rel.html_url),
        apkDownloadUrl: safeGitHubHref(apkAsset?.browser_download_url),
        apkFileName: apkAsset?.name,
        apkSizeBytes: apkAsset?.size,
        checkedAt: new Date().toISOString(),
      },
    };
  }

  // 2. Fallback to latest commit if no release exists yet
  const comRes = await fetch(
    `https://api.github.com/repos/${encodedOwner}/${encodedRepo}/commits?per_page=1`,
    { headers, cache: 'no-store' }
  );
  if (comRes.status === 403 || comRes.status === 429) {
    return {
      info: null,
      error: 'GitHub rate limit reached. Please wait a minute and try again.',
    };
  }
  if (comRes.status === 404) {
    return {
      info: null,
      error: 'Repository not found or private on GitHub.',
    };
  }
  if (comRes.ok) {
    const list = (await comRes.json()) as Array<{
      sha?: string;
      html_url?: string;
      commit?: {
        message?: string;
        author?: { date?: string };
      };
    }>;
    const latest = list[0];
    if (latest?.sha) {
      return {
        info: {
          ok: true,
          repo: slug,
          source: 'commit',
          latestCommitSha: latest.sha.slice(0, 7),
          title: (latest.commit?.message || '').split('\n')[0].slice(0, 100),
          publishedAt: latest.commit?.author?.date,
          releaseUrl: safeGitHubHref(latest.html_url),
          checkedAt: new Date().toISOString(),
        },
      };
    }
  }

  return { info: null };
}

export function useGitHubUpdate(repoInput: string, autoCheckEnabled: boolean) {
  const [info, setInfo] = useState<GitHubUpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [dismissedId, setDismissedId] = useState<string>(() => readLocal(DISMISSED_KEY));
  const [seenCommit, setSeenCommit] = useState<string>(() => readLocal(SEEN_COMMIT_KEY));
  const [ackRelease, setAckRelease] = useState<string>(() => readLocal(ACK_RELEASE_KEY));

  const checkForUpdates = useCallback(
    async (options?: { force?: boolean; revealDismissed?: boolean }) => {
      const slug = normalizeRepoSlug(repoInput);
      if (!slug || !GITHUB_REPO_PATTERN.test(slug)) {
        if (options?.force) {
          setError('Enter a valid GitHub repo like owner/repo.');
        }
        return;
      }

      setChecking(true);
      setError('');
      try {
        let sanitized: GitHubUpdateInfo | null = null;

        // Try server proxy first when connected to a backend (web/live-backend mode)
        if (!isLocalApkWithoutBackend()) {
          try {
            const qs = new URLSearchParams({ repo: slug });
            if (options?.force) qs.set('force', '1');
            const res = await fetch(apiUrl(`/api/github-update?${qs.toString()}`), {
              cache: 'no-store',
            });
            const ct = res.headers.get('content-type') || '';
            if (res.ok && ct.includes('application/json')) {
              const data = (await res.json()) as GitHubUpdateInfo & { error?: string };
              if (data?.ok) {
                sanitized = {
                  ...data,
                  releaseUrl: safeGitHubHref(data.releaseUrl),
                  apkDownloadUrl: safeGitHubHref(data.apkDownloadUrl),
                };
              }
            }
          } catch {
            // Fall back directly to GitHub public REST API
          }
        }

        if (!sanitized) {
          const direct = await fetchGitHubUpdateDirect(slug);
          sanitized = direct.info;
          if (!sanitized && direct.error) {
            setError(direct.error);
            return;
          }
        }

        if (!sanitized) {
          setError('No public release or update found for this GitHub repo yet.');
          return;
        }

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
        setError('Unable to reach GitHub right now. Check your internet connection.');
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

  // Effective installed version: on web/PWA (no VITE_APP_VERSION), treat the user's acknowledged release as current
  const hasRealApkVersion = isStandaloneApk() && APP_VERSION !== '0.0.0';
  const effectiveVersion =
    !hasRealApkVersion && ackRelease && compareVersions(ackRelease, APP_VERSION) > 0
      ? ackRelease
      : APP_VERSION;

  const isReleaseNewer =
    Boolean(info && info.source === 'release' && info.latestVersion) &&
    compareVersions(info?.latestVersion || '0.0.0', effectiveVersion) > 0;

  const isCommitNewer =
    Boolean(info && info.source === 'commit' && info.latestCommitSha && seenCommit) &&
    info?.latestCommitSha !== seenCommit;

  const hasUpdate = isReleaseNewer || isCommitNewer;
  const showBanner =
    hasUpdate &&
    Boolean(updateKey) &&
    dismissedId !== updateKey &&
    (!isReleaseNewer || info?.latestVersion !== ackRelease);

  const dismissBanner = useCallback(() => {
    if (!updateKey) return;
    writeLocal(DISMISSED_KEY, updateKey);
    setDismissedId(updateKey);
    if (info?.source === 'release' && info.latestVersion) {
      writeLocal(ACK_RELEASE_KEY, info.latestVersion);
      setAckRelease(info.latestVersion);
    }
    if (info?.source === 'commit' && info.latestCommitSha) {
      writeLocal(SEEN_COMMIT_KEY, info.latestCommitSha);
      setSeenCommit(info.latestCommitSha);
    }
  }, [info, updateKey]);

  const markReleaseInstalled = useCallback((version?: string) => {
    const clean = (version || info?.latestVersion || '').replace(/^v/i, '').trim();
    if (!clean) return;
    writeLocal(ACK_RELEASE_KEY, clean);
    setAckRelease(clean);
    const key = `release:v${clean}`;
    writeLocal(DISMISSED_KEY, key);
    setDismissedId(key);
  }, [info]);

  const isUpToDate = Boolean(info && !hasUpdate && !error);

  return {
    currentVersion: effectiveVersion,
    info,
    checking,
    error,
    hasUpdate,
    isUpToDate,
    showBanner,
    isReleaseNewer,
    isCommitNewer,
    checkForUpdates,
    dismissBanner,
    markReleaseInstalled,
  };
}
