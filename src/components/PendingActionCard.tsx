import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  MessageSquare,
  Mic,
  Phone,
  Send,
  Share2,
  Square,
  X,
} from 'lucide-react';
import type { MessageAppType, PendingAction } from '../types';
import { buildCallUri, buildMessageUri } from '../lib/contacts';

interface PendingActionCardProps {
  action: PendingAction;
  variant?: 'chat' | 'voice';
  onUpdateDraftText: (text: string) => void;
  onUpdatePhone: (phone: string) => void;
  onUpdateApp: (app: MessageAppType) => void;
  onConfirm: (extra?: { voiceBlobUrl?: string }) => void;
  onCancel: () => void;
}

const APP_LABELS: Record<MessageAppType, string> = {
  whatsapp: 'WhatsApp',
  sms: 'SMS',
  telegram: 'Telegram',
  email: 'Email',
};

export const PendingActionCard: React.FC<PendingActionCardProps> = ({
  action,
  variant = 'chat',
  onUpdateDraftText,
  onUpdatePhone,
  onUpdateApp,
  onConfirm,
  onCancel,
}) => {
  const isVoiceOverlay = variant === 'voice';
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [voiceBlob, setVoiceBlob] = useState<Blob | null>(null);
  const [voiceError, setVoiceError] = useState('');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    };
  }, [voiceUrl]);

  const startRecording = async () => {
    setVoiceError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const url = URL.createObjectURL(blob);
        setVoiceBlob(blob);
        setVoiceUrl(url);
        stream.getTracks().forEach((t) => t.stop());
      };
      recorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSec(0);
      timerRef.current = window.setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      setVoiceError('Microphone access is required to record a voice note.');
    }
  };

  const stopRecording = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleShareVoiceNote = async () => {
    if (!voiceBlob) return;
    const ext = voiceBlob.type.includes('mp4') ? 'm4a' : 'webm';
    const file = new File([voiceBlob], `jervise-voice-${Date.now()}.${ext}`, {
      type: voiceBlob.type || 'audio/webm',
    });
    if (navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: `Voice message for ${action.contactName}`,
          text: action.messageText || '',
        });
        onConfirm({ voiceBlobUrl: voiceUrl || undefined });
        return;
      } catch {
        // user cancelled share sheet
      }
    }
    setVoiceError(
      'Direct file sharing is best on Android/iOS. You can download the clip below and drop it into the chat.'
    );
  };

  const surfaceClass = isVoiceOverlay
    ? 'border-amber-500/40 bg-[#14151a]/95 text-zinc-100'
    : 'border-teal-600/35 bg-teal-600/[0.06] dark:bg-[#17191d] text-zinc-900 dark:text-zinc-100';

  const subtleText = isVoiceOverlay
    ? 'text-zinc-400'
    : 'text-zinc-500 dark:text-zinc-400';

  const inputClass = isVoiceOverlay
    ? 'border-white/12 bg-black/40 text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500'
    : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-teal-500';

  if (action.kind === 'call') {
    const telUri = buildCallUri(action.phone || '');
    return (
      <div
        className={`w-full rounded-2xl border p-4 shadow-sm ${surfaceClass}`}
        role="region"
        aria-label="Call confirmation"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                isVoiceOverlay
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-teal-600/15 text-teal-700 dark:text-teal-300'
              }`}
            >
              <Phone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold">
                Confirm Call · {action.contactName}
              </div>
              <p className={`mt-0.5 text-xs ${subtleText}`}>
                {action.phone
                  ? `${action.phone}${action.relation ? ` · ${action.relation}` : ''} — say “haan” or tap Call Now.`
                  : 'No saved phone number found. Enter a number below to place the call.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel call"
            className="text-zinc-400 hover:text-zinc-200 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!action.phone && (
          <input
            type="tel"
            value={action.phone || ''}
            onChange={(e) => onUpdatePhone(e.target.value)}
            placeholder="Enter phone number (e.g. +91 98765 43210)"
            className={`mt-3 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${inputClass}`}
          />
        )}

        <div className="mt-3.5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors ${
              isVoiceOverlay
                ? 'border-white/15 text-zinc-300 hover:bg-white/10'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Cancel
          </button>
          {telUri ? (
            <a
              href={telUri}
              onClick={() => onConfirm()}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                isVoiceOverlay
                  ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                  : 'bg-teal-600 text-white hover:bg-teal-700'
              }`}
            >
              <Phone className="h-3.5 w-3.5" />
              <span>Call Now</span>
            </a>
          ) : (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-400/40 px-4 py-2 text-xs font-semibold text-zinc-500 cursor-not-allowed"
            >
              <Phone className="h-3.5 w-3.5" />
              <span>Enter Number</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  // Message confirmation card (text or voice message on WhatsApp / SMS / Telegram / Email)
  const app: MessageAppType = action.app || 'whatsapp';
  const msgType = action.messageType || 'text';
  const targetUri = buildMessageUri(
    app,
    {
      phone: action.phone,
      email: action.email,
      contactName: action.contactName,
    },
    action.messageText || ''
  );

  return (
    <div
      className={`w-full rounded-2xl border p-4 shadow-sm ${surfaceClass}`}
      role="region"
      aria-label="Message confirmation"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isVoiceOverlay
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {msgType === 'voice' ? (
              <Mic className="h-4 w-4" />
            ) : (
              <MessageSquare className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold">
              {msgType === 'voice' ? 'Voice Message' : 'Send Message'} · {action.contactName}
            </div>
            <p className={`mt-0.5 text-xs ${subtleText}`}>
              Via {APP_LABELS[app]}
              {action.phone ? ` · ${action.phone}` : action.email ? ` · ${action.email}` : ''}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel message"
          className="text-zinc-400 hover:text-zinc-200 shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* App switcher */}
      <div className="mt-3 flex flex-wrap items-center gap-1 rounded-lg bg-black/10 dark:bg-white/[0.06] p-1 w-fit">
        {(['whatsapp', 'sms', 'telegram', 'email'] as MessageAppType[]).map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => onUpdateApp(a)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              app === a
                ? isVoiceOverlay
                  ? 'bg-amber-400 text-zinc-950'
                  : 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : subtleText
            }`}
          >
            {APP_LABELS[a]}
          </button>
        ))}
      </div>

      {/* Optional phone input when contact wasn't synced */}
      {app !== 'email' && !action.phone && (
        <input
          type="tel"
          value={action.phone || ''}
          onChange={(e) => onUpdatePhone(e.target.value)}
          placeholder="Optional phone number with country code (+91...)"
          className={`mt-2.5 w-full rounded-lg border px-3 py-1.5 text-xs focus:outline-none ${inputClass}`}
        />
      )}

      {msgType === 'voice' ? (
        <div className="mt-3 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {!recording ? (
              <button
                type="button"
                onClick={() => void startRecording()}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium ${
                  isVoiceOverlay
                    ? 'bg-amber-500/20 border border-amber-500/40 text-amber-200 hover:bg-amber-500/30'
                    : 'bg-rose-600 text-white hover:bg-rose-700'
                }`}
              >
                <Mic className="h-3.5 w-3.5" />
                <span>{voiceUrl ? 'Re-record' : 'Record Voice Note'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700"
              >
                <Square className="h-3 w-3 fill-current" />
                <span className="tabular-nums">Stop ({recordSec}s)</span>
              </button>
            )}
            {voiceUrl && (
              <>
                <button
                  type="button"
                  onClick={() => void handleShareVoiceNote()}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                    isVoiceOverlay
                      ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                      : 'bg-teal-600 text-white hover:bg-teal-700'
                  }`}
                >
                  <Share2 className="h-3.5 w-3.5" />
                  <span>Share to {APP_LABELS[app]}</span>
                </button>
                <a
                  href={voiceUrl}
                  download={`jervise-voice-${Date.now()}.webm`}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-2 text-xs ${
                    isVoiceOverlay
                      ? 'border-white/15 text-zinc-300 hover:bg-white/10'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Save</span>
                </a>
              </>
            )}
          </div>
          {voiceUrl && (
            <audio controls src={voiceUrl} className="w-full h-9" />
          )}
          {voiceError && <p className="text-xs text-rose-400">{voiceError}</p>}
        </div>
      ) : (
        <textarea
          rows={2}
          value={action.messageText || ''}
          onChange={(e) => onUpdateDraftText(e.target.value)}
          placeholder={`Write message for ${action.contactName}...`}
          className={`mt-3 w-full resize-none rounded-lg border px-3 py-2 text-sm focus:outline-none ${inputClass}`}
        />
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className={`text-[11px] ${subtleText}`}>
          Opens {APP_LABELS[app]} ready to send.
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
              isVoiceOverlay
                ? 'border-white/15 text-zinc-300 hover:bg-white/10'
                : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            Cancel
          </button>
          <a
            href={targetUri}
            target={app === 'whatsapp' || app === 'telegram' ? '_blank' : undefined}
            rel={app === 'whatsapp' || app === 'telegram' ? 'noopener noreferrer' : undefined}
            onClick={() => onConfirm({ voiceBlobUrl: voiceUrl || undefined })}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
              isVoiceOverlay
                ? 'bg-amber-400 text-zinc-950 hover:bg-amber-300'
                : 'bg-teal-600 text-white hover:bg-teal-700'
            }`}
          >
            {app === 'whatsapp' || app === 'telegram' ? (
              <ExternalLink className="h-3.5 w-3.5" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>Open {APP_LABELS[app]}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
