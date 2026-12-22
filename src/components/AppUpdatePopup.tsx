import React from 'react';
import { RefreshCw, X } from 'lucide-react';

interface AppUpdatePopupProps {
  visible: boolean;
  version?: string | null;
  isUpdating: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}

export const AppUpdatePopup: React.FC<AppUpdatePopupProps> = ({
  visible,
  version,
  isUpdating,
  onUpdate,
  onDismiss,
}) => {
  if (!visible) return null;

  return (
    <div
      role="alert"
      aria-live="polite"
      className="fixed top-3 left-1/2 z-[80] w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2"
    >
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-500/40 bg-zinc-950/95 dark:bg-[#14171c]/95 px-4 py-3 text-white shadow-2xl shadow-black/40 backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-600/20 text-teal-300">
            <RefreshCw className={`h-4 w-4 ${isUpdating ? 'animate-spin' : ''}`} />
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-white">
              New update available{version ? ` · v${version}` : ''}
            </p>
            <p className="truncate text-[11px] text-zinc-300">
              Tap Update to load the latest Jervise changes
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={isUpdating}
            onClick={onUpdate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-500 disabled:opacity-70 transition-colors whitespace-nowrap"
          >
            {isUpdating ? 'Updating...' : 'Update'}
          </button>
          <button
            type="button"
            disabled={isUpdating}
            onClick={onDismiss}
            aria-label="Dismiss update popup"
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
