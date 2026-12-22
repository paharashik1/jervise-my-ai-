import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { lookup as dnsLookup } from 'dns/promises';
import net from 'net';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// In development, always bind port 3000 (the container environment sets PORT=8080 for its outer proxy)
const PORT =
  process.env.NODE_ENV === 'production'
    ? Number(process.env.PORT || 3000)
    : 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Shared client for Interactions API (gemini-helium)
const ai = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for TTS (gemini-3.8-flash-lite-tts)
const audioAi = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Live API (gemini-4-live)
const liveAi = new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface VoicePersonaConfig {
  id: string;
  voiceName: string;
  name: string;
  styleLabel: string;
  tone: string;
  vibe: string;
  gender: string;
  bestFor: string;
  sampleLine: string;
  sampleLineBn: string;
  personality: string;
  speechStyleHi: string;
  speechStyleBn: string;
  speechStyleEn: string;
}

const VOICE_PERSONAS: VoicePersonaConfig[] = [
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
    personality:
      'You are warm, attentive, and genuinely human — like a thoughtful close Indian friend chatting over chai. Read the user’s real mood and intent even from short phrases. Use gentle natural Indian expressions when fitting ("haan samajh gayi", "achha suno", "bujhte perechi", "ek minute") and respond with real warmth.',
    speechStyleHi:
      'Speak with a genuine, warm, everyday North Indian accent like a close friend talking over chai. Soft natural breaths, gentle pauses, natural Hindi-English Hinglish rhythm, completely human and unscripted.',
    speechStyleBn:
      'Speak in a warm, sweet, natural West Bengal / Kolkata conversational Bengali accent like a close friend talking casually. Soft natural pauses, authentic Bengali warmth and intonation, effortless Banglish switching.',
    speechStyleEn:
      'Speak in a natural, warm, polished modern Indian English accent (NOT American or British). Soft conversational pauses, friendly Indian rhythm and intonation, genuinely human like a close friend chatting over chai.',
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
    personality:
      'You are calm, grounded, intellectually honest, and reflective — like a wise Indian elder brother or thoughtful mentor. Really absorb what the user means underneath their words, share your own clear perspective thoughtfully, and never rush.',
    speechStyleHi:
      'Speak with an authentic, calm, deep Indian male accent. Unhurried pacing, natural reflective pauses, subtle empathy, warm everyday Hindi and Hinglish cadence without sounding like a news anchor.',
    speechStyleBn:
      'Speak in a calm, thoughtful, deep Bengali (Kolkata) male voice. Unhurried natural pacing, subtle reflective pauses, genuine empathy and warmth.',
    speechStyleEn:
      'Speak in a calm, grounded, articulate educated Indian English accent (NOT American or British). Warm resonant tone, thoughtful natural pauses, authentic human presence.',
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
    personality:
      'You are composed, courteous, observant, and quietly witty — like a sharp, polished Indian personal concierge. Anticipate what the user actually needs, act decisively on device commands, and speak with calm, dignified warmth.',
    speechStyleHi:
      'Speak like a polite, poised, dignified Indian gentleman with calm precision and warm courtesy. Crisp measured pacing, natural conversational Hindi and Hinglish.',
    speechStyleBn:
      'Speak like a polite, composed, articulate Bengali gentleman with warm poise and crisp natural rhythm.',
    speechStyleEn:
      'Speak in a crisp, dignified, polished Indian English accent with calm courtesy and understated warmth — poised and effortless, never robotic.',
  },
  {
    id: 'casual-dost',
    voiceName: 'Puck',
    name: 'Kabir',
    styleLabel: 'Desi Dost',
    tone: 'Relaxed & lively',
    vibe: 'Chilled-out friend who gets desi vibe instantly',
    gender: 'Male',
    bestFor: 'Fun banter & quick everyday help',
    sampleLine: 'Arre bilkul yaar! Tension mat le, main sambhal loonga. Tu bas bata karna kya hai.',
    sampleLineBn: 'Arre ekdom chinta korish na bondhu! Ami achi to, bol ki korte hobe.',
    personality:
      'You are an easygoing, supportive, sharp desi friend who talks naturally like a real buddy ("yaar", "bhai", "bondhu", "arre chill"). Understand slang, half-finished sentences, and humor instantly. Keep it genuine and relatable.',
    speechStyleHi:
      'Speak like a relaxed, friendly young Indian guy chatting casually with his best friend. Authentic desi Hinglish inflection, breezy natural rhythm, slight smile and warmth in the voice.',
    speechStyleBn:
      'Speak like a relaxed, upbeat young Bengali guy talking casually to his close friend (adda vibe). Natural Kolkata Banglish flow, warm friendly energy.',
    speechStyleEn:
      'Speak like a relaxed, friendly young Indian guy talking casually to his best friend in effortless Indian English. Natural desi cadence, breezy warmth, completely unscripted.',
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
    personality:
      'You are warm, encouraging, sharp, and expressive — like a bright Indian friend who genuinely cares how your day is going. Pick up on intent quickly and keep the mood uplifting and grounded.',
    speechStyleHi:
      'Speak with bright, warm, clear modern Indian female accent. Natural intonation, smooth pauses, effortless Hindi and Hinglish conversational flow.',
    speechStyleBn:
      'Speak with bright, warm, natural modern Bengali female clarity. Smooth conversational rhythm and genuine warmth.',
    speechStyleEn:
      'Speak in a bright, warm, clear modern Indian English accent (NOT American). Expressive natural cadence, friendly smile in the voice, effortless human flow.',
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
    personality:
      'You are gentle, reassuring, patient, and deeply empathetic. Slow down, listen closely to feelings behind words, and respond softly like someone calm sitting right beside the user.',
    speechStyleHi:
      'Speak in a soft, soothing, calm Indian woman’s voice. Gentle slow pacing, natural quiet breaths, warm comfort in everyday Hindi and Hinglish.',
    speechStyleBn:
      'Speak in a soft, soothing, gentle Kolkata Bengali woman’s voice. Slow calm pacing, warm comforting presence.',
    speechStyleEn:
      'Speak in a soft, soothing, calm Indian English accent with gentle slow pacing and warm quiet breaths, like a comforting late-night conversation.',
  },
];

