import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { apiUrl, isLocalApkWithoutBackend } from '../lib/apiBase';

const CHECK_INTERVAL_MS = 3 * 60 * 1000;
const DISMISSED_BUILD_KEY = 'jervise_dismissed_web_build_v1';
const APPLIED_BUILD_KEY = 'jervise_applied_web_build_v1';
const SW_APPLIED_AT_KEY = 'jervise_sw_applied_at_v1';
const SW_COOLDOWN_MS = 10 * 60 * 1000;

function readLocal(key: string): string {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

function writeLocal(key: string, value: string): void {
  try {
    if (value) {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

function isInSwCooldown(): boolean {
  const ts = Number(readLocal(SW_APPLIED_AT_KEY) || '0');
  return ts > 0 && Date.now() - ts < SW_COOLDOWN_MS;
}

export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [checkedOnce, setCheckedOnce] = useState(false);

  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const swRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const baselineBuildIdRef = useRef<string | null>(null);
  const latestBuildIdRef = useRef<string | null>(null);
  const needsSwRefreshRef = useRef(false);

  const checkServerVersion = useCallback(async () => {
    if (isLocalApkWithoutBackend()) {
      setCheckedOnce(true);
      return;
    }
    try {
      const res = await fetch(apiUrl('/api/app-version'), { cache: 'no-store' });
      if (!res.ok) return;
      const ct = res.headers.get('content-type') || '';
      if (!ct.includes('application/json')) return;
      const data = (await res.json()) as {
        ok?: boolean;
        version?: string;
        buildId?: string;
      };
      if (!data?.ok || !data.buildId) return;

      latestBuildIdRef.current = data.buildId;
      setCheckedOnce(true);

      if (baselineBuildIdRef.current === null) {
        baselineBuildIdRef.current = data.buildId;
        // Record the initial loaded build as already seen so we never nag on reload
        writeLocal(APPLIED_BUILD_KEY, data.buildId);
        return;
      }

      if (data.buildId !== baselineBuildIdRef.current) {
        const appliedId = readLocal(APPLIED_BUILD_KEY);
        const dismissedId = readLocal(DISMISSED_BUILD_KEY);
        if (data.buildId === appliedId || data.buildId === dismissedId) {
          setUpdateAvailable(false);
          return;
        }
        setUpdateVersion(
          data.version && data.version !== '0.0.0' ? data.version : null
        );
        setUpdateAvailable(true);
        setDismissed(false);
      }
    } catch {
      // Offline or unreachable server — silently ignore
    }
  }, []);

  const triggerCheck = useCallback(() => {
    if (swRegistrationRef.current && !isInSwCooldown()) {
      void swRegistrationRef.current.update().catch(() => {});
    }
    void checkServerVersion();
  }, [checkServerVersion]);

  useEffect(() => {
    // 1. Register Service Worker in prompt mode; skip nagging right after an update reload
    try {
      updateSwFnRef.current = registerSW({
        immediate: true,
        onNeedRefresh() {
          if (isInSwCooldown()) return;
          const dismissedId = readLocal(DISMISSED_BUILD_KEY);
          if (latestBuildIdRef.current && dismissedId === latestBuildIdRef.current) {
            return;
          }
          needsSwRefreshRef.current = true;
          setUpdateAvailable(true);
          setDismissed(false);
        },
        onRegisteredSW(_swUrl, registration) {
          swRegistrationRef.current = registration || null;
          if (registration && !isInSwCooldown()) {
            void registration.update().catch(() => {});
          }
        },
      });
    } catch {
      // Service Worker unsupported (e.g. non-secure context)
    }

    // 2. Establish baseline buildId from server shortly after boot
    const bootTimer = window.setTimeout(() => {
      void checkServerVersion();
    }, 1500);

    // 3. Poll periodically when visible
    const interval = window.setInterval(() => {
      if (!document.hidden) {
        triggerCheck();
      }
    }, CHECK_INTERVAL_MS);

    const onFocusOrOnline = () => {
      if (!document.hidden) {
        triggerCheck();
      }
    };

    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    document.addEventListener('visibilitychange', onFocusOrOnline);

    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      document.removeEventListener('visibilitychange', onFocusOrOnline);
    };
  }, [checkServerVersion, triggerCheck]);

  const applyUpdate = useCallback(async () => {
    if (isUpdating) return;
    setIsUpdating(true);

    // Remember this build + cooldown BEFORE reloading so the popup doesn't immediately return
    writeLocal(SW_APPLIED_AT_KEY, String(Date.now()));
    if (latestBuildIdRef.current) {
      writeLocal(APPLIED_BUILD_KEY, latestBuildIdRef.current);
      writeLocal(DISMISSED_BUILD_KEY, latestBuildIdRef.current);
      baselineBuildIdRef.current = latestBuildIdRef.current;
    }
    setUpdateAvailable(false);
    setDismissed(true);

    try {
      // Clear runtime/workbox asset caches while preserving localStorage data
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }

      if (needsSwRefreshRef.current && updateSwFnRef.current) {
        await updateSwFnRef.current(true);
        window.setTimeout(() => window.location.reload(), 600);
        return;
      }

      if (swRegistrationRef.current?.waiting) {
        swRegistrationRef.current.waiting.postMessage({ type: 'SKIP_WAITING' });
        window.setTimeout(() => window.location.reload(), 400);
        return;
      }

      window.location.reload();
    } catch {
      window.location.reload();
    }
  }, [isUpdating]);

  const dismiss = useCallback(() => {
    setDismissed(true);
    if (latestBuildIdRef.current) {
      writeLocal(DISMISSED_BUILD_KEY, latestBuildIdRef.current);
    }
    writeLocal(SW_APPLIED_AT_KEY, String(Date.now()));
  }, []);

  return {
    updateAvailable,
    showPopup: updateAvailable && !dismissed,
    isUpToDate: checkedOnce && !updateAvailable,
    updateVersion,
    isUpdating,
    checkNow: triggerCheck,
    applyUpdate,
    dismiss,
  };
}
