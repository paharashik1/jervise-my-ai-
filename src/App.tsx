import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, ChevronDown, Maximize2, Menu, Mic, MicOff, Minimize2, Plus } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { ChatView } from './components/ChatView';
import { DeviceHubView } from './components/DeviceHubView';
import { ContactsView } from './components/ContactsView';
import { PluginsView } from './components/PluginsView';
import { FilesView } from './components/FilesView';
import { SettingsView } from './components/SettingsView';
import { VoiceOverlay } from './components/VoiceOverlay';
import { OfflineIndicator } from './components/PWAInstallButton';
import { GitHubUpdateBanner } from './components/GitHubUpdateBanner';
import { AppUpdatePopup } from './components/AppUpdatePopup';
import { DEFAULT_PLUGINS } from './lib/pluginTemplates';
import { useVoiceAssistant } from './hooks/useVoiceAssistant';
import { useWakeWord } from './hooks/useWakeWord';
import { useGitHubUpdate } from './hooks/useGitHubUpdate';
import { useAppUpdate } from './hooks/useAppUpdate';
import { loadVoiceProfile, saveVoiceProfile } from './lib/voicePrint';
import {
  apiUrl,
  isLocalApkWithoutBackend,
  MISSING_BACKEND_MESSAGE,
} from './lib/apiBase';
import {
  buildCallUri,
  buildMessageUri,
  dedupeContacts,
  detectConfirmationReply,
  matchContact,
  parseCsvContacts,
  parseVcfText,
  pickDeviceContacts,
} from './lib/contacts';
import {
  DEFAULT_APPS,
  DEFAULT_FILES,
  DEFAULT_GITHUB_REPO,
  DEFAULT_NOTES,
  DEFAULT_PREFERENCES,
  DEFAULT_SETTINGS,
  DEFAULT_VOICES,
  formatDuration,
  resolveVoicePersona,
  SETTING_LABELS,
} from './lib/deviceDefaults';
import type {
  AppNote,
  AppTimer,
  AssistantPreferences,
  BatteryTelemetry,
  ChatMessage,
  ContactEntry,
  Conversation,
  DeviceApp,
  DeviceSettings,
  ExecutedAction,
  FileCategory,
  ManagedFile,
  MessageAppType,
  NavSection,
  PendingAction,
  PluginEntry,
  ToolCallPayload,
  VisionImagePayload,
  VoicePersona,
  VoiceProfile,
} from './types';