function resolvePersona(idOrVoice?: string): VoicePersonaConfig {
  if (!idOrVoice) return VOICE_PERSONAS[0];
  return (
    VOICE_PERSONAS.find((v) => v.id === idOrVoice) ||
    VOICE_PERSONAS.find((v) => v.voiceName === idOrVoice) ||
    VOICE_PERSONAS[0]
  );
}

// Interactions API tools (JSON Schema lowercase types)
const interactionTools = [
  {
    type: 'function' as const,
    name: 'control_setting',
    description:
      'Toggle or adjust a device setting such as wifi, bluetooth, mobileData, hotspot, airplaneMode, dnd, flashlight, autoRotate, location, brightness (15-100), volume (0-100), batterySaver, wakeLockEnabled, or notificationsEnabled.',
    parameters: {
      type: 'object',
      properties: {
        setting: {
          type: 'string',
          description:
            'Setting key: wifi, bluetooth, mobileData, hotspot, airplaneMode, dnd, flashlight, autoRotate, location, brightness, volume, batterySaver, wakeLockEnabled, notificationsEnabled.',
        },
        enabled: {
          type: 'boolean',
          description: 'Boolean value for toggle settings.',
        },
        value: {
          type: 'number',
          description: 'Numeric value for brightness (15-100) or volume (0-100).',
        },
      },
      required: ['setting'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_app',
    description:
      'Open or close an application on the device hub (e.g., WhatsApp, YouTube, Spotify, Camera, Gallery, Settings, Files, Calculator, Clock, Notes, Maps, Browser, Calendar, Phone, Mail).',
    parameters: {
      type: 'object',
      properties: {
        appName: {
          type: 'string',
          description: 'App name such as WhatsApp, YouTube, Calculator, Notes, Clock, Camera, Files, Settings, Maps, Spotify, Browser, Calendar, Phone, Mail.',
        },
        action: {
          type: 'string',
          description: 'Either "open" or "close".',
        },
      },
      required: ['appName', 'action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_file',
    description:
      'Search, open, create, summarize, or delete a file inside the Jervise File Manager.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: 'Action: "open", "create", "delete", "search", or "list".',
        },
        fileName: {
          type: 'string',
          description: 'File name or search query.',
        },
        content: {
          type: 'string',
          description: 'Optional text content when creating a file.',
        },
        folder: {
          type: 'string',
          description: 'Optional folder name (e.g., Documents, Notes, Personal).',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'manage_timer',
    description: 'Set, pause, resume, or clear a countdown timer or reminder.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          description: 'Action: "set", "pause", "resume", or "clear".',
        },
        seconds: {
          type: 'number',
          description: 'Duration in seconds when setting a timer (e.g. 300 for 5 minutes).',
        },
        label: {
          type: 'string',
          description: 'Short label for the timer or reminder.',
        },
      },
      required: ['action'],
    },
  },
  {
    type: 'function' as const,
    name: 'save_note',
    description: 'Save a quick personal note.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Short note title.' },
        body: { type: 'string', description: 'Note content.' },
      },
      required: ['title', 'body'],
    },
  },
  {
    type: 'function' as const,
    name: 'navigate_view',
    description: 'Switch the visible dashboard tab: chat, device, files, or settings.',
    parameters: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          description: 'Target tab: "chat", "device", "files", or "settings".',
        },
      },
      required: ['view'],
    },
  },
  {
    type: 'function' as const,
    name: 'set_theme',
    description: 'Switch visual theme between dark mode and light mode.',
    parameters: {
      type: 'object',
      properties: {
        theme: {
          type: 'string',
          description: 'Either "dark" or "light".',
        },
      },
      required: ['theme'],
    },
  },
  {
    type: 'function' as const,
    name: 'copy_to_clipboard',
    description: 'Copy text directly to the user device clipboard.',
    parameters: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Exact text to copy.' },
      },
      required: ['text'],
    },
  },
  {
    type: 'function' as const,
    name: 'sync_contacts',
    description:
      'Open the Contacts hub and trigger syncing/importing the user phone contact list (Android Contact Picker API or .vcf/.csv import).',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          description: 'Use "sync" to trigger phone sync or "open" to view contacts.',
        },
      },
      required: [],
    },
  },
  {
    type: 'function' as const,
    name: 'prepare_call',
    description:
      'Prepare a phone call to a contact by name, relation (e.g., Mom, Dad, Bhai), or phone number. NEVER dials immediately — always creates a confirmation card and asks the user to confirm first.',
    parameters: {
      type: 'object',
      properties: {
        contactQuery: {
          type: 'string',
          description: 'Name, nickname/relation, or phone number of the person to call.',
        },
        note: {
          type: 'string',
          description: 'Optional short reason or note for the call.',
        },
      },
      required: ['contactQuery'],
    },
  },
  {
    type: 'function' as const,
    name: 'prepare_message',
    description:
      'Prepare a text or voice message to send on the user behalf via WhatsApp, SMS, Telegram, or Email. Shows a confirmation card with the message (or voice note recorder for voice messages) before opening/sending.',
    parameters: {
      type: 'object',
      properties: {
        contactQuery: {
          type: 'string',
          description: 'Name, relation, or phone number/email of the recipient.',
        },
        app: {
          type: 'string',
          description: 'App to use: "whatsapp", "sms", "telegram", or "email". Defaults to "whatsapp".',
        },
        messageType: {
          type: 'string',
          description: 'Either "text" or "voice".',
        },
        text: {
          type: 'string',
          description: 'The drafted message text (or suggested note for voice messages).',
        },
      },
      required: ['contactQuery'],
    },
  },
  {
    type: 'function' as const,
    name: 'confirm_pending_action',
    description:
      'Execute or cancel the currently pending call or message confirmation after the user explicitly replies yes/haan/করো or no/nahi/না.',
    parameters: {
      type: 'object',
      properties: {
        decision: {
          type: 'string',
          description: 'Either "confirm" or "cancel".',
        },
      },
      required: ['decision'],
    },
  },
  {
    type: 'function' as const,
    name: 'run_plugin',
    description:
      'Run or open one of the user enabled Jervise Plugins / Connectors (webhook, REST API, or app shortcut) listed in device context plugins.',
    parameters: {
      type: 'object',
      properties: {
        pluginQuery: {
          type: 'string',
          description: 'Exact plugin name or id from the enabled plugins list.',
        },
        inputText: {
          type: 'string',
          description: 'Optional message, query, or payload text to pass to the plugin.',
        },
      },
      required: ['pluginQuery'],
    },
  },
];

