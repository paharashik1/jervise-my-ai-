import type {
  AppNote,
  AssistantPreferences,
  DeviceApp,
  DeviceSettings,
  ManagedFile,
  VoicePersona,
} from '../types';

export const DEFAULT_VOICES: VoicePersona[] = [
  {
    id: 'warm-friend',
    voiceName: 'Aoede',
    name: 'Jervise',
    styleLabel: 'Warm Companion',
    tone: 'Soft & deeply natural',
    vibe: 'Friendly everyday conversation with warm pauses',
    gender: 'Female',
    bestFor: 'Casual Hindi, Bengali & English chats',
    sampleLine: 'Haan bolo, main sun rahi hoon. Batao aaj kya chal raha hai dimaag mein?',
    sampleLineBn: 'Haan bolo, ami shunchhi. Aaj tomar ki mood, kichu kaaj ache naki golpo korbo?',
  },
  {
    id: 'thoughtful-calm',
    voiceName: 'Charon',
    name: 'Aarav',
    styleLabel: 'Thoughtful Partner',
    tone: 'Calm & articulate',
    vibe: 'Unhurried, reflective, reads between the lines',
    gender: 'Male',
    bestFor: 'Deep talks, ideas & honest advice',
    sampleLine: 'Samajh gaya tumhara point. Isse do tarah se dekh sakte hain — chalo aaram se discuss karte hain.',
    sampleLineBn: 'Bujhte perechi tomar kotha. Cholo ektu shaanto hoye bhebe dekhi ki korle bhalo hoy.',
  },
  {
    id: 'classic-butler',
    voiceName: 'Fenrir',
    name: 'Alder',
    styleLabel: 'Refined Butler',
    tone: 'Composed & poised',
    vibe: 'Crisp, polite, subtle dry wit and precision',
    gender: 'Male',
    bestFor: 'Fast device control & executive feel',
    sampleLine: 'Right away. Everything is set just the way you like it — anything else I can take care of?',
    sampleLineBn: 'Thik ache, ekhoni kore dichhi. Aar kono kaaj thakle nishchoye bolo.',
  },
  {
    id: 'casual-dost',
    voiceName: 'Puck',
    name: 'Kabir',
    styleLabel: 'Desi Dost',
    tone: 'Relaxed & lively',
    vibe: 'Chilled-out friend who gets Hinglish vibe instantly',
    gender: 'Male',
    bestFor: 'Fun banter & quick everyday help',
    sampleLine: 'Arre bilkul yaar! Tension mat le, main sambhal loonga. Tu bas bata karna kya hai.',
    sampleLineBn: 'Arre ekdom chinta korish na bondhu! Ami achi to, bol ki korte hobe.',
  },
  {
    id: 'bright-helper',
    voiceName: 'Kore',
    name: 'Maya',
    styleLabel: 'Bright & Clear',
    tone: 'Warm & expressive',
    vibe: 'Clear, uplifting energy with natural human rhythm',
    gender: 'Female',
    bestFor: 'Daily planning, reminders & bilingual chat',
    sampleLine: 'Hey! Good to hear from you. Koi kaam nipatana hai ya bas thodi baat karni hai?',
    sampleLineBn: 'Hello! Tomar shathe kotha bole bhalo laglo. Aaj ki help korte pari bolo?',
  },
  {
    id: 'gentle-night',
    voiceName: 'Zephyr',
    name: 'Nila',
    styleLabel: 'Soft & Soothing',
    tone: 'Gentle & unhurried',
    vibe: 'Quiet, comforting late-night human presence',
    gender: 'Female',
    bestFor: 'Late-night talks, reflection & calm reading',
    sampleLine: 'Aaram se bolo, koi jaldi nahi hai. Main yahin hoon, puri baat sun rahi hoon.',
    sampleLineBn: 'Aaste aaste bolo, kono tara nei. Ami ekhanei achi, puro kotha shunchhi.',
  },
];

export function resolveVoicePersona(idOrVoice: string, list: VoicePersona[] = DEFAULT_VOICES): VoicePersona {
  return (
    list.find((v) => v.id === idOrVoice) ||
    list.find((v) => v.voiceName === idOrVoice) ||
    list[0]
  );
}

