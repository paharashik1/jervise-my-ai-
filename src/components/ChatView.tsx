import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  AudioLines,
  Camera,
  Check,
  Copy,
  ExternalLink,
  Mic,
  MicOff,
  MonitorUp,
  Paperclip,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  MessageAppType,
  PendingAction,
  VisionImagePayload,
} from '../types';
import { formatTimeShort } from '../lib/deviceDefaults';
import { MessageText } from './MessageText';
import { BrandLogo } from './BrandLogo';
import { PendingActionCard } from './PendingActionCard';

interface ChatViewProps {
  messages: ChatMessage[];
  isSending: boolean;
  errorText: string;
  speakingMessageId: string | null;
  isDictating: boolean;
  isAndroid?: boolean;
  pendingAction: PendingAction | null;
  onUpdatePendingText: (text: string) => void;
  onUpdatePendingPhone: (phone: string) => void;
  onUpdatePendingApp: (app: MessageAppType) => void;
  onConfirmPendingAction: (extra?: { voiceBlobUrl?: string }) => void;
  onCancelPendingAction: () => void;
  onSendMessage: (text: string, image?: VisionImagePayload | null) => void;
  onOpenVoiceMode: () => void;
  onSpeakMessage: (messageId: string, text: string) => void;
  onStopSpeaking: () => void;
  onToggleDictation: (onTranscript: (text: string) => void) => void;
  onAttachFile: (files: FileList) => void;
}

