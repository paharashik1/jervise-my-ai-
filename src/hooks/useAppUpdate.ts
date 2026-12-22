import { useCallback, useEffect, useRef, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { apiUrl, isLocalApkWithoutBackend } from '../lib/apiBase';

const CHECK_INTERVAL_MS = 2 * 60 * 1000;

export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const updateSwFnRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const swRegistrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const baselineBuildIdRef = useRef<string | null>(null);
  const needsSwRefreshRef = useRef(false);

  const checkServerVersion = useCallback(async () => {
    if (isLocalApkWithoutBackend()) return;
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

      if (baselineBuildIdRef.current === null) {
        baselineBuildIdRef.current = data.buildId;
        return;
      }

      if (data.buildId !== baselineBuildIdRef.current) {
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
    if (swRegistrationRef.current) {
      void swRegistrationRef.current.update().catch(() => {});
    }
    void checkServerVersion();
  }, [checkServerVersion]);

  useEffect(() => {
    // 1. Register Service Worker in prompt mode so updates show the top popup
    try {
      updateSwFnRef.current = registerSW({
        immediate: true,
        onNeedRefresh() {
          needsSwRefreshRef.current = true;
          setUpdateAvailable(true);
          setDismissed(false);
        },
        onRegisteredSW(_swUrl, registration) {
          swRegistrationRef.current = registration || null;
          if (registration) {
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

    // 3. Poll periodically and whenever user returns to the app or reconnects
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

    try {
      // Clear runtime/workbox asset caches while preserving localStorage data
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }

      if (needsSwRefreshRef.current && updateSwFnRef.current) {
        await updateSwFnRef.current(true);
        // Fallback reload in case controllerchange doesn't reload automatically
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
  }, []);

  return {
    updateAvailable,
    showPopup: updateAvailable && !dismissed,
    updateVersion,
    isUpdating,
    checkNow: triggerCheck,
    applyUpdate,
    dismiss,
  };
}
