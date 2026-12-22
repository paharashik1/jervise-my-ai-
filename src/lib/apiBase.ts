const BACKEND_URL_KEY = 'jervise_backend_url_v1';

const ENV_BASE =
  typeof import.meta !== 'undefined' &&
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL
    ? String(
        (import.meta as unknown as { env?: Record<string, string | undefined> }).env!
          .VITE_API_BASE_URL
      ).trim()
    : '';

export function normalizeBackendUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export function isPreviewCookieGateUrl(raw: string): boolean {
  return /ais-(pre|dev)-.*\.run\.app/i.test(raw);
}

export function validateBackendUrl(raw: string): { ok: boolean; url: string; error?: string } {
  const cleaned = normalizeBackendUrl(raw);
  if (!cleaned) return { ok: true, url: '' };
  if (isPreviewCookieGateUrl(cleaned)) {
    return {
      ok: false,
      url: '',
      error:
        'AI Studio preview URLs (ais-pre / ais-dev) require a login cookie and cannot be used inside the APK. Use a publicly deployed HTTPS server URL instead.',
    };
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, url: '', error: 'Backend URL must start with https://' };
    }
    return { ok: true, url: parsed.origin };
  } catch {
    return { ok: false, url: '', error: 'Enter a valid URL like https://your-jervise-server.com' };
  }
}

export function getBackendUrl(): string {
  try {
    const saved = localStorage.getItem(BACKEND_URL_KEY);
    if (saved !== null && saved.trim()) {
      const check = validateBackendUrl(saved);
      if (check.ok) return check.url;
    }
  } catch {
    // ignore storage errors
  }
  if (ENV_BASE) {
    const check = validateBackendUrl(ENV_BASE);
    if (check.ok) return check.url;
  }
  return '';
}

export function saveBackendUrl(raw: string): { ok: boolean; url: string; error?: string } {
  const check = validateBackendUrl(raw);
  if (!check.ok) return check;
  try {
    if (check.url) {
      localStorage.setItem(BACKEND_URL_KEY, check.url);
    } else {
      localStorage.removeItem(BACKEND_URL_KEY);
    }
  } catch {
    // ignore storage errors
  }
  return check;
}

export function apiUrl(path: string): string {
  const base = getBackendUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

export function liveWsUrl(voice: string, language: string): string {
  const qs = `voice=${encodeURIComponent(voice)}&language=${encodeURIComponent(language)}`;
  const base = getBackendUrl();
  if (base) {
    const parsed = new URL(base);
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${parsed.host}/live?${qs}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/live?${qs}`;
}

export function isLocalApkWithoutBackend(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  const proto = window.location.protocol;
  const isCapLocal =
    proto === 'capacitor:' ||
    (host === 'localhost' && window.location.port === '');
  return isCapLocal && !getBackendUrl();
}

export const MISSING_BACKEND_MESSAGE =
  'Live backend URL is not connected inside this APK yet. Open Settings → Backend Server URL and paste your public deployed HTTPS URL (e.g. Render, Railway, or Cloud Run) to enable AI Chat & Voice.';
