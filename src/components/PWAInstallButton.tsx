import React, { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'sidebar',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <div className="text-xs font-medium text-teal-600 dark:text-teal-400">
          Installed as standalone app
        </div>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setGuideOpen(true);
    }
  };

  const buttonClass =
    variant === 'settings'
      ? 'inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700 transition-colors whitespace-nowrap'
      : 'flex w-full items-center justify-center gap-1.5 rounded-lg border border-teal-600/35 bg-teal-600/10 px-2.5 py-2 text-xs font-medium text-teal-700 dark:text-teal-300 hover:bg-teal-600/15 transition-colors whitespace-nowrap';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={buttonClass}>
        <Download className="h-3.5 w-3.5" />
        <span>
          {isInstallable
            ? 'Install App'
            : isIOS
              ? 'Add to Home'
              : variant === 'settings'
                ? 'Install as App'
                : 'Install App'}
        </span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#17181c] p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600/15 text-teal-700 dark:text-teal-300">
                  <Smartphone className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Install Jervise App
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Runs fullscreen without browser bars
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install guide"
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                <p>
                  1. Tap the{' '}
                  <span className="inline-flex items-center gap-1 font-medium text-zinc-900 dark:text-zinc-100">
                    <Share className="h-3.5 w-3.5" /> Share
                  </span>{' '}
                  button in Safari.
                </p>
                <p>
                  2. Scroll down and select{' '}
                  <strong className="text-zinc-900 dark:text-zinc-100">
                    Add to Home Screen
                  </strong>
                  .
                </p>
                <p>3. Open Jervise right from your home screen like a native app.</p>
              </div>
            ) : (
              <div className="space-y-2 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                <p>
                  <strong className="text-zinc-900 dark:text-zinc-100">Android Chrome:</strong>{' '}
                  Open the browser menu (⋮) and tap <strong>Install app</strong> or{' '}
                  <strong>Add to Home screen</strong>.
                </p>
                <p>
                  <strong className="text-zinc-900 dark:text-zinc-100">Desktop Chrome / Edge:</strong>{' '}
                  Click the install icon on the right side of the address bar.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="w-full rounded-lg bg-zinc-900 dark:bg-white py-2 text-xs font-medium text-white dark:text-zinc-950 hover:opacity-90"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" />
      <span>Offline mode · Saved data available</span>
    </div>
  );
};