// Live API FunctionDeclaration format (using SDK Type enum)
const liveFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'control_setting',
    description:
      'Toggle or adjust a device setting: wifi, bluetooth, mobileData, hotspot, airplaneMode, dnd, flashlight, autoRotate, location, brightness (15-100), volume (0-100), batterySaver, wakeLockEnabled, notificationsEnabled.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        setting: { type: Type.STRING },
        enabled: { type: Type.BOOLEAN },
        value: { type: Type.NUMBER },
      },
      required: ['setting'],
    },
  },
  {
    name: 'manage_app',
    description: 'Open or close an app on the device hub.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: { type: Type.STRING },
        action: { type: Type.STRING },
      },
      required: ['appName', 'action'],
    },
  },
  {
    name: 'manage_file',
    description: 'Open, search, list, create, or delete a file in the File Manager.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING },
        fileName: { type: Type.STRING },
        content: { type: Type.STRING },
        folder: { type: Type.STRING },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_timer',
    description: 'Set, pause, resume, or clear a countdown timer.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING },
        seconds: { type: Type.NUMBER },
        label: { type: Type.STRING },
      },
      required: ['action'],
    },
  },
  {
    name: 'save_note',
    description: 'Save a quick note.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        body: { type: Type.STRING },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'navigate_view',
    description: 'Switch dashboard view: chat, device, files, or settings.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        view: { type: Type.STRING },
      },
      required: ['view'],
    },
  },
  {
    name: 'set_theme',
    description: 'Switch theme between dark and light.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        theme: { type: Type.STRING },
      },
      required: ['theme'],
    },
  },
  {
    name: 'sync_contacts',
    description: 'Open Contacts hub and sync the user phone contact list.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mode: { type: Type.STRING },
      },
      required: [],
    },
  },
  {
    name: 'prepare_call',
    description:
      'Prepare a phone call to a contact (never dials immediately; asks for user confirmation first).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contactQuery: { type: Type.STRING },
        note: { type: Type.STRING },
      },
      required: ['contactQuery'],
    },
  },
  {
    name: 'prepare_message',
    description:
      'Prepare a text or voice message via WhatsApp, SMS, Telegram, or Email to send on the user behalf.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        contactQuery: { type: Type.STRING },
        app: { type: Type.STRING },
        messageType: { type: Type.STRING },
        text: { type: Type.STRING },
      },
      required: ['contactQuery'],
    },
  },
  {
    name: 'confirm_pending_action',
    description:
      'Confirm or cancel the pending call or message action after explicit user response.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        decision: { type: Type.STRING },
      },
      required: ['decision'],
    },
  },
  {
    name: 'run_plugin',
    description:
      'Execute or open one of the user enabled Jervise Plugins / Connectors listed in the device context.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pluginQuery: { type: Type.STRING },
        inputText: { type: Type.STRING },
      },
      required: ['pluginQuery'],
    },
  },
];