const STARTER_PROMPTS = [
  { label: 'Mera contacts sync karo', subtitle: 'Phone list & vCard import' },
  { label: 'WhatsApp par message bhejo', subtitle: 'Text or voice note draft' },
  { label: '5 minute ka timer lagao', subtitle: 'Real countdown alert' },
  { label: 'Wi-Fi on karo', subtitle: 'Device setting command' },
];

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  isSending,
  errorText,
  speakingMessageId,
  isDictating,
  isAndroid = false,
  pendingAction,
  onUpdatePendingText,
  onUpdatePendingPhone,
  onUpdatePendingApp,
  onConfirmPendingAction,
  onCancelPendingAction,
  onSendMessage,
  onOpenVoiceMode,
  onSpeakMessage,
  onStopSpeaking,
  onToggleDictation,
  onAttachFile,
}) => {
  const [draft, setDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [attachedImage, setAttachedImage] = useState<{
    payload: VisionImagePayload;
    previewUrl: string;
    label: string;
  } | null>(null);
  const [visionError, setVisionError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isSending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if ((!text && !attachedImage) || isSending) return;
    const imgPayload = attachedImage?.payload || null;
    setDraft('');
    setAttachedImage(null);
    setVisionError('');
    onSendMessage(text || 'Is image me kya hai? Mujhe iske baare me batao.', imgPayload);
  };

  const handleCameraFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxW = 960;
        const scale = Math.min(1, maxW / Math.max(1, img.width));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        const comma = dataUrl.indexOf(',');
        const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : '';
        if (!base64) return;
        setAttachedImage({
          payload: { data: base64, mimeType: 'image/jpeg' },
          previewUrl: dataUrl,
          label: file.name || 'Camera photo',
        });
        setVisionError('');
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCaptureScreen = async () => {
    setVisionError('');
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setVisionError('Screen capture is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const vid = document.createElement('video');
      vid.srcObject = stream;
      vid.muted = true;
      await vid.play();
      await new Promise((r) => window.setTimeout(r, 150));
      const maxW = 1024;
      const scale = Math.min(1, maxW / Math.max(1, vid.videoWidth));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vid.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(vid.videoHeight * scale));
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(vid, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((t) => t.stop());
      const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
      const comma = dataUrl.indexOf(',');
      const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : '';
      if (base64) {
        setAttachedImage({
          payload: { data: base64, mimeType: 'image/jpeg' },
          previewUrl: dataUrl,
          label: 'Screen snapshot',
        });
      }
    } catch {
      setVisionError('Screen capture cancelled.');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // clipboard blocked
    }
  };

  const isEmpty = messages.length === 0;

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#111214]">
      {/* Scrollable conversation viewport */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6">
        {isEmpty ? (
          <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-10 text-center">
            <BrandLogo size={72} className="mb-5 rounded-2xl shadow-lg shadow-amber-500/10" />
            <h1 className="text-[clamp(1.75rem,3.4vw,2.5rem)] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 [text-wrap:balance]">
              Namaste — how can I help you today?
            </h1>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              {isAndroid
                ? 'Say “Hello Jervise” or type in Hindi, Bengali, or English. Control your apps, settings, files, timers, and notes hands-free.'
                : 'Start a live voice conversation or type in Hindi, Bengali, or English. Control your apps, settings, files, timers, and notes effortlessly.'}
            </p>

            <button
              type="button"
              onClick={onOpenVoiceMode}
              className="mt-7 inline-flex items-center gap-2.5 rounded-xl bg-teal-600 px-6 py-3 text-sm font-medium text-white hover:bg-teal-700 transition-colors whitespace-nowrap"
            >
              <AudioLines className="h-4 w-4" />
              <span>Start Voice Conversation</span>
            </button>

            <div className="mt-10 grid w-full max-w-xl grid-cols-1 sm:grid-cols-2 gap-2.5 text-left">
              {STARTER_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => onSendMessage(item.label)}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#181a1e] px-4 py-3.5 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors text-left"
                >
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {item.label}
                  </div>
                  <div className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {item.subtitle}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-3xl py-6 space-y-6">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const isSpeaking = speakingMessageId === msg.id;

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[82%] sm:max-w-[72%] rounded-2xl bg-zinc-100 dark:bg-[#22252a] px-4 py-3 text-zinc-900 dark:text-zinc-100">
                      <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                      <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] text-zinc-500 tabular-nums">
                        {msg.isVoice && <span>Voice ·</span>}
                        <span>{formatTimeShort(msg.timestamp)}</span>
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="flex items-start gap-3.5">
                  <BrandLogo size={28} className="mt-0.5 rounded-lg" />
                  <div className="min-w-0 flex-1 space-y-2.5 text-zinc-800 dark:text-zinc-100">
                    <MessageText text={msg.text} />

                    {/* Executed device actions rendered as clean unboxed receipts */}
                    {msg.actions && msg.actions.length > 0 && (
                      <div className="pt-1 space-y-1 border-t border-zinc-200/70 dark:border-zinc-800/80">
                        {msg.actions.map((act) => (
                          <div
                            key={act.id}
                            className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400"
                          >
                            <span className="font-medium text-teal-700 dark:text-teal-400">
                              {act.label}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{act.detail}</span>
                            <span aria-hidden="true">·</span>
                            <span>{act.scope === 'real' ? 'Device API' : 'Hub Control'}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Grounded web citations */}
                    {msg.sources && msg.sources.length > 0 && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                        <span>Sources:</span>
                        {msg.sources.map((src) => (
                          <a
                            key={src.url}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 hover:text-teal-600 dark:hover:text-teal-400 underline underline-offset-2"
                          >
                            <span className="max-w-[180px] truncate">
                              {src.title || new URL(src.url).hostname}
                            </span>
                            <ExternalLink className="h-3 w-3 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}

                    {/* Message action bar */}
                    <div className="flex items-center gap-1 pt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                      <button
                        type="button"
                        onClick={() => {
                          if (isSpeaking) {
                            onStopSpeaking();
                          } else {
                            onSpeakMessage(msg.id, msg.text);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                      >
                        {isSpeaking ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            <span>Speak</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.text)}
                        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>

                      <span className="ml-1 text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                        {formatTimeShort(msg.timestamp)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-start gap-3.5">
                <BrandLogo size={28} className="mt-0.5 rounded-lg" />
                <div className="py-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                  Thinking...
                </div>
              </div>
            )}

            {errorText && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/8 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
                {errorText}
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        )}
      </div>

      {/* Floating composer bar */}
      <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2 bg-white dark:bg-[#111214] space-y-2.5">
        {pendingAction && (
          <div className="mx-auto max-w-3xl">
            <PendingActionCard
              action={pendingAction}
              variant="chat"
              onUpdateDraftText={onUpdatePendingText}
              onUpdatePhone={onUpdatePendingPhone}
              onUpdateApp={onUpdatePendingApp}
              onConfirm={onConfirmPendingAction}
              onCancel={onCancelPendingAction}
            />
          </div>
        )}
        <form
          onSubmit={handleSubmit}
          className="mx-auto max-w-3xl rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#191b1f] p-2 transition-colors focus-within:border-zinc-400 dark:focus-within:border-zinc-600"
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAttachFile(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleCameraFile(f);
              e.target.value = '';
            }}
          />

          {attachedImage && (
            <div className="mb-2 flex items-center gap-2.5 px-2 pt-1">
              <div className="relative h-14 w-20 overflow-hidden rounded-lg border border-zinc-300 dark:border-zinc-700 bg-black">
                <img
                  src={attachedImage.previewUrl}
                  alt={attachedImage.label}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  aria-label="Remove image"
                  className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-black/75 text-white hover:bg-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {attachedImage.label} attached — ask Jervise about it or what to edit
              </span>
            </div>
          )}

          {visionError && (
            <p className="mb-1.5 px-2 text-xs text-rose-600 dark:text-rose-400">{visionError}</p>
          )}

          <div className="flex items-end gap-1.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Upload file to File Manager"
              aria-label="Upload file"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <Paperclip className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              title="Take photo with camera to discuss"
              aria-label="Open camera"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <Camera className="h-[18px] w-[18px]" />
            </button>

            <button
              type="button"
              onClick={() => void handleCaptureScreen()}
              title="Capture screen to ask or edit"
              aria-label="Capture screen"
              className="hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
            >
              <MonitorUp className="h-[18px] w-[18px]" />
            </button>

            <textarea
              ref={textareaRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Message Jervise in Hindi, Bengali, or English..."
              className="flex-1 resize-none bg-transparent py-2.5 text-[15px] leading-snug text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none max-h-[160px]"
            />

            <button
              type="button"
              onClick={() =>
                onToggleDictation((transcript) => {
                  setDraft(transcript);
                })
              }
              title={isDictating ? 'Stop dictation' : 'Dictate message'}
              aria-label={isDictating ? 'Stop dictation' : 'Dictate message'}
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors ${
                isDictating
                  ? 'bg-rose-600 text-white'
                  : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {isDictating ? <MicOff className="h-[18px] w-[18px]" /> : <Mic className="h-[18px] w-[18px]" />}
            </button>

            {draft.trim() || attachedImage ? (
              <button
                type="submit"
                disabled={isSending}
                title="Send message"
                aria-label="Send message"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90 disabled:opacity-40 transition-opacity"
              >
                <ArrowUp className="h-[18px] w-[18px]" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenVoiceMode}
                title="Start live voice conversation"
                aria-label="Start live voice conversation"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white hover:bg-teal-700 transition-colors"
              >
                <AudioLines className="h-[18px] w-[18px]" />
              </button>
            )}
          </div>
        </form>
        <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-zinc-400 dark:text-zinc-500">
          Hindi, Bengali & English voice control · Local files, timers & audio run natively; hardware toggles sync with Device Hub
        </p>
      </div>
    </div>
  );
};