const STORAGE_KEYS = {
  conversations: 'vayu_conversations_v1',
  settings: 'vayu_settings_v1',
  preferences: 'vayu_preferences_v1',
  notes: 'vayu_notes_v1',
  files: 'vayu_files_v1',
  actionLog: 'vayu_actions_v1',
  contacts: 'jervise_contacts_v1',
  plugins: 'jervise_plugins_v1',
};

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function createEmptyConversation(): Conversation {
  const now = new Date().toISOString();
  return {
    id: makeId('conv'),
    title: 'New chat',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function playGentleChime(volume01: number) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(Math.max(0.02, volume01 * 0.2), ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // audio blocked
  }
}

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>(() => {
    if (typeof window === 'undefined') return 'chat';
    const v = new URLSearchParams(window.location.search).get('view');
    if (
      v === 'chat' ||
      v === 'device' ||
      v === 'contacts' ||
      v === 'plugins' ||
      v === 'files' ||
      v === 'settings'
    ) {
      return v;
    }
    return 'chat';
  });
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const loaded = readStorage<Conversation[]>(STORAGE_KEYS.conversations, []);
    if (loaded.length === 0) return [createEmptyConversation()];
    // Always open on a clean empty home screen; previous chats remain in Sidebar history
    if (loaded[0]?.messages.length > 0) {
      return [createEmptyConversation(), ...loaded];
    }
    return loaded;
  });
  const [activeConvId, setActiveConvId] = useState<string>(() => conversations[0]?.id || '');

  const [settings, setSettings] = useState<DeviceSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...readStorage<Partial<DeviceSettings>>(STORAGE_KEYS.settings, {}),
  }));
  const [preferences, setPreferences] = useState<AssistantPreferences>(() => {
    const saved = readStorage<Partial<AssistantPreferences>>(STORAGE_KEYS.preferences, {});
    const merged: AssistantPreferences = { ...DEFAULT_PREFERENCES, ...saved };
    // One-time migration to stop automatic Android mic trigger beeps from prior default wakeWordEnabled=true
    try {
      const migrated = localStorage.getItem('jervise_wake_default_off_v1');
      if (!migrated) {
        merged.wakeWordEnabled = false;
        localStorage.setItem('jervise_wake_default_off_v1', '1');
      }
    } catch {
      merged.wakeWordEnabled = false;
    }
    return merged;
  });
  const [apps, setApps] = useState<DeviceApp[]>(DEFAULT_APPS);
  const [notes, setNotes] = useState<AppNote[]>(() =>
    readStorage<AppNote[]>(STORAGE_KEYS.notes, DEFAULT_NOTES)
  );
  const [files, setFiles] = useState<ManagedFile[]>(() => {
    const saved = readStorage<ManagedFile[]>(STORAGE_KEYS.files, DEFAULT_FILES);
    return saved.length > 0 ? saved : DEFAULT_FILES;
  });
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [timers, setTimers] = useState<AppTimer[]>([]);
  const [actionLog, setActionLog] = useState<ExecutedAction[]>(() =>
    readStorage<ExecutedAction[]>(STORAGE_KEYS.actionLog, [])
  );
  const [contacts, setContacts] = useState<ContactEntry[]>(() =>
    readStorage<ContactEntry[]>(STORAGE_KEYS.contacts, [])
  );
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const pendingActionRef = useRef<PendingAction | null>(null);
  const [plugins, setPlugins] = useState<PluginEntry[]>(() =>
    readStorage<PluginEntry[]>(STORAGE_KEYS.plugins, DEFAULT_PLUGINS)
  );
  // Session-only auth tokens kept strictly in memory (never written to localStorage)
  const [pluginTokens, setPluginTokens] = useState<Record<string, string>>({});
  const [voices, setVoices] = useState<VoicePersona[]>(DEFAULT_VOICES);
  const [voiceProfile, setVoiceProfile] = useState<VoiceProfile | null>(() =>
    loadVoiceProfile()
  );

  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState('');
  const [activeToolModal, setActiveToolModal] = useState<
    'calculator' | 'notes' | 'timer' | 'camera' | null
  >(null);
  const [toastMessage, setToastMessage] = useState('');
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const [headerVoiceMenuOpen, setHeaderVoiceMenuOpen] = useState(false);
  const [isVoiceMinimized, setIsVoiceMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isVoiceOpenRef = useRef(false);
  const [battery, setBattery] = useState<BatteryTelemetry>({
    level: 100,
    charging: false,
    supported: false,
  });

  const activeVoice = useMemo(
    () => resolveVoicePersona(preferences.voiceId, voices),
    [preferences.voiceId, voices]
  );

  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [preferences.theme]);

  // Sync Eco Battery Saver class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.batterySaver) {
      root.classList.add('battery-saver');
    } else {
      root.classList.remove('battery-saver');
    }
  }, [settings.batterySaver]);

  // Track browser Fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen unavailable in embedded sandbox or iOS Safari
    }
  }, []);

  // Persist state to localStorage safely
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.conversations, JSON.stringify(conversations.slice(0, 30)));
    } catch {
      // storage full
    }
  }, [conversations]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(preferences));
    } catch {
      // ignore
    }
  }, [preferences]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.notes, JSON.stringify(notes));
    } catch {
      // ignore
    }
  }, [notes]);

  useEffect(() => {
    try {
      // Strip heavy binary dataUrls from localStorage to avoid quota errors
      const storable = files.map((f) =>
        f.dataUrl && f.dataUrl.length > 100000 ? { ...f, dataUrl: undefined } : f
      );
      localStorage.setItem(STORAGE_KEYS.files, JSON.stringify(storable));
    } catch {
      // ignore
    }
  }, [files]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.actionLog, JSON.stringify(actionLog.slice(0, 40)));
    } catch {
      // ignore
    }
  }, [actionLog]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.contacts, JSON.stringify(contacts));
    } catch {
      // ignore
    }
  }, [contacts]);

  useEffect(() => {
    pendingActionRef.current = pendingAction;
  }, [pendingAction]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.plugins, JSON.stringify(plugins));
    } catch {
      // ignore
    }
  }, [plugins]);

  // Fetch curated voice metadata from server
  useEffect(() => {
    if (isLocalApkWithoutBackend()) return;
    fetch(apiUrl('/api/voices'))
      .then((r) => {
        const ct = r.headers.get('content-type') || '';
        return r.ok && ct.includes('application/json') ? r.json() : null;
      })
      .then((data: { voices?: VoicePersona[] } | null) => {
        if (data?.voices && data.voices.length > 0) {
          setVoices(data.voices);
        }
      })
      .catch(() => {
        // defaults already loaded
      });
  }, []);

  // Real Battery Status API (when supported by browser)
  useEffect(() => {
    const nav = navigator as unknown as {
      getBattery?: () => Promise<BatteryManagerLike>;
    };
    if (!nav.getBattery) return;

    let batteryObj: BatteryManagerLike | null = null;
    const sync = () => {
      if (!batteryObj) return;
      setBattery({
        level: Math.round(batteryObj.level * 100),
        charging: batteryObj.charging,
        chargingTime: batteryObj.chargingTime,
        dischargingTime: batteryObj.dischargingTime,
        supported: true,
      });
    };

    nav
      .getBattery()
      .then((b) => {
        batteryObj = b;
        sync();
        b.addEventListener('levelchange', sync);
        b.addEventListener('chargingchange', sync);
      })
      .catch(() => {
        // unavailable
      });

    return () => {
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', sync);
        batteryObj.removeEventListener('chargingchange', sync);
      }
    };
  }, []);

  // Real Screen Wake Lock API for background continuity
  useEffect(() => {
    const nav = navigator as unknown as {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (!settings.wakeLockEnabled) {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      setWakeLockActive(false);
      return;
    }

    const requestLock = async () => {
      if (!nav.wakeLock || document.hidden) return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
      } catch {
        setWakeLockActive(false);
      }
    };

    void requestLock();
    const onVis = () => {
      if (!document.hidden && settings.wakeLockEnabled) {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
      setWakeLockActive(false);
    };
  }, [settings.wakeLockEnabled]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(''), 3000);
  }, []);

  // Countdown tick for real active timers
  useEffect(() => {
    const hasRunning = timers.some((t) => t.running && t.remainingSec > 0);
    if (!hasRunning) return;

    const id = window.setInterval(() => {
      setTimers((prev) =>
        prev.map((t) => {
          if (!t.running) return t;
          const next = t.remainingSec - 1;
          if (next <= 0) {
            playGentleChime(settings.volume / 100);
            showToast(`Timer complete: ${t.label}`);
            if (settings.notificationsEnabled && 'Notification' in window && Notification.permission === 'granted') {
              try {
                new Notification('Jervise Timer Complete', { body: t.label });
              } catch {
                // ignore notification failure
              }
            }
            return { ...t, remainingSec: 0, running: false };
          }
          return { ...t, remainingSec: next };
        })
      );
    }, 1000);

    return () => window.clearInterval(id);
  }, [timers, settings.notificationsEnabled, settings.volume, showToast]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || conversations[0],
    [conversations, activeConvId]
  );

  // Live snapshot ref so Gemini always knows exact device state
  const deviceContextRef = useRef<Record<string, unknown>>({});
  useEffect(() => {
    deviceContextRef.current = {
      settings,
      battery: battery.supported
        ? { level: `${battery.level}%`, charging: battery.charging }
        : { note: 'Desktop/browser without Battery Status API' },
      theme: preferences.theme,
      language: preferences.language,
      activeView: activeNav,
      fileNames: files.slice(0, 20).map((f) => `${f.folder}/${f.name}`),
      noteTitles: notes.slice(0, 12).map((n) => n.title),
      contactsCount: contacts.length,
      contacts: contacts.slice(0, 40).map((c) => ({
        name: c.name,
        phone: c.phone,
        relation: c.relation,
      })),
      pendingAction: pendingAction
        ? {
            kind: pendingAction.kind,
            contactName: pendingAction.contactName,
            phone: pendingAction.phone,
            app: pendingAction.app,
            messageType: pendingAction.messageType,
          }
        : null,
      plugins: plugins
        .filter((p) => p.enabled)
        .slice(0, 20)
        .map((p) => ({
          id: p.id,
          name: p.name,
          kind: p.kind,
          description: p.description,
          instructions:
            p.kind === 'knowledge' && p.instructions
              ? p.instructions.slice(0, 800)
              : undefined,
        })),
      activeTimers: timers.map((t) => ({
        label: t.label,
        remaining: formatDuration(t.remainingSec),
        running: t.running,
      })),
    };
  }, [
    activeNav,
    battery,
    contacts,
    files,
    notes,
    pendingAction,
    plugins,
    preferences.language,
    preferences.theme,
    settings,
    timers,
  ]);

  const recordAction = useCallback((action: ExecutedAction) => {
    setActionLog((prev) => [action, ...prev].slice(0, 50));
  }, []);

  const fireCompanionWebhook = useCallback(
    (payload: Record<string, unknown>) => {
      const url = preferences.companionWebhookUrl.trim();
      if (!url) return;
      void fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        mode: 'no-cors',
      }).catch(() => {
        // optional companion webhook unreachable
      });
    },
    [preferences.companionWebhookUrl]
  );

  const handleRunPlugin = useCallback(
    async (
      plugin: PluginEntry,
      inputText = ''
    ): Promise<{ ok: boolean; statusText: string; preview?: string }> => {
      const now = new Date().toISOString();
      if (plugin.kind === 'knowledge') {
        setPlugins((prev) =>
          prev.map((p) =>
            p.id === plugin.id
              ? { ...p, enabled: true, lastSyncedAt: now, lastRunStatus: 'Synced' }
              : p
          )
        );
        showToast(`Synced “${plugin.name}” with Jervise`);
        return {
          ok: true,
          statusText: 'Synced with Jervise context',
          preview: plugin.instructions?.slice(0, 220),
        };
      }

      if (plugin.kind === 'shortcut') {
        const url = plugin.endpointUrl?.trim() || '';
        if (!url || (!url.startsWith('https://') && !url.startsWith('http://'))) {
          return { ok: false, statusText: 'Valid https:// or http:// URL required.' };
        }
        const a = document.createElement('a');
        a.href = url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        recordAction({
          id: makeId('act'),
          tool: 'run_plugin',
          label: `Opened ${plugin.name}`,
          detail: url,
          scope: 'real',
          timestamp: now,
          ok: true,
        });
        return { ok: true, statusText: 'Opened shortcut', preview: url };
      }

      // webhook or api via safe server-side proxy
      const url = plugin.endpointUrl?.trim() || '';
      if (!url) {
        return { ok: false, statusText: 'Endpoint URL is missing.' };
      }

      let payloadObj: Record<string, unknown> | undefined;
      if ((plugin.method || 'POST') === 'POST') {
        const rawTpl = plugin.samplePayload?.trim();
        if (rawTpl) {
          const filled = rawTpl.replace(/\{\{\s*input\s*\}\}/g, inputText);
          try {
            payloadObj = JSON.parse(filled) as Record<string, unknown>;
          } catch {
            payloadObj = { source: 'jervise', message: inputText, raw: filled };
          }
        } else {
          payloadObj = { source: 'jervise', message: inputText };
        }
      }

      try {
        if (isLocalApkWithoutBackend()) {
          return { ok: false, statusText: 'Connect a Backend Server URL in Settings first.' };
        }
        const res = await fetch(apiUrl('/api/plugins/execute'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url,
            method: plugin.method || 'POST',
            payload: payloadObj,
            authToken: pluginTokens[plugin.id] || undefined,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          status?: number;
          statusText?: string;
          preview?: string;
          error?: string;
        };
        const statusText = data.error
          ? data.error
          : `${data.ok ? 'OK' : 'HTTP'} ${data.status ?? res.status} ${data.statusText || ''}`.trim();
        setPlugins((prev) =>
          prev.map((p) =>
            p.id === plugin.id
              ? { ...p, lastSyncedAt: now, lastRunStatus: statusText }
              : p
          )
        );
        recordAction({
          id: makeId('act'),
          tool: 'run_plugin',
          label: plugin.name,
          detail: statusText,
          scope: 'real',
          timestamp: now,
          ok: Boolean(data.ok),
        });
        return {
          ok: Boolean(data.ok),
          statusText,
          preview: data.preview,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Request failed.';
        return { ok: false, statusText: msg };
      }
    },
    [pluginTokens, recordAction, showToast]
  );

  const handleToggleSetting = useCallback(
    (key: keyof DeviceSettings, value?: boolean | number) => {
      if (key === 'notificationsEnabled' && value === true && 'Notification' in window) {
        void Notification.requestPermission();
      }
      setSettings((prev) => {
        const current = prev[key];
        const nextVal =
          typeof value !== 'undefined'
            ? value
            : typeof current === 'boolean'
              ? !current
              : current;
        return { ...prev, [key]: nextVal };
      });

      const isReal =
        key === 'brightness' ||
        key === 'volume' ||
        key === 'batterySaver' ||
        key === 'wakeLockEnabled' ||
        key === 'notificationsEnabled' ||
        key === 'flashlight';

      const displayVal =
        typeof value === 'number'
          ? `${value}%`
          : value
            ? 'On'
            : 'Off';

      const entry: ExecutedAction = {
        id: makeId('act'),
        tool: 'control_setting',
        label: SETTING_LABELS[key] || key,
        detail: `Set to ${displayVal}`,
        scope: isReal ? 'real' : 'hub',
        timestamp: new Date().toISOString(),
        ok: true,
      };
      recordAction(entry);
      fireCompanionWebhook({ type: 'setting', key, value });
    },
    [fireCompanionWebhook, recordAction]
  );

  const handleLaunchApp = useCallback(
    (app: DeviceApp) => {
      setApps((prev) =>
        prev.map((a) =>
          a.id === app.id
            ? { ...a, isOpen: true, lastOpened: new Date().toISOString() }
            : a
        )
      );

      if (app.builtinTool === 'files') {
        setActiveNav('files');
      } else if (app.builtinTool === 'settings') {
        setActiveNav('settings');
      } else if (app.builtinTool) {
        setActiveNav('device');
        setActiveToolModal(app.builtinTool);
      } else if (app.externalUrl) {
        showToast(`Ready to open ${app.name} — external tab blocked in sandbox`);
        fireCompanionWebhook({ type: 'app_launch', app: app.name, url: app.externalUrl });
      }

      recordAction({
        id: makeId('act'),
        tool: 'manage_app',
        label: app.name,
        detail: 'Opened',
        scope: app.builtinTool ? 'real' : 'hub',
        timestamp: new Date().toISOString(),
        ok: true,
      });
    },
    [fireCompanionWebhook, recordAction, showToast]
  );

  const handleAddNote = useCallback(
    (title: string, body: string) => {
      const next: AppNote = {
        id: makeId('note'),
        title,
        body,
        updatedAt: new Date().toISOString(),
      };
      setNotes((prev) => [next, ...prev]);
      showToast(`Note saved: ${title}`);
    },
    [showToast]
  );

  const handleCreateTimer = useCallback(
    (seconds: number, label: string) => {
      const clamped = Math.max(5, Math.min(86400, Math.round(seconds)));
      const t: AppTimer = {
        id: makeId('timer'),
        label,
        durationSec: clamped,
        remainingSec: clamped,
        running: true,
        createdAt: new Date().toISOString(),
      };
      setTimers((prev) => [t, ...prev]);
      showToast(`Timer started: ${formatDuration(clamped)} (${label})`);
    },
    [showToast]
  );

  const handleCreateTextFile = useCallback(
    (name: string, folder: string, content: string) => {
      const safeName = name.includes('.') ? name : `${name}.txt`;
      const ext = safeName.split('.').pop()?.toLowerCase() || 'txt';
      const category: FileCategory = ext === 'md' ? 'note' : 'document';
      const f: ManagedFile = {
        id: makeId('file'),
        name: safeName,
        folder: folder || 'Documents',
        category,
        mimeType: ext === 'md' ? 'text/markdown' : 'text/plain',
        sizeBytes: new Blob([content]).size,
        updatedAt: new Date().toISOString(),
        content,
        source: 'workspace',
      };
      setFiles((prev) => [f, ...prev]);
      showToast(`Created ${safeName}`);
      return f;
    },
    [showToast]
  );

  const handleUploadFiles = useCallback(
    (fileList: FileList) => {
      Array.from(fileList).forEach((rawFile) => {
        const mime = rawFile.type || 'application/octet-stream';
        const category: FileCategory = mime.startsWith('image/')
          ? 'image'
          : mime.startsWith('audio/')
            ? 'audio'
            : mime.includes('markdown')
              ? 'note'
              : 'document';

        const reader = new FileReader();
        reader.onload = () => {
          const result = reader.result;
          const entry: ManagedFile = {
            id: makeId('file'),
            name: rawFile.name,
            folder: 'Uploads',
            category,
            mimeType: mime,
            sizeBytes: rawFile.size,
            updatedAt: new Date().toISOString(),
            source: 'local-upload',
            content:
              category === 'document' || category === 'note'
                ? typeof result === 'string'
                  ? result
                  : undefined
                : undefined,
            dataUrl:
              category === 'image' || category === 'audio'
                ? typeof result === 'string'
                  ? result
                  : undefined
                : undefined,
          };
          setFiles((prev) => [entry, ...prev]);
          showToast(`Added ${rawFile.name} to Files`);
        };

        if (category === 'image' || category === 'audio') {
          reader.readAsDataURL(rawFile);
        } else {
          reader.readAsText(rawFile);
        }
      });
    },
    [showToast]
  );

  // Unified AI function-call executor for BOTH /api/chat and /live WebSocket
  const executeToolCalls = useCallback(
    (calls: ToolCallPayload[]): ExecutedAction[] => {
      const executed: ExecutedAction[] = [];

      for (const call of calls) {
        const args = call.arguments || {};
        const now = new Date().toISOString();

        if (call.name === 'control_setting') {
          const rawKey = String(args.setting || '').trim() as keyof DeviceSettings;
          if (rawKey in SETTING_LABELS) {
            let val: boolean | number | undefined;
            if (rawKey === 'brightness') {
              val = Math.max(15, Math.min(100, Number(args.value ?? 70)));
            } else if (rawKey === 'volume') {
              val = Math.max(0, Math.min(100, Number(args.value ?? 60)));
            } else {
              val = typeof args.enabled === 'boolean' ? args.enabled : !settings[rawKey];
            }
            handleToggleSetting(rawKey, val);
            const isReal = [
              'brightness',
              'volume',
              'batterySaver',
              'wakeLockEnabled',
              'notificationsEnabled',
              'flashlight',
            ].includes(rawKey);
            executed.push({
              id: makeId('act'),
              tool: call.name,
              label: SETTING_LABELS[rawKey],
              detail:
                typeof val === 'number'
                  ? `${val}%`
                  : val
                    ? 'Turned on'
                    : 'Turned off',
              scope: isReal ? 'real' : 'hub',
              timestamp: now,
              ok: true,
            });
          }
        } else if (call.name === 'manage_app') {
          const q = String(args.appName || '').toLowerCase();
          const mode = String(args.action || 'open').toLowerCase();
          const found = apps.find(
            (a) =>
              a.name.toLowerCase().includes(q) ||
              a.id.toLowerCase() === q ||
              a.hindiAliases.some((al) => al.toLowerCase().includes(q))
          );
          if (found) {
            if (mode === 'close') {
              setApps((prev) =>
                prev.map((a) => (a.id === found.id ? { ...a, isOpen: false } : a))
              );
              if (found.builtinTool && activeToolModal === found.builtinTool) {
                setActiveToolModal(null);
              }
              const act: ExecutedAction = {
                id: makeId('act'),
                tool: call.name,
                label: found.name,
                detail: 'Closed',
                scope: found.builtinTool ? 'real' : 'hub',
                timestamp: now,
                ok: true,
              };
              recordAction(act);
              executed.push(act);
            } else {
              handleLaunchApp(found);
              if (isVoiceOpenRef.current) {
                setIsVoiceMinimized(true);
              }
              executed.push({
                id: makeId('act'),
                tool: call.name,
                label: found.name,
                detail: 'Opened',
                scope: found.builtinTool ? 'real' : 'hub',
                timestamp: now,
                ok: true,
              });
            }
          }
        } else if (call.name === 'manage_file') {
          if (isVoiceOpenRef.current) {
            setIsVoiceMinimized(true);
          }
          const action = String(args.action || 'list').toLowerCase();
          const nameQuery = String(args.fileName || '').trim();
          if (action === 'create' && nameQuery) {
            const created = handleCreateTextFile(
              nameQuery,
              String(args.folder || 'Documents'),
              String(args.content || '')
            );
            setActiveNav('files');
            setSelectedFileId(created.id);
            const act: ExecutedAction = {
              id: makeId('act'),
              tool: call.name,
              label: 'File Created',
              detail: created.name,
              scope: 'real',
              timestamp: now,
              ok: true,
            };
            recordAction(act);
            executed.push(act);
          } else if (action === 'delete' && nameQuery) {
            const target = files.find((f) =>
              f.name.toLowerCase().includes(nameQuery.toLowerCase())
            );
            if (target) {
              setFiles((prev) => prev.filter((f) => f.id !== target.id));
              if (selectedFileId === target.id) setSelectedFileId(null);
              const act: ExecutedAction = {
                id: makeId('act'),
                tool: call.name,
                label: 'File Deleted',
                detail: target.name,
                scope: 'real',
                timestamp: now,
                ok: true,
              };
              recordAction(act);
              executed.push(act);
            }
          } else if (action === 'open' && nameQuery) {
            const target = files.find((f) =>
              f.name.toLowerCase().includes(nameQuery.toLowerCase())
            );
            setActiveNav('files');
            if (target) {
              setSelectedFileId(target.id);
              const act: ExecutedAction = {
                id: makeId('act'),
                tool: call.name,
                label: 'File Opened',
                detail: target.name,
                scope: 'real',
                timestamp: now,
                ok: true,
              };
              recordAction(act);
              executed.push(act);
            }
          } else {
            setActiveNav('files');
            const act: ExecutedAction = {
              id: makeId('act'),
              tool: call.name,
              label: 'Files',
              detail: 'Opened File Manager',
              scope: 'real',
              timestamp: now,
              ok: true,
            };
            recordAction(act);
            executed.push(act);
          }
        } else if (call.name === 'manage_timer') {
          const action = String(args.action || 'set').toLowerCase();
          if (action === 'set') {
            const secs = Number(args.seconds || 60);
            const label = String(args.label || 'Timer');
            handleCreateTimer(secs, label);
            const act: ExecutedAction = {
              id: makeId('act'),
              tool: call.name,
              label: 'Timer Started',
              detail: `${formatDuration(secs)} · ${label}`,
              scope: 'real',
              timestamp: now,
              ok: true,
            };
            recordAction(act);
            executed.push(act);
          } else if (action === 'clear') {
            setTimers([]);
            executed.push({
              id: makeId('act'),
              tool: call.name,
              label: 'Timers Cleared',
              detail: 'All timers removed',
              scope: 'real',
              timestamp: now,
              ok: true,
            });
          } else if (action === 'pause' || action === 'resume') {
            setTimers((prev) =>
              prev.map((t) => ({ ...t, running: action === 'resume' }))
            );
            executed.push({
              id: makeId('act'),
              tool: call.name,
              label: action === 'pause' ? 'Timer Paused' : 'Timer Resumed',
              detail: 'Updated active timers',
              scope: 'real',
              timestamp: now,
              ok: true,
            });
          }
        } else if (call.name === 'save_note') {
          const title = String(args.title || 'Voice Note');
          const body = String(args.body || '');
          if (body) {
            handleAddNote(title, body);
            const act: ExecutedAction = {
              id: makeId('act'),
              tool: call.name,
              label: 'Note Saved',
              detail: title,
              scope: 'real',
              timestamp: now,
              ok: true,
            };
            recordAction(act);
            executed.push(act);
          }
        } else if (call.name === 'navigate_view') {
          const view = String(args.view || 'chat').toLowerCase();
          if (
            view === 'chat' ||
            view === 'device' ||
            view === 'contacts' ||
            view === 'plugins' ||
            view === 'files' ||
            view === 'settings'
          ) {
            setActiveNav(view);
            if (isVoiceOpenRef.current && view !== 'chat') {
              setIsVoiceMinimized(true);
            }
            executed.push({
              id: makeId('act'),
              tool: call.name,
              label: 'Switched View',
              detail:
                view === 'device'
                  ? 'Device Hub'
                  : view.charAt(0).toUpperCase() + view.slice(1),
              scope: 'real',
              timestamp: now,
              ok: true,
            });
          }
        } else if (call.name === 'run_plugin') {
          const q = String(args.pluginQuery || '').trim().toLowerCase();
          const inputText = String(args.inputText || '');
          const target = plugins.find(
            (p) =>
              p.enabled &&
              (p.id.toLowerCase() === q ||
                p.name.toLowerCase() === q ||
                p.name.toLowerCase().includes(q))
          );
          if (target) {
            void handleRunPlugin(target, inputText);
            if (isVoiceOpenRef.current && target.kind === 'shortcut') {
              setIsVoiceMinimized(true);
            }
            executed.push({
              id: makeId('act'),
              tool: call.name,
              label: `Plugin · ${target.name}`,
              detail:
                target.kind === 'shortcut'
                  ? 'Opened app shortcut'
                  : target.kind === 'knowledge'
                    ? 'Synced rules active'
                    : `Triggered ${target.method || 'POST'} request`,
              scope: 'real',
              timestamp: now,
              ok: true,
            });
          } else {
            executed.push({
              id: makeId('act'),
              tool: call.name,
              label: 'Plugin not found',
              detail: `No enabled plugin matches "${args.pluginQuery || ''}"`,
              scope: 'real',
              timestamp: now,
              ok: false,
            });
          }
        } else if (call.name === 'sync_contacts') {
          setActiveNav('contacts');
          if (isVoiceOpenRef.current) {
            setIsVoiceMinimized(true);
          }
          executed.push({
            id: makeId('act'),
            tool: call.name,
            label: 'Contacts',
            detail: 'Opened Contacts hub for phone sync / .vcf import',
            scope: 'real',
            timestamp: now,
            ok: true,
          });
        } else if (call.name === 'prepare_call') {
          const query = String(args.contactQuery || '').trim();
          const matched = matchContact(query, contacts);
          const phoneLooksNumeric = /[\d+]{6,}/.test(query);
          const pending: PendingAction = {
            id: makeId('pend'),
            kind: 'call',
            contactName: matched?.name || query || 'Unknown',
            phone: matched?.phone || (phoneLooksNumeric ? query : ''),
            relation: matched?.relation,
            note: args.note ? String(args.note) : undefined,
            createdAt: now,
          };
          pendingActionRef.current = pending;
          setPendingAction(pending);
          executed.push({
            id: makeId('act'),
            tool: call.name,
            label: 'Call Confirmation',
            detail: pending.phone
              ? `Waiting to call ${pending.contactName} (${pending.phone})`
              : `Waiting for number for ${pending.contactName}`,
            scope: 'real',
            timestamp: now,
            ok: true,
          });
        } else if (call.name === 'prepare_message') {
          const query = String(args.contactQuery || '').trim();
          const matched = matchContact(query, contacts);
          const rawApp = String(args.app || 'whatsapp').toLowerCase();
          const app: MessageAppType =
            rawApp === 'sms' || rawApp === 'telegram' || rawApp === 'email'
              ? rawApp
              : 'whatsapp';
          const messageType: 'text' | 'voice' =
            String(args.messageType || 'text').toLowerCase() === 'voice'
              ? 'voice'
              : 'text';
          const pending: PendingAction = {
            id: makeId('pend'),
            kind: 'message',
            contactName: matched?.name || query || 'Contact',
            phone: matched?.phone || (/[\d+]{6,}/.test(query) ? query : ''),
            email: matched?.email,
            relation: matched?.relation,
            app,
            messageType,
            messageText: String(args.text || ''),
            createdAt: now,
          };
          pendingActionRef.current = pending;
          setPendingAction(pending);
          executed.push({
            id: makeId('act'),
            tool: call.name,
            label: messageType === 'voice' ? 'Voice Message Ready' : 'Message Ready',
            detail: `${app.toUpperCase()} to ${pending.contactName} — awaiting confirmation`,
            scope: 'real',
            timestamp: now,
            ok: true,
          });
        } else if (call.name === 'confirm_pending_action') {
          const decision = String(args.decision || '').toLowerCase();
          const current = pendingActionRef.current;
          if (current) {
            if (decision === 'confirm') {
              if (current.kind === 'call' && current.phone) {
                const uri = buildCallUri(current.phone);
                fireCompanionWebhook({
                  event: 'make_call',
                  contactName: current.contactName,
                  phone: current.phone,
                });
                if (uri) {
                  window.location.href = uri;
                }
                const act: ExecutedAction = {
                  id: makeId('act'),
                  tool: 'make_call',
                  label: 'Calling',
                  detail: `${current.contactName} (${current.phone})`,
                  scope: 'real',
                  timestamp: now,
                  ok: true,
                };
                recordAction(act);
                executed.push(act);
                showToast(`Calling ${current.contactName}...`);
              } else if (current.kind === 'message') {
                const app: MessageAppType = current.app || 'whatsapp';
                const uri = buildMessageUri(
                  app,
                  {
                    phone: current.phone,
                    email: current.email,
                    contactName: current.contactName,
                  },
                  current.messageText || ''
                );
                fireCompanionWebhook({
                  event:
                    current.messageType === 'voice'
                      ? 'send_voice_message'
                      : 'send_message',
                  app,
                  contactName: current.contactName,
                  phone: current.phone,
                  text: current.messageText || '',
                });
                if (uri) {
                  const anchor = document.createElement('a');
                  anchor.href = uri;
                  if (app === 'whatsapp' || app === 'telegram') {
                    anchor.target = '_blank';
                    anchor.rel = 'noopener noreferrer';
                  }
                  document.body.appendChild(anchor);
                  anchor.click();
                  anchor.remove();
                }
                const act: ExecutedAction = {
                  id: makeId('act'),
                  tool: 'send_message',
                  label: `Opened ${app.toUpperCase()}`,
                  detail: `To ${current.contactName}`,
                  scope: 'real',
                  timestamp: now,
                  ok: true,
                };
                recordAction(act);
                executed.push(act);
                showToast(`Opened ${app} for ${current.contactName}`);
              }
              pendingActionRef.current = null;
              setPendingAction(null);
            } else {
              pendingActionRef.current = null;
              setPendingAction(null);
              showToast('Cancelled');
              executed.push({
                id: makeId('act'),
                tool: call.name,
                label: 'Cancelled',
                detail: `${current.kind === 'call' ? 'Call' : 'Message'} cancelled`,
                scope: 'real',
                timestamp: now,
                ok: true,
              });
            }
          }
        } else if (call.name === 'set_theme') {
          const theme = String(args.theme || '').toLowerCase() === 'light' ? 'light' : 'dark';
          setPreferences((prev) => ({ ...prev, theme }));
          executed.push({
            id: makeId('act'),
            tool: call.name,
            label: 'Theme',
            detail: theme === 'dark' ? 'Dark mode' : 'Light mode',
            scope: 'real',
            timestamp: now,
            ok: true,
          });
        } else if (call.name === 'copy_to_clipboard') {
          const text = String(args.text || '');
          if (text) {
            void navigator.clipboard?.writeText(text).catch(() => {});
            showToast('Copied to clipboard');
            executed.push({
              id: makeId('act'),
              tool: call.name,
              label: 'Clipboard',
              detail: 'Copied text',
              scope: 'real',
              timestamp: now,
              ok: true,
            });
          }
        }
      }

      return executed;
    },
    [
      activeToolModal,
      apps,
      contacts,
      files,
      fireCompanionWebhook,
      handleAddNote,
      handleCreateTextFile,
      handleCreateTimer,
      handleLaunchApp,
      handleRunPlugin,
      handleToggleSetting,
      plugins,
      recordAction,
      selectedFileId,
      settings,
      showToast,
    ]
  );

  const appendTurnToConversation = useCallback(
    (
      userText: string,
      assistantText: string,
      actions: ExecutedAction[],
      sources?: Array<{ url: string; title?: string }>,
      isVoice = false
    ) => {
      const now = new Date().toISOString();
      const added: ChatMessage[] = [];
      if (userText.trim()) {
        added.push({
          id: makeId('msg'),
          role: 'user',
          text: userText.trim(),
          timestamp: now,
          isVoice,
        });
      }
      if (assistantText.trim() || actions.length > 0) {
        added.push({
          id: makeId('msg'),
          role: 'assistant',
          text: assistantText.trim() || 'Done.',
          timestamp: now,
          actions,
          sources,
          isVoice,
        });
      }
      if (added.length === 0) return;

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== activeConversation.id) return c;
          const nextTitle =
            c.messages.length === 0 && userText.trim()
              ? userText.trim().slice(0, 40)
              : c.title;
          return {
            ...c,
            title: nextTitle,
            updatedAt: now,
            messages: [...c.messages, ...added],
          };
        })
      );
    },
    [activeConversation.id]
  );

  // Send text (and optional camera/screen image) turn to /api/chat and run returned tool calls
  const sendChatTurn = useCallback(
    async (text: string, isVoice = false, image?: VisionImagePayload | null) => {
      const trimmed = text.trim();
      if (!trimmed && !image) return { reply: '', actions: [] as ExecutedAction[] };
      const displayText = trimmed || 'Shared image';

      setChatError('');

      // Fast, deterministic confirmation when a call/message awaits user's yes/no reply
      const activePending = pendingActionRef.current;
      if (activePending && trimmed) {
        const decision = detectConfirmationReply(trimmed);
        if (decision) {
          const acts = executeToolCalls([
            {
              id: makeId('conf'),
              name: 'confirm_pending_action',
              arguments: { decision },
            },
          ]);
          const replyText =
            decision === 'confirm'
              ? activePending.kind === 'call'
                ? `Theek hai, ${activePending.contactName} ko call laga raha hoon.`
                : `Ji bilkul, ${activePending.contactName} ke liye ${activePending.app || 'WhatsApp'} khol diya hai.`
              : `Theek hai, ${activePending.kind === 'call' ? 'call' : 'message'} cancel kar diya.`;
          appendTurnToConversation(trimmed, replyText, acts, undefined, isVoice);
          return { reply: replyText, actions: acts };
        }
      }

      setIsSending(true);

      const userMsg: ChatMessage = {
        id: makeId('msg'),
        role: 'user',
        text: displayText,
        timestamp: new Date().toISOString(),
        isVoice,
      };

      const historySnapshot = activeConversation.messages.slice(-8).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== activeConversation.id) return c;
          return {
            ...c,
            title: c.messages.length === 0 ? displayText.slice(0, 40) : c.title,
            updatedAt: userMsg.timestamp,
            messages: [...c.messages, userMsg],
          };
        })
      );

      try {
        if (isLocalApkWithoutBackend()) {
          throw new Error(MISSING_BACKEND_MESSAGE);
        }
        const res = await fetch(apiUrl('/api/chat'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: trimmed,
            image: image || undefined,
            history: historySnapshot,
            deviceContext: deviceContextRef.current,
            language: preferences.language,
            isVoice,
            voiceId: activeVoice.id,
          }),
        });

        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) {
          throw new Error(MISSING_BACKEND_MESSAGE);
        }

        const data = (await res.json()) as {
          reply?: string;
          toolCalls?: ToolCallPayload[];
          sources?: Array<{ url: string; title?: string }>;
          error?: string;
        };

        if (!res.ok) {
          throw new Error(data.error || 'Could not reach Jervise right now.');
        }

        const executed = Array.isArray(data.toolCalls)
          ? executeToolCalls(data.toolCalls)
          : [];
        const assistantText = data.reply || 'Done.';
        const assistantMsgId = makeId('msg');

        const assistantMsg: ChatMessage = {
          id: assistantMsgId,
          role: 'assistant',
          text: assistantText,
          timestamp: new Date().toISOString(),
          actions: executed,
          sources: data.sources,
          isVoice,
        };

        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? {
                  ...c,
                  updatedAt: assistantMsg.timestamp,
                  messages: [...c.messages, assistantMsg],
                }
              : c
          )
        );

        return { reply: assistantText, actions: executed, assistantMsgId };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Something went wrong.';
        setChatError(msg);
        throw err;
      } finally {
        setIsSending(false);
      }
    },
    [
      activeConversation,
      activeVoice.id,
      appendTurnToConversation,
      executeToolCalls,
      preferences.language,
    ]
  );

  const voice = useVoiceAssistant({
    preferences,
    voiceProfile,
    volume: settings.volume,
    batterySaver: settings.batterySaver,
    deviceContextRef,
    onExecuteTools: executeToolCalls,
    onTurnMessages: (u, a, acts) => appendTurnToConversation(u, a, acts, undefined, true),
    onSendTextChat: async (t, isV, img) => {
      const r = await sendChatTurn(t, isV, img);
      return { reply: r.reply, actions: r.actions };
    },
  });

  useEffect(() => {
    isVoiceOpenRef.current = voice.isVoiceModeOpen;
    if (!voice.isVoiceModeOpen) {
      setIsVoiceMinimized(false);
    }
  }, [voice.isVoiceModeOpen]);

  const wakeWord = useWakeWord({
    enabled: preferences.wakeWordEnabled,
    wakeWords: preferences.wakeWords || 'hello jervise, jervise',
    language: preferences.language,
    paused: voice.isVoiceModeOpen,
    onTrigger: ({ phrase, commandAfter }) => {
      showToast(`Activated by “${phrase}”`);
      void voice.openVoiceMode().then(() => {
        if (commandAfter.trim().length > 1) {
          window.setTimeout(() => {
            void voice.sendVoiceModeText(commandAfter.trim());
          }, 900);
        }
      });
    },
  });

  // Handle PWA home-screen shortcut parameters (?mode=voice) once on boot
  const shortcutHandledRef = useRef(false);
  useEffect(() => {
    if (shortcutHandledRef.current || typeof window === 'undefined') return;
    shortcutHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    if (mode === 'voice') {
      params.delete('mode');
      const next = params.toString();
      window.history.replaceState(null, '', window.location.pathname + (next ? `?${next}` : ''));
      void voice.openVoiceMode();
    }
  }, [voice]);

  const githubUpdate = useGitHubUpdate(
    preferences.githubRepo || DEFAULT_GITHUB_REPO,
    preferences.autoCheckUpdates !== false
  );
  const appUpdate = useAppUpdate();

  const handleChatSend = useCallback(
    async (text: string, image?: VisionImagePayload | null) => {
      try {
        const result = await sendChatTurn(text, false, image);
        if (preferences.autoSpeakReplies && result.reply && !voice.isVoiceModeOpen) {
          void voice.speakText(result.reply, { messageId: result.assistantMsgId });
        }
      } catch {
        // displayed inline in ChatView
      }
    },
    [preferences.autoSpeakReplies, sendChatTurn, voice]
  );

  const handleNewChat = () => {
    const fresh = createEmptyConversation();
    setConversations((prev) => [fresh, ...prev]);
    setActiveConvId(fresh.id);
    setActiveNav('chat');
    setChatError('');
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== id);
      const next = filtered.length > 0 ? filtered : [createEmptyConversation()];
      if (activeConvId === id) {
        setActiveConvId(next[0].id);
      }
      return next;
    });
  };

  const handleAskAboutFile = (file: ManagedFile) => {
    setActiveNav('chat');
    const snippet = file.content ? `\n\nFile preview:\n${file.content.slice(0, 1400)}` : '';
    void handleChatSend(`Please summarize or explain my file "${file.name}".${snippet}`);
  };

  const handlePreviewVoice = (voiceIdOrPersona: string | VoicePersona) => {
    const persona =
      typeof voiceIdOrPersona === 'string'
        ? resolveVoicePersona(voiceIdOrPersona, voices)
        : voiceIdOrPersona;
    setPreviewingVoiceId(persona.id);
    const useBengali =
      preferences.language === 'bn-IN' && Boolean(persona.sampleLineBn);
    const line = useBengali ? persona.sampleLineBn! : persona.sampleLine;
    const lang = useBengali
      ? 'bn-IN'
      : /[\u0980-\u09FF]/.test(line)
        ? 'bn-IN'
        : /[\u0900-\u097F]/.test(line) || persona.id !== 'classic-butler'
          ? 'hi-IN'
          : 'en-IN';
    void voice.speakText(line, {
      voiceId: persona.id,
      language: lang,
      onEnd: () => setPreviewingVoiceId(null),
    });
  };

  const handleSelectVoice = (nextVoiceId: string) => {
    const persona = resolveVoicePersona(nextVoiceId, voices);
    setPreferences((prev) => ({ ...prev, voiceId: persona.id }));
    showToast(`Voice style: ${persona.name} (${persona.styleLabel})`);
    if (voice.isVoiceModeOpen) {
      void voice.switchVoiceInVoiceMode(persona.id);
    }
  };

  const brightnessDimOpacity = Math.max(0, (100 - settings.brightness) / 145);

  const handleSyncContactsFromDevice = async () => {
    const res = await pickDeviceContacts();
    if (res.contacts.length > 0) {
      setContacts((prev) => dedupeContacts(prev, res.contacts));
      showToast(`Synced ${res.contacts.length} contact${res.contacts.length === 1 ? '' : 's'}`);
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const handleImportContactsFile = async (file: File) => {
    const text = await file.text();
    const isCsv = file.name.toLowerCase().endsWith('.csv');
    const parsed = isCsv ? parseCsvContacts(text) : parseVcfText(text);
    if (parsed.length === 0) {
      showToast('No valid contacts found in that file.');
      return;
    }
    setContacts((prev) => dedupeContacts(prev, parsed));
    showToast(`Imported ${parsed.length} contact${parsed.length === 1 ? '' : 's'}`);
  };

  const handleAddContact = (entry: {
    name: string;
    phone: string;
    email?: string;
    relation?: string;
  }) => {
    const added: ContactEntry = {
      id: makeId('ct'),
      name: entry.name,
      phone: entry.phone,
      email: entry.email,
      relation: entry.relation,
      source: 'manual',
      syncedAt: new Date().toISOString(),
    };
    setContacts((prev) => dedupeContacts(prev, [added]));
    showToast(`Saved ${added.name}`);
  };

  const handleConfirmPendingCard = () => {
    const current = pendingActionRef.current;
    if (!current) return;
    fireCompanionWebhook({
      event:
        current.kind === 'call'
          ? 'make_call'
          : current.messageType === 'voice'
            ? 'send_voice_message'
            : 'send_message',
      contactName: current.contactName,
      phone: current.phone,
      app: current.app,
      text: current.messageText || '',
    });
    recordAction({
      id: makeId('act'),
      tool: current.kind === 'call' ? 'make_call' : 'send_message',
      label:
        current.kind === 'call'
          ? 'Calling'
          : `Opened ${(current.app || 'whatsapp').toUpperCase()}`,
      detail: `${current.contactName}${current.phone ? ` (${current.phone})` : ''}`,
      scope: 'real',
      timestamp: new Date().toISOString(),
      ok: true,
    });
    showToast(
      current.kind === 'call'
        ? `Dialing ${current.contactName}...`
        : `Opened ${current.app || 'WhatsApp'} for ${current.contactName}`
    );
    pendingActionRef.current = null;
    setPendingAction(null);
  };

  const handleCancelPendingCard = () => {
    pendingActionRef.current = null;
    setPendingAction(null);
    showToast('Action cancelled');
  };

  const headerTitle =
    activeNav === 'chat'
      ? activeConversation?.title || 'Chat'
      : activeNav === 'device'
        ? 'Device Hub'
        : activeNav === 'contacts'
          ? 'Contacts'
          : activeNav === 'plugins'
            ? 'Plugins'
            : activeNav === 'files'
              ? 'Files'
              : 'Settings';

  return (
    <div className="flex h-full w-full overflow-hidden bg-white dark:bg-[#111214] text-zinc-900 dark:text-zinc-100">
      {/* Top floating one-tap update popup when a new build/change is available */}
      <AppUpdatePopup
        visible={appUpdate.showPopup}
        version={appUpdate.updateVersion}
        isUpdating={appUpdate.isUpdating}
        onUpdate={() => void appUpdate.applyUpdate()}
        onDismiss={appUpdate.dismiss}
      />

      {/* Real in-app brightness dimmer overlay */}
      {brightnessDimOpacity > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 z-[60] bg-black transition-opacity duration-200"
          style={{ opacity: brightnessDimOpacity }}
          aria-hidden="true"
        />
      )}

      <Sidebar
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        conversations={conversations}
        activeConversationId={activeConversation.id}
        onSelectConversation={setActiveConvId}
        onNewChat={handleNewChat}
        onDeleteConversation={handleDeleteConversation}
        battery={battery}
        batterySaver={settings.batterySaver}
        onToggleBatterySaver={() =>
          handleToggleSetting('batterySaver', !settings.batterySaver)
        }
        theme={preferences.theme}
        onToggleTheme={() =>
          setPreferences((prev) => ({
            ...prev,
            theme: prev.theme === 'dark' ? 'light' : 'dark',
          }))
        }
        isOpenMobile={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean single-row top header with large colorful card buttons */}
        <header className="flex h-[72px] sm:h-[88px] shrink-0 items-center justify-between gap-1.5 sm:gap-4 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#111214] px-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open menu"
              className="flex md:hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl border-2 border-indigo-500/45 bg-gradient-to-br from-indigo-500/25 via-indigo-500/15 to-blue-500/20 text-indigo-700 dark:text-indigo-200 shadow-md shadow-indigo-500/15 hover:from-indigo-500/35 hover:to-blue-500/30 transition-all active:scale-95"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="hidden sm:inline truncate text-base sm:text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
              {headerTitle}
            </span>
          </div>

          <div className="relative flex shrink-0 items-center gap-1.5 sm:gap-3">
            {/* Colorful Wake-Word Standby card (Android only) */}
            {wakeWord.isAndroid && (
              <button
                type="button"
                onClick={() => {
                  if (!preferences.wakeWordEnabled) {
                    setPreferences((prev) => ({ ...prev, wakeWordEnabled: true }));
                    window.setTimeout(() => wakeWord.armWakeWord(), 80);
                    showToast(
                      `Wake word enabled: “${(preferences.wakeWords || 'hello jervise').split(',')[0].trim()}”`
                    );
                  } else if (wakeWord.status === 'ready' || wakeWord.status === 'blocked') {
                    wakeWord.armWakeWord();
                    showToast('Wake word standby listening started');
                  } else {
                    setPreferences((prev) => ({ ...prev, wakeWordEnabled: false }));
                    showToast('Wake word standby paused');
                  }
                }}
                title={
                  preferences.wakeWordEnabled
                    ? `Standby: “${(preferences.wakeWords || 'hello jervise').split(',')[0].trim()}” (${wakeWord.status})`
                    : 'Enable trigger word standby'
                }
                aria-label="Toggle trigger word standby"
                className={`inline-flex h-11 w-11 sm:h-[56px] sm:w-[56px] xl:w-auto xl:px-5 items-center justify-center gap-2 rounded-2xl border-2 text-sm sm:text-[15px] font-bold shadow-md transition-all active:scale-95 whitespace-nowrap shrink-0 ${
                  preferences.wakeWordEnabled && wakeWord.status === 'listening'
                    ? 'border-emerald-500/60 bg-gradient-to-br from-emerald-500/30 to-teal-500/20 text-emerald-700 dark:text-emerald-200 shadow-emerald-500/20'
                    : 'border-rose-500/45 bg-gradient-to-br from-rose-500/25 to-pink-500/15 text-rose-700 dark:text-rose-200 shadow-rose-500/15 hover:from-rose-500/35'
                }`}
              >
                {preferences.wakeWordEnabled ? (
                  <Mic className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
                ) : (
                  <MicOff className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
                )}
                <span className="hidden xl:inline">
                  {preferences.wakeWordEnabled
                    ? wakeWord.status === 'listening'
                      ? 'Listening'
                      : 'Wake Word'
                    : 'Wake Off'}
                </span>
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setHeaderVoiceMenuOpen((prev) => !prev)}
                className="inline-flex h-11 sm:h-[56px] items-center gap-1 sm:gap-2 rounded-2xl border-2 border-violet-500/50 bg-gradient-to-br from-violet-500/25 via-purple-500/20 to-fuchsia-500/20 px-2.5 sm:px-5 text-xs sm:text-[15px] font-bold text-violet-800 dark:text-violet-100 shadow-md shadow-violet-500/15 hover:from-violet-500/35 hover:to-fuchsia-500/30 transition-all active:scale-95 whitespace-nowrap shrink-0"
                title="Change voice style"
              >
                <span>{activeVoice.name}</span>
                <span className="hidden lg:inline font-medium opacity-85">· {activeVoice.styleLabel}</span>
                <ChevronDown className="h-4 w-4 sm:h-5 sm:w-5 opacity-85" />
              </button>

              {headerVoiceMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setHeaderVoiceMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-2 z-30 w-64 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181a1e] p-1.5 shadow-xl">
                    <div className="px-2.5 py-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      Voice Style
                    </div>
                    {voices.map((v) => {
                      const active = v.id === activeVoice.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            handleSelectVoice(v.id);
                            setHeaderVoiceMenuOpen(false);
                          }}
                          className={`flex w-full flex-col items-start rounded-lg px-2.5 py-2 text-left transition-colors ${
                            active
                              ? 'bg-teal-600/12 text-teal-800 dark:text-teal-200'
                              : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          <span className="text-xs font-medium">
                            {v.name} · {v.styleLabel}
                          </span>
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {v.tone} · {v.gender}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              title={isFullscreen ? 'Exit full screen' : 'Full screen'}
              aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
              className="inline-flex h-11 w-11 sm:h-[56px] sm:w-[56px] shrink-0 items-center justify-center rounded-2xl border-2 border-sky-500/50 bg-gradient-to-br from-sky-500/25 to-cyan-500/20 text-sky-700 dark:text-sky-100 shadow-md shadow-sky-500/15 hover:from-sky-500/35 hover:to-cyan-500/30 transition-all active:scale-95"
            >
              {isFullscreen ? (
                <Minimize2 className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
              ) : (
                <Maximize2 className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
              )}
            </button>

            {activeNav === 'chat' && (
              <button
                type="button"
                onClick={handleNewChat}
                className="hidden sm:inline-flex h-[56px] items-center gap-2 rounded-2xl border-2 border-amber-500/50 bg-gradient-to-br from-amber-500/25 to-orange-500/20 px-5 text-[15px] font-bold text-amber-800 dark:text-amber-100 shadow-md shadow-amber-500/15 hover:from-amber-500/35 hover:to-orange-500/30 transition-all active:scale-95 whitespace-nowrap shrink-0"
              >
                <Plus className="h-5 w-5" />
                <span>New Chat</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setIsVoiceMinimized(false);
                void voice.openVoiceMode();
              }}
              className="inline-flex h-11 sm:h-[56px] items-center gap-1.5 sm:gap-2 rounded-2xl border-2 border-emerald-400/50 bg-gradient-to-r from-teal-600 via-emerald-500 to-cyan-500 px-3 sm:px-6 text-xs sm:text-[15px] font-bold text-white shadow-lg shadow-teal-600/30 hover:from-teal-500 hover:to-cyan-400 transition-all active:scale-95 whitespace-nowrap shrink-0"
            >
              <AudioLines className="h-5 w-5 sm:h-[22px] sm:w-[22px]" />
              <span>Voice<span className="hidden sm:inline"> Mode</span></span>
            </button>
          </div>
        </header>

        {/* GitHub auto-update banner */}
        {githubUpdate.showBanner && githubUpdate.info && (
          <GitHubUpdateBanner
            info={githubUpdate.info}
            onDismiss={githubUpdate.dismissBanner}
          />
        )}

        {/* Main view */}
        <main className="min-h-0 flex-1 overflow-hidden">
          {activeNav === 'chat' && (
            <ChatView
              messages={activeConversation?.messages || []}
              isSending={isSending}
              errorText={chatError}
              speakingMessageId={voice.speakingMessageId}
              isDictating={voice.isDictating}
              isAndroid={wakeWord.isAndroid}
              batterySaver={settings.batterySaver}
              pendingAction={pendingAction}
              onUpdatePendingText={(text) =>
                setPendingAction((prev) =>
                  prev ? { ...prev, messageText: text } : null
                )
              }
              onUpdatePendingPhone={(phone) =>
                setPendingAction((prev) => (prev ? { ...prev, phone } : null))
              }
              onUpdatePendingApp={(app) =>
                setPendingAction((prev) => (prev ? { ...prev, app } : null))
              }
              onConfirmPendingAction={handleConfirmPendingCard}
              onCancelPendingAction={handleCancelPendingCard}
              onSendMessage={(t, img) => void handleChatSend(t, img)}
              onOpenVoiceMode={() => void voice.openVoiceMode()}
              onSpeakMessage={(id, text) => void voice.speakText(text, { messageId: id })}
              onStopSpeaking={voice.stopTtsPlayback}
              onToggleDictation={voice.toggleDictation}
              onAttachFile={handleUploadFiles}
              onOpenSettings={() => {
                setActiveNav('settings');
                window.setTimeout(() => {
                  document
                    .getElementById('backend-server-settings')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 100);
              }}
            />
          )}

          {activeNav === 'device' && (
            <DeviceHubView
              settings={settings}
              apps={apps}
              notes={notes}
              timers={timers}
              actionLog={actionLog}
              activeToolModal={activeToolModal}
              onToggleSetting={handleToggleSetting}
              onLaunchApp={handleLaunchApp}
              onCloseToolModal={() => setActiveToolModal(null)}
              onOpenToolModal={(t) => setActiveToolModal(t)}
              onAddNote={handleAddNote}
              onDeleteNote={(id) => setNotes((prev) => prev.filter((n) => n.id !== id))}
              onCreateTimer={handleCreateTimer}
              onToggleTimer={(id) =>
                setTimers((prev) =>
                  prev.map((t) => (t.id === id ? { ...t, running: !t.running } : t))
                )
              }
              onDeleteTimer={(id) => setTimers((prev) => prev.filter((t) => t.id !== id))}
            />
          )}

          {activeNav === 'contacts' && (
            <ContactsView
              contacts={contacts}
              onSyncFromDevice={handleSyncContactsFromDevice}
              onImportFile={handleImportContactsFile}
              onAddContact={handleAddContact}
              onToggleFavorite={(id) =>
                setContacts((prev) =>
                  dedupeContacts(
                    [],
                    prev.map((c) =>
                      c.id === id ? { ...c, favorite: !c.favorite } : c
                    )
                  )
                )
              }
              onDeleteContact={(id) => {
                setContacts((prev) => prev.filter((c) => c.id !== id));
                showToast('Contact removed');
              }}
              onRequestCall={(contact) => {
                const pending: PendingAction = {
                  id: makeId('pend'),
                  kind: 'call',
                  contactName: contact.name,
                  phone: contact.phone,
                  relation: contact.relation,
                  createdAt: new Date().toISOString(),
                };
                pendingActionRef.current = pending;
                setPendingAction(pending);
                setActiveNav('chat');
              }}
              onRequestMessage={(contact, app, messageType) => {
                const pending: PendingAction = {
                  id: makeId('pend'),
                  kind: 'message',
                  contactName: contact.name,
                  phone: contact.phone,
                  email: contact.email,
                  relation: contact.relation,
                  app,
                  messageType,
                  messageText: '',
                  createdAt: new Date().toISOString(),
                };
                pendingActionRef.current = pending;
                setPendingAction(pending);
                setActiveNav('chat');
              }}
            />
          )}

          {activeNav === 'plugins' && (
            <PluginsView
              plugins={plugins}
              sessionTokens={pluginTokens}
              onAddPlugin={(entry, token) => {
                const newPlugin: PluginEntry = {
                  ...entry,
                  id: makeId('plg'),
                  createdAt: new Date().toISOString(),
                };
                setPlugins((prev) => [newPlugin, ...prev]);
                if (token) {
                  setPluginTokens((prev) => ({ ...prev, [newPlugin.id]: token }));
                }
                showToast(`Connected “${newPlugin.name}”`);
              }}
              onUpdatePlugin={(id, patch, token) => {
                setPlugins((prev) =>
                  prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
                );
                if (token !== undefined) {
                  setPluginTokens((prev) => ({ ...prev, [id]: token }));
                }
                showToast('Plugin updated & synced');
              }}
              onTogglePlugin={(id) => {
                setPlugins((prev) =>
                  prev.map((p) =>
                    p.id === id
                      ? {
                          ...p,
                          enabled: !p.enabled,
                          lastSyncedAt: new Date().toISOString(),
                        }
                      : p
                  )
                );
              }}
              onDeletePlugin={(id) => {
                setPlugins((prev) => prev.filter((p) => p.id !== id));
                setPluginTokens((prev) => {
                  const next = { ...prev };
                  delete next[id];
                  return next;
                });
                showToast('Plugin removed');
              }}
              onRunPlugin={handleRunPlugin}
              onSyncAll={() => {
                const now = new Date().toISOString();
                setPlugins((prev) =>
                  prev.map((p) => (p.enabled ? { ...p, lastSyncedAt: now } : p))
                );
                const count = plugins.filter((p) => p.enabled).length;
                showToast(
                  count > 0
                    ? `Synced ${count} active plugin${count === 1 ? '' : 's'} with Jervise`
                    : 'No enabled plugins to sync yet'
                );
              }}
            />
          )}

          {activeNav === 'files' && (
            <FilesView
              files={files}
              selectedFileId={selectedFileId}
              onSelectFile={setSelectedFileId}
              onUploadFiles={handleUploadFiles}
              onCreateTextFile={handleCreateTextFile}
              onDeleteFile={(id) => {
                setFiles((prev) => prev.filter((f) => f.id !== id));
                if (selectedFileId === id) setSelectedFileId(null);
              }}
              onAskAboutFile={handleAskAboutFile}
            />
          )}

          {activeNav === 'settings' && (
            <SettingsView
              preferences={preferences}
              settings={settings}
              voices={voices}
              battery={battery}
              wakeLockActive={wakeLockActive}
              wakeWordStatus={wakeWord.status}
              isAndroid={wakeWord.isAndroid}
              onArmWakeWord={wakeWord.armWakeWord}
              onUpdatePreferences={(patch) =>
                setPreferences((prev) => ({ ...prev, ...patch }))
              }
              onToggleSetting={handleToggleSetting}
              onPreviewVoice={handlePreviewVoice}
              onStopPreview={() => {
                voice.stopTtsPlayback();
                setPreviewingVoiceId(null);
              }}
              previewingVoiceId={previewingVoiceId}
              onClearHistory={() => {
                const fresh = createEmptyConversation();
                setConversations([fresh]);
                setActiveConvId(fresh.id);
                showToast('Conversation history cleared');
              }}
              appVersion={githubUpdate.currentVersion}
              updateInfo={githubUpdate.info}
              updateChecking={githubUpdate.checking}
              updateError={githubUpdate.error}
              hasUpdate={githubUpdate.hasUpdate}
              onCheckUpdates={() => {
                appUpdate.checkNow();
                void githubUpdate.checkForUpdates({
                  force: true,
                });
              }}
              onMarkReleaseInstalled={(ver) => {
                githubUpdate.markReleaseInstalled(ver);
                showToast('Marked as updated — popup will not repeat for this version');
              }}
              appUpdateAvailable={appUpdate.updateAvailable}
              appUpdateUpdating={appUpdate.isUpdating}
              onApplyAppUpdate={() => void appUpdate.applyUpdate()}
              voiceProfile={voiceProfile}
              onSaveVoiceProfile={(profile) => {
                setVoiceProfile(profile);
                saveVoiceProfile(profile);
                showToast(profile ? 'Voiceprint saved' : 'Voiceprint removed');
              }}
            />
          )}
        </main>
      </div>

      {/* Full-screen Live Voice Mode overlay (or compact floating brain orb when minimized) */}
      <VoiceOverlay
        isOpen={voice.isVoiceModeOpen}
        isMinimized={isVoiceMinimized}
        voiceState={voice.voiceState}
        activeEngine={voice.activeEngine}
        voices={voices}
        activeVoice={activeVoice}
        previewingVoiceId={previewingVoiceId}
        isMuted={voice.isMuted}
        audioLevel={voice.audioLevel}
        userCaption={voice.userCaption}
        assistantCaption={voice.assistantCaption}
        errorMessage={voice.errorMessage}
        lastActionBanner={voice.lastActionBanner}
        batterySaver={settings.batterySaver}
        pendingAction={pendingAction}
        onUpdatePendingText={(text) =>
          setPendingAction((prev) =>
            prev ? { ...prev, messageText: text } : null
          )
        }
        onUpdatePendingPhone={(phone) =>
          setPendingAction((prev) => (prev ? { ...prev, phone } : null))
        }
        onUpdatePendingApp={(app) =>
          setPendingAction((prev) => (prev ? { ...prev, app } : null))
        }
        onConfirmPendingAction={handleConfirmPendingCard}
        onCancelPendingAction={handleCancelPendingCard}
        onClose={() => {
          setIsVoiceMinimized(false);
          voice.closeVoiceMode();
        }}
        onOpenSettings={() => {
          setIsVoiceMinimized(false);
          voice.closeVoiceMode();
          setActiveNav('settings');
          window.setTimeout(() => {
            document
              .getElementById('backend-server-settings')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 120);
        }}
        onMinimize={() => setIsVoiceMinimized(true)}
        onRestore={() => setIsVoiceMinimized(false)}
        onToggleMute={voice.toggleMute}
        onInterrupt={voice.interruptSpeaking}
        onSwitchEngine={(eng) => void voice.switchEngineInVoiceMode(eng)}
        onSelectVoice={handleSelectVoice}
        onPreviewVoice={(v) => handlePreviewVoice(v)}
        onStopPreview={() => {
          voice.stopTtsPlayback();
          setPreviewingVoiceId(null);
        }}
        onSendText={(t) => void voice.sendVoiceModeText(t)}
        voiceLockStatus={voice.voiceLockStatus}
        visionMode={voice.visionMode}
        visionStream={voice.visionStream}
        onStartCamera={() => void voice.startCameraVision()}
        onStartScreen={() => void voice.startScreenVision()}
        onStopVision={voice.stopVision}
        onFlipCamera={() => void voice.flipCamera()}
      />

      {/* Quiet transient toast */}
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-900 dark:bg-zinc-100 px-4 py-2 text-xs font-medium text-white dark:text-zinc-900 shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
