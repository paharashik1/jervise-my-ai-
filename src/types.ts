export type NavSection = 'chat' | 'device' | 'contacts' | 'plugins' | 'files' | 'settings';

export type ThemeMode = 'dark' | 'light';

export type LanguageMode = 'auto' | 'hi-IN' | 'bn-IN' | 'en-IN';

export type VoiceEngineMode = 'live' | 'tts';

export type VoiceState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking';

export interface VoicePersona {
  id: string;
  voiceName: string;
  name: string;
  styleLabel: string;
  tone: string;
  vibe: string;
  gender: string;
  bestFor: string;
  sampleLine: string;
  sampleLineBn?: string;
}

export interface ExecutedAction {
  id: string;
  tool: string;
  label: string;
  detail: string;
  scope: 'real' | 'hub';
  timestamp: string;
  ok: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actions?: ExecutedAction[];
  sources?: Array<{ url: string; title?: string }>;
  isVoice?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface DeviceSettings {
  wifi: boolean;
  bluetooth: boolean;
  mobileData: boolean;
  hotspot: boolean;
  airplaneMode: boolean;
  dnd: boolean;
  flashlight: boolean;
  autoRotate: boolean;
  location: boolean;
  brightness: number; // 15 - 100
  volume: number; // 0 - 100
  batterySaver: boolean;
  wakeLockEnabled: boolean;
  notificationsEnabled: boolean;
}

export interface DeviceApp {
  id: string;
  name: string;
  hindiAliases: string[];
  category: 'Communication' | 'Media' | 'Utilities' | 'Productivity';
  description: string;
  isOpen: boolean;
  lastOpened?: string;
  externalUrl?: string;
  builtinTool?: 'calculator' | 'notes' | 'timer' | 'camera' | 'files' | 'settings';
}

export type FileCategory = 'document' | 'image' | 'audio' | 'note' | 'other';

export interface ManagedFile {
  id: string;
  name: string;
  folder: string;
  category: FileCategory;
  mimeType: string;
  sizeBytes: number;
  updatedAt: string;
  content?: string; // text content for docs/notes
  dataUrl?: string; // blob/data URL for uploaded images/audio
  source: 'local-upload' | 'workspace';
}

export interface AppNote {
  id: string;
  title: string;
  body: string;
  updatedAt: string;
}

export interface AppTimer {
  id: string;
  label: string;
  durationSec: number;
  remainingSec: number;
  running: boolean;
  createdAt: string;
}

export interface BatteryTelemetry {
  level: number; // 0 - 100
  charging: boolean;
  chargingTime?: number;
  dischargingTime?: number;
  supported: boolean;
}

export type VoiceLockThreshold = 'relaxed' | 'balanced' | 'strict';

export interface VoiceProfile {
  label: string;
  bands: number[]; // 16 normalized log-energy spectral bands (100Hz - 4000Hz)
  pitchMean: number; // normalized vocal pitch proxy (Hz)
  centroidMean: number; // normalized spectral centroid (0..1)
  samples: number;
  createdAt: string;
}

export interface VisionImagePayload {
  data: string; // raw base64 without data: prefix
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
}

export interface AssistantPreferences {
  voiceId: string;
  language: LanguageMode;
  voiceEngine: VoiceEngineMode;
  autoSpeakReplies: boolean;
  bargeInSensitivity: number; // 1 (less sensitive) - 10 (very sensitive)
  wakeWordEnabled: boolean;
  wakeWords: string; // comma-separated custom phrases, default "hello jervise, jervise"
  voiceLockEnabled: boolean;
  voiceLockThreshold: VoiceLockThreshold;
  companionWebhookUrl: string;
  githubRepo: string; // owner/repo for GitHub auto-update checks
  autoCheckUpdates: boolean;
  theme: ThemeMode;
}

export interface ToolCallPayload {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export type MessageAppType = 'whatsapp' | 'sms' | 'telegram' | 'email';

export interface ContactEntry {
  id: string;
  name: string;
  phone: string;
  email?: string;
  relation?: string; // e.g., Mom, Dad, Bhai, Friend, Boss
  favorite?: boolean;
  source: 'device' | 'vcf' | 'manual';
  syncedAt: string;
}

export interface PendingAction {
  id: string;
  kind: 'call' | 'message';
  contactName: string;
  phone?: string;
  email?: string;
  relation?: string;
  app?: MessageAppType;
  messageType?: 'text' | 'voice';
  messageText?: string;
  note?: string;
  createdAt: string;
}

export type PluginKind = 'knowledge' | 'webhook' | 'api' | 'shortcut';

export type PluginCategory =
  | 'Productivity'
  | 'Automation'
  | 'Data & API'
  | 'Smart Home'
  | 'Custom';

export interface PluginEntry {
  id: string;
  name: string;
  description: string;
  kind: PluginKind;
  category: PluginCategory;
  enabled: boolean;
  endpointUrl?: string; // HTTPS/HTTP URL for webhook, api, or shortcut
  method?: 'GET' | 'POST';
  instructions?: string; // Synced directly into Jervise prompt context for knowledge/rules plugins
  samplePayload?: string; // Optional JSON body template for webhook/POST API
  lastSyncedAt?: string;
  lastRunStatus?: string;
  createdAt: string;
}
