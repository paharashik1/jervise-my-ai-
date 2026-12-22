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

export const GitHubUpdateBanner: React.FC<GitHubUpdateBannerProps> = ({
  info,
  onDismiss,
}) => {
  const apkUrl = safeHref(info.apkDownloadUrl);
  const releaseUrl = safeHref(info.releaseUrl);
  const ctaUrl = apkUrl || releaseUrl;
  const label =
    info.source === 'release'
      ? info.tagName || `v${info.latestVersion}`
      : info.latestCommitSha
        ? `commit ${info.latestCommitSha}`
        : 'Update';

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-teal-600/25 bg-teal-600/10 dark:bg-teal-950/50 px-4 sm:px-6 py-2.5 text-xs"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <ArrowUpCircle className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-300" />
        <div className="min-w-0">
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            New Jervise update available · {label}
          </span>
          {info.title && (
            <span className="ml-1.5 text-zinc-600 dark:text-zinc-300 truncate">
              — {info.title}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {ctaUrl && (
          <a
            href={ctaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 font-medium text-white hover:bg-teal-700 transition-colors whitespace-nowrap"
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
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800/80 transition-colors"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