export const DEFAULT_SETTINGS: DeviceSettings = {
  wifi: true,
  bluetooth: false,
  mobileData: true,
  hotspot: false,
  airplaneMode: false,
  dnd: false,
  flashlight: false,
  autoRotate: true,
  location: true,
  brightness: 90,
  volume: 85,
  batterySaver: false,
  wakeLockEnabled: false,
  notificationsEnabled: false,
};

const rawBuildVersion =
  typeof import.meta !== 'undefined' &&
  (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_APP_VERSION
    ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env!.VITE_APP_VERSION!.replace(/^v/i, '').trim()
    : '';
export const APP_VERSION = rawBuildVersion || '1.0.0';
export const DEFAULT_GITHUB_REPO = 'paharashik1/jervise-my-ai-';

export const DEFAULT_PREFERENCES: AssistantPreferences = {
  voiceId: 'warm-friend',
  language: 'auto',
  voiceEngine: 'live',
  autoSpeakReplies: true,
  bargeInSensitivity: 6,
  wakeWordEnabled: false,
  wakeWords: 'hello jervise, jervise',
  voiceLockEnabled: false,
  voiceLockThreshold: 'balanced',
  companionWebhookUrl: '',
  githubRepo: DEFAULT_GITHUB_REPO,
  autoCheckUpdates: true,
  theme: 'dark',
};

export const DEFAULT_APPS: DeviceApp[] = [
  {
    id: 'notes',
    name: 'Notes',
    hindiAliases: ['note', 'notes', 'notepad', 'नोट', 'नोट्स'],
    category: 'Productivity',
    description: 'Create and view quick voice notes',
    isOpen: false,
    builtinTool: 'notes',
  },
  {
    id: 'calculator',
    name: 'Calculator',
    hindiAliases: ['calc', 'calculator', 'hisab', 'कैलकुलेटर'],
    category: 'Utilities',
    description: 'Quick arithmetic calculator',
    isOpen: false,
    builtinTool: 'calculator',
  },
  {
    id: 'clock',
    name: 'Clock & Timer',
    hindiAliases: ['clock', 'timer', 'alarm', 'ghadi', 'टाइमर', 'घड़ी', 'अलार्म'],
    category: 'Utilities',
    description: 'Countdown timers and alerts',
    isOpen: false,
    builtinTool: 'timer',
  },
  {
    id: 'camera',
    name: 'Camera',
    hindiAliases: ['camera', 'cam', 'photo', 'selfie', 'कैमरा'],
    category: 'Media',
    description: 'Live camera preview (with permission)',
    isOpen: false,
    builtinTool: 'camera',
  },
  {
    id: 'files',
    name: 'Files',
    hindiAliases: ['file', 'files', 'file manager', 'folder', 'फाइल', 'फाइल्स'],
    category: 'Utilities',
    description: 'Browse, upload, and search files',
    isOpen: false,
    builtinTool: 'files',
  },
  {
    id: 'settings',
    name: 'Settings',
    hindiAliases: ['setting', 'settings', 'seeting', 'सेटिंग्स', 'सेटिंग'],
    category: 'Utilities',
    description: 'Voice, power, and theme preferences',
    isOpen: false,
    builtinTool: 'settings',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    hindiAliases: ['youtube', 'yt', 'video', 'यूट्यूब'],
    category: 'Media',
    description: 'Video streaming',
    isOpen: false,
    externalUrl: 'https://www.youtube.com',
  },
  {
    id: 'spotify',
    name: 'Spotify',
    hindiAliases: ['spotify', 'music', 'gaana', 'songs', 'म्यूजिक', 'गाना'],
    category: 'Media',
    description: 'Music and podcasts',
    isOpen: false,
    externalUrl: 'https://open.spotify.com',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    hindiAliases: ['whatsapp', 'wa', 'chat', 'व्हाट्सएप'],
    category: 'Communication',
    description: 'Messaging hub',
    isOpen: false,
    externalUrl: 'https://web.whatsapp.com',
  },
  {
    id: 'maps',
    name: 'Maps',
    hindiAliases: ['map', 'maps', 'google maps', 'location', 'मैप', 'मैप्स'],
    category: 'Utilities',
    description: 'Navigation and directions',
    isOpen: false,
    externalUrl: 'https://maps.google.com',
  },
  {
    id: 'mail',
    name: 'Mail',
    hindiAliases: ['mail', 'gmail', 'email', 'ईमेल', 'मेल'],
    category: 'Communication',
    description: 'Email client',
    isOpen: false,
    externalUrl: 'https://mail.google.com',
  },
  {
    id: 'calendar',
    name: 'Calendar',
    hindiAliases: ['calendar', 'schedule', 'कैलेंडर'],
    category: 'Productivity',
    description: 'Schedule and events',
    isOpen: false,
    externalUrl: 'https://calendar.google.com',
  },
];

export const DEFAULT_FILES: ManagedFile[] = [
  {
    id: 'file-welcome',
    name: 'Jervise-Quick-Guide.txt',
    folder: 'Documents',
    category: 'document',
    mimeType: 'text/plain',
    sizeBytes: 642,
    updatedAt: new Date().toISOString(),
    source: 'workspace',
    content: [
      'Jervise Voice Commands (Hindi & English)',
      '---------------------------------------',
      '• Say "Hello Jervise" or "Jervise" to activate hands-free',
      '• "Wi-Fi on karo" / "Turn off Bluetooth"',
      '• "Brightness 40 percent set karo"',
      '• "Volume kam karo" / "Mute volume"',
      '• "Calculator kholo" / "Open Notes"',
      '• "5 minute ka timer lagao chai ke liye"',
      '• "Battery saver chalu karo"',
      '• "Ek note save karo: Kal subah meeting hai"',
      '• "Light mode lagao" / "Switch to dark mode"',
      '• "Files me budget search karo"',
      '',
      'Tip: Voice Mode me jab Jervise bol raha ho, bas beech me bolna shuru karein — Jervise turant chup hoke aapko sunega.',
    ].join('\n'),
  },
  {
    id: 'file-budget',
    name: 'Monthly-Budget.txt',
    folder: 'Personal',
    category: 'document',
    mimeType: 'text/plain',
    sizeBytes: 248,
    updatedAt: new Date(Date.now() - 86400000).toISOString(),
    source: 'workspace',
    content: [
      'Monthly Budget Plan',
      '-------------------',
      'Rent & Utilities: 16,000',
      'Groceries: 7,500',
      'Internet & Mobile: 1,100',
      'Transport: 3,000',
      'Savings Target: 12,000',
    ].join('\n'),
  },
  {
    id: 'file-todo',
    name: 'Weekend-Checklist.md',
    folder: 'Notes',
    category: 'note',
    mimeType: 'text/markdown',
    sizeBytes: 184,
    updatedAt: new Date(Date.now() - 172800000).toISOString(),
    source: 'workspace',
    content: [
      '# Weekend Checklist',
      '',
      '- Backup important photos',
      '- Call family on Sunday evening',
      '- Buy coffee beans and fresh fruits',
      '- Organize Documents folder',
    ].join('\n'),
  },
];

export const DEFAULT_NOTES: AppNote[] = [
  {
    id: 'note-1',
    title: 'Welcome to Jervise Notes',
    body: 'Bolke ya type karke koi bhi note yahan save kar sakte ho. Try: "Ek note save karo ki shaam ko gym jaana hai".',
    updatedAt: new Date().toISOString(),
  },
];

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatTimeShort(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function formatDateShort(iso: string): string {
  try {
    const d = new Date(iso);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

export const SETTING_LABELS: Record<keyof DeviceSettings, string> = {
  wifi: 'Wi-Fi',
  bluetooth: 'Bluetooth',
  mobileData: 'Mobile Data',
  hotspot: 'Hotspot',
  airplaneMode: 'Airplane Mode',
  dnd: 'Do Not Disturb',
  flashlight: 'Flashlight',
  autoRotate: 'Auto Rotate',
  location: 'Location',
  brightness: 'Brightness',
  volume: 'Volume',
  batterySaver: 'Battery Saver',
  wakeLockEnabled: 'Keep Screen Awake',
  notificationsEnabled: 'Notifications',
};
