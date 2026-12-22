import React from 'react';
import { ArrowUpCircle, Download, ExternalLink, X } from 'lucide-react';
import type { GitHubUpdateInfo } from '../hooks/useGitHubUpdate';

interface GitHubUpdateBannerProps {
  info: GitHubUpdateInfo;
  onDismiss: () => void;
}

function safeHref(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'github.com' ||
        parsed.hostname === 'www.github.com' ||
        parsed.hostname === 'objects.githubusercontent.com')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

export const GitHubUpdateBanner: React.FC<GitHubUpdateBannerProps> = ({
  info,
  onDismiss,
}) => {
  const apkUrl = safeHref(info.apkDownloadUrl);
  const releaseUrl = safeHref(info.releaseUrl);
  const ctaUrl = apkUrl || releaseUrl;
  const sizeLabel = formatBytes(info.apkSizeBytes);
  const label =
    info.source === 'release'
      ? info.tagName || `v${info.latestVersion}`
      : info.latestCommitSha
        ? `commit ${info.latestCommitSha}`
        : 'Update';

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-500/30 bg-gradient-to-r from-teal-500/15 via-emerald-500/10 to-cyan-500/10 dark:from-teal-950/70 dark:via-emerald-950/50 dark:to-cyan-950/50 px-4 sm:px-6 py-2.5 text-xs"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <ArrowUpCircle className="h-4 w-4 shrink-0 text-teal-600 dark:text-teal-300" />
        <div className="min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            New Jervise update · {label}
            {sizeLabel ? ` (${sizeLabel})` : ''}
          </span>
          {info.title && (
            <span className="ml-1.5 text-zinc-600 dark:text-zinc-300 truncate hidden sm:inline">
              — {info.title}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {ctaUrl && (
          <a
            href={ctaUrl}
            {...(apkUrl
              ? { download: info.apkFileName || 'jervise-update.apk' }
              : { target: '_blank', rel: 'noopener noreferrer' })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-1.5 font-semibold text-white hover:bg-teal-500 transition-colors whitespace-nowrap shadow-sm"
          >
            {apkUrl ? (
              <>
                <Download className="h-3.5 w-3.5" />
                Download APK
              </>
            ) : (
              <>
                <ExternalLink className="h-3.5 w-3.5" />
                View Update
              </>
            )}
          </a>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss update banner"
          className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/80 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