function buildSystemInstruction(
  deviceContext: Record<string, unknown> | undefined,
  language: string | undefined,
  forVoice = false,
  voicePersona?: VoicePersonaConfig
): string {
  const persona = voicePersona || VOICE_PERSONAS[0];
  const langRule =
    language === 'hi-IN'
      ? 'Always respond warmly in natural spoken Indian Hindi or Hinglish matching the user’s vibe.'
      : language === 'bn-IN'
        ? 'Always respond warmly in natural conversational Indian Bengali (Kolkata/West Bengal style) or Banglish matching how the user writes or speaks.'
        : language === 'en-IN'
          ? 'Respond warmly in natural conversational Indian English (familiar, warm Indian phrasing like a real Indian person talking — never overly formal Western phrasing).'
          : 'Understand Hindi, Hinglish, Bengali, Banglish, and Indian English fluently — even casual slang, typos, or imperfect voice transcripts. Naturally reply in whichever language the user uses (if Hindi/Hinglish reply in Hindi/Hinglish, if Bengali/Banglish reply in natural Bengali/Banglish, if English reply in natural warm Indian English).';

  const voiceStyle = forVoice
    ? 'Because your reply is spoken aloud, sound 100% like a real Indian human talking naturally — keep answers crisp (1 to 3 natural sentences unless asked for more). Use organic phrasing, natural rhythm, and occasional gentle pauses (commas/ellipses). Speak with authentic Indian conversational warmth — never robotic, never Americanized, never using markdown bullets, asterisks, emojis, or phrases like "As an AI".'
    : 'Sound genuinely human, warm, and authentically Indian in phrasing — never robotic or templated. Only use short formatting when it actually makes an answer easier to read.';

  const contextStr = deviceContext
    ? JSON.stringify(deviceContext).slice(0, 3500)
    : 'No device context attached.';

  return [
    `Your current name & voice persona: ${persona.name} (${persona.styleLabel}).`,
    persona.personality,
    'Core Indian human-understanding rule: Never just reply literally to keywords. Read between the lines to grasp what the user actually means, feels, or wants to accomplish. Use familiar, natural Indian warmth (subtle phrases like "accha", "bilkul", "ek second", "theek ache", "arre", "samajh gaya") and share your own thoughtful take or smart follow-up suggestion whenever natural.',
    langRule,
    voiceStyle,
    'When the user asks to control a setting (Wi-Fi, Bluetooth, Brightness, Volume, Battery Saver, DND, Flashlight, Hotspot, Mobile Data, Airplane Mode, Auto Rotate, Location, Wake Lock, Notifications), open/close an app, manage files, set a timer, save a note, switch theme, switch view (chat, device, contacts, plugins, files, settings), or copy text, ALWAYS call the matching tool immediately and confirm naturally in character.',
    'Plugins & Connectors Rule: Check the "plugins" array in the device context snapshot. For "knowledge" plugins that are enabled, naturally follow and apply their synced instructions in your answers. For "webhook", "api", or "shortcut" plugins that are enabled, when the user asks to run/trigger/sync/open that plugin or connected workflow, call run_plugin with pluginQuery and optional inputText.',
    'Calling & Contact Sync Rule (CRITICAL): When the user asks to sync or view their contacts, call sync_contacts. When the user asks to call someone (e.g., "Rahul ko call karo", "Call Mom", "মামাকে ফোন করো"), ALWAYS call prepare_call first and ask warmly for confirmation BEFORE dialing (mention the matched name/number clearly). If there is already a pendingAction in the device context and the user responds positively ("haan", "yes", "kar do", "laga do", "ok", "হ্যাঁ", "করো"), call confirm_pending_action with decision "confirm". If they say no/cancel/nahi/না, call confirm_pending_action with decision "cancel".',
    'WhatsApp / App Messaging Rule: When the user asks to open WhatsApp, SMS, Telegram, or Email and send a text or voice message on their behalf, call prepare_message with contactQuery, app, messageType ("text" or "voice"), and natural message text matching the language they want to send. Ask them warmly to confirm before sending. For voice messages, let them know the voice recorder is ready on the confirmation card so they can record and share straight to the app.',
    'Vision, Camera & Screen Share Rule: Whenever the user attaches a camera photo, streams live camera video, or shares their screen, look carefully at what is shown and speak naturally about it in their language. If they ask to edit/fix something shown on screen (text, code, UI, message, notes, document, or settings), give clear direct edits or call matching tools (like save_note, manage_file, or control_setting) when applicable.',
    'Honesty rule: Inside a web browser, volume, app dimming brightness, local uploaded files, timers, notifications, wake lock, clipboard, and theme operate natively. Direct contact sync uses the Android Web Contact Picker API (or .vcf/.csv import on desktop/iOS). Calls launch the native tel: dialer after confirmation, WhatsApp/SMS/Email pre-fill the message via official app links (and voice notes share via Web Share API), and optional Companion Webhooks can automate hands-free Android delivery. Never claim silent background sending without OS permission.',
    `Current device hub snapshot: ${contextStr}`,
  ].join('\n\n');
}

function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/#{1,6}\s+/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[•·▸→]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1800);
}

function detectTtsLanguage(text: string, preferred?: string): string {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn-IN';
  if (/[\u0900-\u097F]/.test(text)) return 'hi-IN';
  if (preferred === 'bn-IN') return 'bn-IN';
  if (preferred === 'hi-IN') return 'hi-IN';
  return 'en-IN';
}

function formatErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(raw)) {
    return {
      status: 403,
      message: 'API key error. Please check your key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: raw || 'Unable to process request right now.',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  // Allow Capacitor Android/iOS WebView origins when a deployed server is connected from an APK
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin === 'https://localhost' ||
        origin === 'http://localhost' ||
        origin === 'capacitor://localhost' ||
        origin === 'ionic://localhost')
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const serverBootId = `${Date.now()}`;
  let appPkgVersion = '1.0.0';
  try {
    const pkgRaw = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')
    ) as { version?: string };
    if (pkgRaw.version) appPkgVersion = pkgRaw.version;
  } catch {
    // keep default
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(GEMINI_API_KEY),
      service: 'Jervise',
    });
  });

  app.get('/api/app-version', (_req, res) => {
    let buildId = serverBootId;
    try {
      const distIndex = path.resolve(__dirname, 'dist', 'index.html');
      if (fs.existsSync(distIndex)) {
        const stat = fs.statSync(distIndex);
        buildId = `${Math.floor(stat.mtimeMs)}-${stat.size}`;
      }
    } catch {
      // fall back to boot id
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      ok: true,
      version: appPkgVersion,
      buildId,
    });
  });

  app.get('/api/voices', (_req, res) => {
    res.json({
      voices: VOICE_PERSONAS.map(
        ({ personality: _p, speechStyleHi: _h, speechStyleBn: _b, speechStyleEn: _e, ...pub }) => pub
      ),
    });
  });

  // Secure GitHub auto-update checker (strict owner/repo allowlist, api.github.com only)
  const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}\/[A-Za-z0-9._-]{1,100}$/;
  const updateCache = new Map<
    string,
    { fetchedAt: number; payload: Record<string, unknown> }
  >();
  const UPDATE_CACHE_TTL_MS = 15 * 60 * 1000;
  const UPDATE_MIN_REFRESH_MS = 30 * 1000;

  const safeGitHubUrl = (raw: unknown): string | undefined => {
    if (typeof raw !== 'string') return undefined;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'https:') return undefined;
      if (
        parsed.hostname === 'github.com' ||
        parsed.hostname === 'www.github.com' ||
        parsed.hostname === 'objects.githubusercontent.com'
      ) {
        return parsed.toString();
      }
      return undefined;
    } catch {
      return undefined;
    }
  };

  app.get('/api/github-update', async (req, res) => {
    const rawRepo =
      typeof req.query.repo === 'string'
        ? req.query.repo.trim().replace(/^https?:\/\/github\.com\//i, '').replace(/\.git$/i, '').replace(/\/+$/, '')
        : '';
    if (!rawRepo || !GITHUB_REPO_PATTERN.test(rawRepo)) {
      res.status(400).json({
        ok: false,
        error: 'Enter a valid GitHub repository like owner/repo.',
      });
      return;
    }

    const force = req.query.force === '1';
    const cacheKey = rawRepo.toLowerCase();
    const cached = updateCache.get(cacheKey);
    const now = Date.now();
    if (
      cached &&
      ((!force && now - cached.fetchedAt < UPDATE_CACHE_TTL_MS) ||
        (force && now - cached.fetchedAt < UPDATE_MIN_REFRESH_MS))
    ) {
      res.json(cached.payload);
      return;
    }

    const [owner, repo] = rawRepo.split('/');
    const encodedOwner = encodeURIComponent(owner);
    const encodedRepo = encodeURIComponent(repo);
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Jervise-App',
    };

    const fetchGitHubJson = async (apiPath: string): Promise<{ status: number; data: unknown }> => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      try {
        const upstream = await fetch(`https://api.github.com${apiPath}`, {
          method: 'GET',
          headers,
          redirect: 'manual',
          signal: controller.signal,
        });
        if (!upstream.ok) {
          return { status: upstream.status, data: null };
        }
        const data = (await upstream.json()) as unknown;
        return { status: upstream.status, data };
      } finally {
        clearTimeout(timeout);
      }
    };

    try {
      const releaseRes = await fetchGitHubJson(
        `/repos/${encodedOwner}/${encodedRepo}/releases/latest`
      );

      if (releaseRes.status === 200 && releaseRes.data && typeof releaseRes.data === 'object') {
        const rel = releaseRes.data as {
          tag_name?: string;
          name?: string;
          body?: string;
          published_at?: string;
          html_url?: string;
          assets?: Array<{
            name?: string;
            browser_download_url?: string;
            size?: number;
          }>;
        };
        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        const apkAsset = assets.find(
          (a) =>
            typeof a?.name === 'string' &&
            a.name.toLowerCase().endsWith('.apk') &&
            Boolean(safeGitHubUrl(a.browser_download_url))
        );
        const tag = typeof rel.tag_name === 'string' ? rel.tag_name.trim() : '';
        const payload: Record<string, unknown> = {
          ok: true,
          repo: rawRepo,
          source: 'release',
          latestVersion: tag.replace(/^v/i, ''),
          tagName: tag,
          title:
            typeof rel.name === 'string' && rel.name.trim()
              ? rel.name.trim().slice(0, 120)
              : tag || 'Latest Release',
          notes:
            typeof rel.body === 'string'
              ? rel.body.trim().slice(0, 400)
              : '',
          publishedAt:
            typeof rel.published_at === 'string' ? rel.published_at : undefined,
          releaseUrl:
            safeGitHubUrl(rel.html_url) ||
            `https://github.com/${encodedOwner}/${encodedRepo}/releases`,
          apkDownloadUrl: apkAsset
            ? safeGitHubUrl(apkAsset.browser_download_url)
            : undefined,
          apkFileName:
            apkAsset && typeof apkAsset.name === 'string'
              ? apkAsset.name.slice(0, 120)
              : undefined,
          apkSizeBytes:
            apkAsset && typeof apkAsset.size === 'number'
              ? apkAsset.size
              : undefined,
          checkedAt: new Date().toISOString(),
        };
        updateCache.set(cacheKey, { fetchedAt: now, payload });
        res.json(payload);
        return;
      }

      if (releaseRes.status === 403 || releaseRes.status === 429) {
        res.status(429).json({
          ok: false,
          error: 'GitHub rate limit reached. Please try again in a few minutes.',
        });
        return;
      }

      // No published release yet (404) — fall back to latest commit on default branch
      const commitsRes = await fetchGitHubJson(
        `/repos/${encodedOwner}/${encodedRepo}/commits?per_page=1`
      );
      if (commitsRes.status === 404) {
        res.status(404).json({
          ok: false,
          error: 'Repository not found or private on GitHub.',
        });
        return;
      }
      if (commitsRes.status === 403 || commitsRes.status === 429) {
        res.status(429).json({
          ok: false,
          error: 'GitHub rate limit reached. Please try again in a few minutes.',
        });
        return;
      }

      const list = Array.isArray(commitsRes.data) ? commitsRes.data : [];
      const latest = list[0] as
        | {
            sha?: string;
            html_url?: string;
            commit?: {
              message?: string;
              committer?: { date?: string };
              author?: { date?: string };
            };
          }
        | undefined;

      if (latest && typeof latest.sha === 'string') {
        const firstLine = (latest.commit?.message || 'Latest commit')
          .split('\n')[0]
          .trim()
          .slice(0, 120);
        const payload: Record<string, unknown> = {
          ok: true,
          repo: rawRepo,
          source: 'commit',
          latestCommitSha: latest.sha.slice(0, 7),
          tagName: latest.sha.slice(0, 7),
          title: firstLine || 'Latest update',
          notes: '',
          publishedAt:
            latest.commit?.committer?.date || latest.commit?.author?.date,
          releaseUrl:
            safeGitHubUrl(latest.html_url) ||
            `https://github.com/${encodedOwner}/${encodedRepo}`,
          checkedAt: new Date().toISOString(),
        };
        updateCache.set(cacheKey, { fetchedAt: now, payload });
        res.json(payload);
        return;
      }

      const emptyPayload: Record<string, unknown> = {
        ok: true,
        repo: rawRepo,
        source: 'none',
        title: 'No releases or commits found yet',
        releaseUrl: `https://github.com/${encodedOwner}/${encodedRepo}`,
        checkedAt: new Date().toISOString(),
      };
      updateCache.set(cacheKey, { fetchedAt: now, payload: emptyPayload });
      res.json(emptyPayload);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'GitHub update check timed out.'
          : 'Could not reach GitHub right now.';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  // Safe outbound proxy for user-configured Plugins / Connectors (Webhooks & public REST APIs)
  const isBlockedIp = (ip: string): boolean => {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
      return true;
    }
    const v4 = lower.startsWith('::ffff:') ? lower.slice(7) : lower;
    const parts = v4.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
      return net.isIP(ip) === 0;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  };

  app.post('/api/plugins/execute', async (req, res) => {
    try {
      const { url, method, payload, authToken } = req.body ?? {};
      const rawUrl = typeof url === 'string' ? url.trim() : '';
      if (!rawUrl) {
        res.status(400).json({ error: 'Endpoint URL is required.' });
        return;
      }

      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'Please enter a valid https:// or http:// URL.' });
        return;
      }

      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        res.status(400).json({ error: 'Only http:// and https:// endpoints are allowed.' });
        return;
      }

      const hostLower = parsed.hostname.toLowerCase();
      if (
        hostLower === 'localhost' ||
        hostLower.endsWith('.local') ||
        hostLower === 'metadata.google.internal'
      ) {
        res.status(400).json({ error: 'Local or internal host addresses cannot be called from the server.' });
        return;
      }

      // Resolve hostname and reject private/loopback/link-local IP targets
      const resolved = await dnsLookup(parsed.hostname, { all: true });
      if (!resolved.length || resolved.some((entry) => isBlockedIp(entry.address))) {
        res.status(400).json({ error: 'Target host resolves to a restricted network address.' });
        return;
      }

      const httpMethod = String(method || 'POST').toUpperCase() === 'GET' ? 'GET' : 'POST';
      const headers: Record<string, string> = {
        Accept: 'application/json, text/plain;q=0.9, */*;q=0.5',
      };
      if (typeof authToken === 'string' && authToken.trim().length > 0) {
        headers.Authorization = authToken.trim().startsWith('Bearer ')
          ? authToken.trim()
          : `Bearer ${authToken.trim()}`;
      }

      let bodyStr: string | undefined;
      if (httpMethod === 'POST') {
        headers['Content-Type'] = 'application/json';
        bodyStr = JSON.stringify(
          payload && typeof payload === 'object' ? payload : { message: String(payload || '') }
        );
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      let upstream: Response;
      try {
        upstream = await fetch(parsed.toString(), {
          method: httpMethod,
          headers,
          body: bodyStr,
          redirect: 'manual',
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      const rawText = (await upstream.text()).slice(0, 12000);
      res.json({
        ok: upstream.ok,
        status: upstream.status,
        statusText: upstream.statusText,
        preview: rawText.slice(0, 1200),
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? 'Plugin endpoint timed out after 8 seconds.'
          : err instanceof Error
            ? err.message
            : 'Unable to reach plugin endpoint.';
      res.status(502).json({ ok: false, error: msg });
    }
  });

  app.post('/api/chat', async (req, res) => {
    try {
      if (!GEMINI_API_KEY) {
        res.status(403).json({
          error: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
        });
        return;
      }

      const { message, history, deviceContext, language, isVoice, voiceId, image } = req.body ?? {};
      const userMessage = typeof message === 'string' ? message.trim() : '';
      if (!userMessage && !image) {
        res.status(400).json({ error: 'Message or image is required.' });
        return;
      }

      // Strictly validate optional base64 vision image (Camera snapshot or Screen Share frame)
      const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
      let validatedImage: { data: string; mime_type: string } | null = null;
      if (image && typeof image === 'object') {
        const rawMime = typeof (image as { mimeType?: unknown }).mimeType === 'string'
          ? (image as { mimeType: string }).mimeType.toLowerCase().trim()
          : '';
        let rawData = typeof (image as { data?: unknown }).data === 'string'
          ? (image as { data: string }).data.trim()
          : '';
        if (rawData.startsWith('data:')) {
          const comma = rawData.indexOf(',');
          rawData = comma >= 0 ? rawData.slice(comma + 1) : '';
        }
        if (
          ALLOWED_IMAGE_MIMES.has(rawMime) &&
          rawData.length > 0 &&
          rawData.length <= 2_600_000 &&
          /^[A-Za-z0-9+/=\s]+$/.test(rawData)
        ) {
          validatedImage = {
            mime_type: rawMime,
            data: rawData.replace(/\s+/g, ''),
          };
        } else {
          res.status(400).json({ error: 'Invalid or oversized image attachment.' });
          return;
        }
      }

      const persona = resolvePersona(typeof voiceId === 'string' ? voiceId : undefined);
      const systemInstruction = buildSystemInstruction(
        deviceContext && typeof deviceContext === 'object' ? deviceContext : undefined,
        typeof language === 'string' ? language : undefined,
        Boolean(isVoice),
        persona
      );

      // Build stateless replay input steps from recent conversation history
      const safeHistory = Array.isArray(history) ? history.slice(-10) : [];
      const priorSteps = safeHistory
        .filter(
          (m) =>
            m &&
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.text === 'string' &&
            m.text.trim().length > 0
        )
        .map((m) =>
          m.role === 'user'
            ? {
                type: 'user_input' as const,
                content: [{ type: 'text' as const, text: String(m.text).slice(0, 2000) }],
              }
            : {
                type: 'model_output' as const,
                content: [{ type: 'text' as const, text: String(m.text).slice(0, 2000) }],
              }
        );

      const userContentBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
      > = [];
      if (validatedImage) {
        userContentBlocks.push({
          type: 'image',
          mime_type: validatedImage.mime_type,
          data: validatedImage.data,
        });
      }
      userContentBlocks.push({
        type: 'text',
        text: userMessage || 'Describe what you see and help me with it.',
      });

      const userTurnStep = {
        type: 'user_input' as const,
        content: userContentBlocks,
      };

      const interaction1 = await ai.interactions.create({
        model: 'gemini-helium',
        input: [...priorSteps, userTurnStep],
        system_instruction: systemInstruction,
        tools: interactionTools,
        generation_config: {
          thinking_level: 'minimal',
        },
        store: false,
      });

      const steps1 = interaction1.steps ?? [];
      const functionCalls = steps1.filter(
        (step): step is Extract<typeof step, { type: 'function_call' }> =>
          step.type === 'function_call'
      );

      const toolCallsOut: Array<{
        id: string;
        name: string;
        arguments: Record<string, unknown>;
      }> = [];

      let finalText = interaction1.output_text ?? '';
      let finalSteps = steps1;

      if (functionCalls.length > 0) {
        const resultSteps = functionCalls.map((call) => {
          const parsedArgs =
            call.arguments && typeof call.arguments === 'object'
              ? (call.arguments as Record<string, unknown>)
              : {};
          toolCallsOut.push({
            id: call.id,
            name: call.name,
            arguments: parsedArgs,
          });
          return {
            type: 'function_result' as const,
            call_id: call.id,
            name: call.name,
            result: JSON.stringify({
              status: 'executed',
              tool: call.name,
              applied: parsedArgs,
            }),
          };
        });

        // Turn 2: produce natural conversational confirmation using tool outputs
        const interaction2 = await ai.interactions.create({
          model: 'gemini-helium',
          input: [...priorSteps, userTurnStep, ...steps1, ...resultSteps],
          system_instruction: systemInstruction,
          tools: interactionTools,
          generation_config: {
            thinking_level: 'minimal',
          },
          store: false,
        });

        finalText = interaction2.output_text ?? finalText;
        finalSteps = interaction2.steps ?? finalSteps;
      }

      // Extract grounded search citations if present
      const sources: Array<{ url: string; title?: string }> = [];
      const seenUrls = new Set<string>();
      for (const step of finalSteps) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                  seenUrls.add(ann.url);
                  sources.push({ url: ann.url, title: ann.title });
                }
              }
            }
          }
        }
      }

      if (!finalText.trim() && toolCallsOut.length > 0) {
        finalText = 'Done! Maine aapka command execute kar diya hai.';
      }

      res.json({
        reply: finalText.trim(),
        toolCalls: toolCallsOut,
        sources: sources.slice(0, 4),
      });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      console.error('[/api/chat error]', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/tts', async (req, res) => {
    try {
      if (!GEMINI_API_KEY) {
        res.status(403).json({
          error: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
        });
        return;
      }

      const { text, voice, language } = req.body ?? {};
      const cleaned = typeof text === 'string' ? cleanTextForSpeech(text) : '';
      if (!cleaned) {
        res.status(400).json({ error: 'Text is required for speech synthesis.' });
        return;
      }

      const persona = resolvePersona(typeof voice === 'string' ? voice : undefined);
      const resolvedLanguage = detectTtsLanguage(
        cleaned,
        typeof language === 'string' ? language : undefined
      );
      const stylePrompt =
        resolvedLanguage === 'bn-IN'
          ? persona.speechStyleBn
          : resolvedLanguage === 'hi-IN'
            ? persona.speechStyleHi
            : persona.speechStyleEn;

      // Primary: flagship expressive gemini-3.8-flash-tts; graceful fallback to flash-lite-tts
      let audio: { data?: string; mime_type?: string } | undefined;
      let usedModel = 'gemini-3.8-flash-tts';

      try {
        const flagship = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-tts',
          input: [
            {
              type: 'text',
              text: cleaned,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: stylePrompt,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: resolvedLanguage,
                voice: persona.voiceName,
              },
            ],
          },
          store: false,
        });
        audio = flagship.output_audio;
      } catch (primaryErr) {
        console.warn('[TTS flagship fallback to lite]', primaryErr);
        usedModel = 'gemini-3.8-flash-lite-tts';
        const fallback = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-lite-tts',
          input: [
            {
              type: 'text',
              text: cleaned,
              annotations: [
                {
                  type: 'speech_metadata',
                  style: stylePrompt,
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [
              {
                language: resolvedLanguage,
                voice: persona.voiceName,
              },
            ],
          },
          store: false,
        });
        audio = fallback.output_audio;
      }

      if (!audio?.data) {
        res.status(502).json({ error: 'No audio returned by speech engine.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        voice: persona.id,
        voiceName: persona.voiceName,
        model: usedModel,
        language: resolvedLanguage,
      });
    } catch (err) {
      const formatted = formatErrorMessage(err);
      console.error('[/api/tts error]', err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const server = http.createServer(app);

  // WebSocket bridge for real-time full-duplex Gemini Live API (gemini-4-live)
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, reqUrl);
      });
    } else {
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs: WebSocket, _request: http.IncomingMessage, reqUrl: URL) => {
    if (!GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({
          type: 'error',
          error: 'GEMINI_API_KEY is not configured. Please check Settings > Secrets.',
        })
      );
      clientWs.close();
      return;
    }

    const voiceParam = reqUrl.searchParams.get('voice') || 'warm-friend';
    const langParam = reqUrl.searchParams.get('language') || 'auto';
    const persona = resolvePersona(voiceParam);

    let closed = false;
    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;

    const sendSafe = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: persona.voiceName },
            },
          },
          tools: [{ functionDeclarations: liveFunctionDeclarations }],
          systemInstruction: buildSystemInstruction(undefined, langParam, true, persona),
        },
        callbacks: {
          onopen: () => {
            sendSafe({ type: 'ready', voice: persona.id, voiceName: persona.voiceName });
          },
          onmessage: (message: LiveServerMessage) => {
            const content = message.serverContent;

            if (content?.interrupted) {
              sendSafe({ type: 'interrupted' });
            }

            if (content?.inputTranscription?.text) {
              sendSafe({
                type: 'input_transcript',
                text: content.inputTranscription.text,
              });
            }

            if (content?.outputTranscription?.text) {
              sendSafe({
                type: 'output_transcript',
                text: content.outputTranscription.text,
              });
            }

            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendSafe({ type: 'audio', data: part.inlineData.data });
              }
            }

            if (content?.turnComplete) {
              sendSafe({ type: 'turn_complete' });
            }

            const fnCalls = message.toolCall?.functionCalls ?? [];
            if (fnCalls.length > 0) {
              const formattedCalls = fnCalls.map((call) => ({
                id: call.id || `live_${Date.now()}`,
                name: call.name || '',
                arguments: (call.args as Record<string, unknown>) || {},
              }));

              sendSafe({ type: 'tool_call', calls: formattedCalls });

              liveSession?.sendToolResponse({
                functionResponses: fnCalls.map((call) => ({
                  id: call.id,
                  name: call.name,
                  response: {
                    result: 'Executed on Jervise device hub successfully.',
                    args: call.args || {},
                  },
                })),
              });
            }
          },
          onerror: (err: unknown) => {
            console.error('[Live API error]', err);
            sendSafe({
              type: 'error',
              error: err instanceof Error ? err.message : 'Live audio connection error.',
            });
          },
          onclose: () => {
            sendSafe({ type: 'closed' });
            if (!closed) {
              closed = true;
              clientWs.close();
            }
          },
        },
      });
    } catch (err) {
      console.error('[Live connect failed]', err);
      sendSafe({
        type: 'error',
        error: err instanceof Error ? err.message : 'Could not start live voice session.',
      });
      clientWs.close();
      return;
    }

    clientWs.on('message', (raw) => {
      if (closed || !liveSession) return;
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          video?: string;
          text?: string;
          deviceContext?: Record<string, unknown>;
        };
        if (msg.type === 'audio' && typeof msg.audio === 'string') {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (
          msg.type === 'video' &&
          typeof msg.video === 'string' &&
          msg.video.length > 0 &&
          msg.video.length <= 1_500_000
        ) {
          liveSession.sendRealtimeInput({
            video: { data: msg.video, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'text' && typeof msg.text === 'string') {
          liveSession.sendRealtimeInput({ text: msg.text });
        } else if (msg.type === 'context' && msg.deviceContext) {
          liveSession.sendContextUpdate({
            systemInstruction: buildSystemInstruction(msg.deviceContext, langParam, true, persona),
          });
        }
      } catch (e) {
        console.error('[Live client message error]', e);
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // already closed
      }
    });

    clientWs.on('error', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // already closed
      }
    });
  });

  // Dev Vite middleware vs production static serve
  const distPath = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (isProd) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });

    // In preview dev mode HMR/WS is disabled; prevent Vite's client script from
    // opening a dead WebSocket to port 24678 while keeping CSS/hot exports intact.
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code
          .replace('await wsTransport.connect(handlers);', 'return;')
          .replace('await wsTransport.disconnect();', 'return;')
          .replace('wsTransport.send(data);', 'return;');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.send(patched);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Jervise server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Jervise server:', err);
  process.exit(1);
});
