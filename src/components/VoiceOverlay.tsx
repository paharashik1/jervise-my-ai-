import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Camera,
  ChevronDown,
  Hand,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  Play,
  Settings,
  ShieldCheck,
  Square,
  SwitchCamera,
  VideoOff,
  X,
} from 'lucide-react';
import type { MessageAppType, PendingAction, VoicePersona, VoiceState } from '../types';
import { MISSING_BACKEND_MESSAGE } from '../lib/apiBase';
import { BrandLogo } from './BrandLogo';
import { UltronMindCanvas } from './UltronMindCanvas';
import { FloatingBrainOrb } from './FloatingBrainOrb';
import { PendingActionCard } from './PendingActionCard';

interface VoiceOverlayProps {
  isOpen: boolean;
  isMinimized: boolean;
  voiceState: VoiceState;
  activeEngine: 'live' | 'tts';
  voices: VoicePersona[];
  activeVoice: VoicePersona;
  previewingVoiceId: string | null;
  isMuted: boolean;
  audioLevel: number;
  userCaption: string;
  assistantCaption: string;
  errorMessage: string;
  lastActionBanner: string;
  batterySaver: boolean;
  voiceLockStatus: 'off' | 'ready' | 'verified' | 'blocked';
  visionMode: 'off' | 'camera' | 'screen';
  visionStream: MediaStream | null;
  pendingAction: PendingAction | null;
  onUpdatePendingText: (text: string) => void;
  onUpdatePendingPhone: (phone: string) => void;
  onUpdatePendingApp: (app: MessageAppType) => void;
  onConfirmPendingAction: (extra?: { voiceBlobUrl?: string }) => void;
  onCancelPendingAction: () => void;
  onStartCamera: () => void;
  onStartScreen: () => void;
  onStopVision: () => void;
  onFlipCamera: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onRestore: () => void;
  onToggleMute: () => void;
  onInterrupt: () => void;
  onSwitchEngine: (engine: 'live' | 'tts') => void;
  onSelectVoice: (voiceId: string) => void;
  onPreviewVoice: (voice: VoicePersona) => void;
  onStopPreview: () => void;
  onSendText: (text: string) => void;
  onOpenSettings?: () => void;
}

const STATE_LABELS: Record<VoiceState, string> = {
  idle: 'Ready',
  connecting: 'Connecting mind...',
  listening: 'Listening',
  thinking: 'Thinking',
  speaking: 'Speaking — interrupt anytime',
};

export const VoiceOverlay: React.FC<VoiceOverlayProps> = ({
  isOpen,
  isMinimized,
  voiceState,
  activeEngine,
  voices,
  activeVoice,
  previewingVoiceId,
  isMuted,
  audioLevel,
  userCaption,
  assistantCaption,
  errorMessage,
  lastActionBanner,
  batterySaver,
  voiceLockStatus,
  visionMode,
  visionStream,
  pendingAction,
  onUpdatePendingText,
  onUpdatePendingPhone,
  onUpdatePendingApp,
  onConfirmPendingAction,
  onCancelPendingAction,
  onStartCamera,
  onStartScreen,
  onStopVision,
  onFlipCamera,
  onClose,
  onMinimize,
  onRestore,
  onToggleMute,
  onInterrupt,
  onSwitchEngine,
  onSelectVoice,
  onPreviewVoice,
  onStopPreview,
  onSendText,
  onOpenSettings,
}) => {
  const [quickInput, setQuickInput] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  // Reset picker when overlay closes
  useEffect(() => {
    if (!isOpen) setPickerOpen(false);
  }, [isOpen]);

  // Attach live camera/screen MediaStream to preview element
  useEffect(() => {
    const vid = previewVideoRef.current;
    if (!vid) return;
    vid.srcObject = visionStream;
    if (visionStream) {
      void vid.play().catch(() => {});
    }
  }, [visionStream, isMinimized, isOpen]);

  if (!isOpen) return null;

  if (isMinimized) {
    return (
      <FloatingBrainOrb
        voiceState={voiceState}
        audioLevel={audioLevel}
        batterySaver={batterySaver}
        lastActionBanner={lastActionBanner}
        onExpand={onRestore}
        onClose={onClose}
      />
    );
  }

  const handleQuickSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickInput.trim();
    if (!trimmed) return;
    setQuickInput('');
    onSendText(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[#08090c] text-zinc-100"
      role="dialog"
      aria-modal="true"
      aria-label="Live voice conversation"
    >
      {/* Clean top bar */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-8 h-16 shrink-0 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setPickerOpen((prev) => !prev)}
          className="inline-flex items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-left hover:bg-white/[0.08] transition-colors whitespace-nowrap shrink-0"
        >
          <BrandLogo size={22} className="rounded-md" />
          <span className="text-sm font-semibold text-zinc-100">{activeVoice.name}</span>
          <span className="hidden sm:inline text-xs text-zinc-400">
            · {activeVoice.styleLabel}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 text-zinc-400 transition-transform ${
              pickerOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        <div className="flex items-center gap-1 rounded-lg bg-white/[0.06] p-1">
          <button
            type="button"
            onClick={() => onSwitchEngine('live')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeEngine === 'live'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
            }`}
          >
            Live Voice
          </button>
          <button
            type="button"
            onClick={() => onSwitchEngine('tts')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
              activeEngine === 'tts'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
            }`}
          >
            Natural TTS
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onMinimize}
            aria-label="Minimize to floating brain"
            title="Minimize to floating brain orb"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/12 text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <Minimize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice mode"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/12 text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Center Ultron neural brain visualizer / live vision feed & live transcript */}
      <div className="relative flex-1 flex flex-col items-center justify-center px-6 text-center min-h-0 overflow-hidden">
        {lastActionBanner && (
          <div className="mb-3 rounded-xl border border-amber-500/35 bg-amber-500/12 px-4 py-2 text-xs font-medium text-amber-200">
            {lastActionBanner}
          </div>
        )}

        {visionMode !== 'off' && visionStream ? (
          <div className="mb-3 flex flex-col items-center gap-3 w-full max-w-md">
            <div className="relative w-full aspect-video max-h-[260px] overflow-hidden rounded-2xl border border-amber-500/40 bg-black shadow-2xl">
              <video
                ref={previewVideoRef}
                muted
                playsInline
                autoPlay
                className={`h-full w-full ${
                  visionMode === 'screen' ? 'object-contain' : 'object-cover'
                }`}
              />
              <div className="absolute left-3 top-3 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-amber-200 backdrop-blur-sm">
                {visionMode === 'camera' ? 'Live Camera' : 'Sharing Screen'}
              </div>
              <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                {visionMode === 'camera' && (
                  <button
                    type="button"
                    onClick={onFlipCamera}
                    aria-label="Flip camera"
                    title="Switch front/back camera"
                    className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-zinc-100 hover:bg-black/90 transition-colors"
                  >
                    <SwitchCamera className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onStopVision}
                  aria-label="Stop vision"
                  title="Stop sharing"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/70 text-rose-300 hover:bg-rose-600 hover:text-white transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="h-[88px] w-[88px]">
              <UltronMindCanvas
                voiceState={voiceState}
                audioLevel={audioLevel}
                batterySaver={batterySaver}
                compact
                onClick={() => {
                  if (voiceState === 'speaking') onInterrupt();
                }}
              />
            </div>
          </div>
        ) : (
          <UltronMindCanvas
            voiceState={voiceState}
            audioLevel={audioLevel}
            batterySaver={batterySaver}
            onClick={() => {
              if (voiceState === 'speaking') onInterrupt();
            }}
          />
        )}

        <div className="mt-2 text-sm font-medium text-amber-100/90">
          {isMuted ? 'Microphone muted' : STATE_LABELS[voiceState]}
        </div>

        <div className="mt-1 flex flex-wrap items-center justify-center gap-x-2 text-xs text-zinc-400">
          <span>
            {activeVoice.name} · {activeVoice.styleLabel} · {batterySaver ? 'Eco FPS' : 'Standard'}
          </span>
          {voiceLockStatus !== 'off' && (
            <span
              className={`inline-flex items-center gap-1 ${
                voiceLockStatus === 'blocked'
                  ? 'text-rose-400'
                  : voiceLockStatus === 'verified'
                    ? 'text-teal-400'
                    : 'text-amber-300/80'
              }`}
            >
              · <ShieldCheck className="h-3 w-3" />
              {voiceLockStatus === 'blocked'
                ? 'Other voice ignored'
                : voiceLockStatus === 'verified'
                  ? 'Voice verified'
                  : 'Voice Lock ON'}
            </span>
          )}
        </div>

        <div className="mt-4 min-h-[72px] max-w-xl space-y-2">
          {userCaption && (
            <p className="text-sm text-zinc-400 leading-relaxed">
              “{userCaption}”
            </p>
          )}
          {assistantCaption && (
            <p className="text-base sm:text-lg font-medium text-zinc-50 leading-relaxed">
              {assistantCaption}
            </p>
          )}
          {!userCaption && !assistantCaption && !errorMessage && (
            <p className="text-sm text-zinc-400">
              Speak naturally in Hindi, Hinglish, Bengali, Banglish, or English — interrupt anytime just like talking to a real person.
            </p>
          )}
          {errorMessage && (
            <div className="space-y-3">
              <p className="text-sm text-rose-400">{errorMessage}</p>
              {errorMessage === MISSING_BACKEND_MESSAGE && onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-500 transition-colors"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Open Backend Settings
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom voice controls */}
      <div className="shrink-0 px-6 pb-8 pt-3 space-y-4">
        {pendingAction && (
          <div className="mx-auto max-w-md text-left">
            <PendingActionCard
              action={pendingAction}
              variant="voice"
              onUpdateDraftText={onUpdatePendingText}
              onUpdatePhone={onUpdatePendingPhone}
              onUpdateApp={onUpdatePendingApp}
              onConfirm={onConfirmPendingAction}
              onCancel={onCancelPendingAction}
            />
          </div>
        )}
        <form
          onSubmit={handleQuickSend}
          className="mx-auto flex max-w-md items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5"
        >
          <input
            type="text"
            value={quickInput}
            onChange={(e) => setQuickInput(e.target.value)}
            placeholder="Or type while talking..."
            className="flex-1 bg-transparent py-1.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!quickInput.trim()}
            aria-label="Send command"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-zinc-950 disabled:opacity-30 hover:bg-amber-400 transition-colors"
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            title={isMuted ? 'Unmute mic' : 'Mute mic'}
            className={`flex h-13 w-13 items-center justify-center rounded-full border transition-colors ${
              isMuted
                ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-700'
                : 'bg-white/[0.08] border-white/15 text-white hover:bg-white/[0.14]'
            }`}
          >
            {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (visionMode === 'camera') onStopVision();
              else onStartCamera();
            }}
            aria-label={visionMode === 'camera' ? 'Stop camera vision' : 'Show camera to Jervise'}
            title={visionMode === 'camera' ? 'Turn off camera' : 'Open camera & show Jervise'}
            className={`flex h-13 w-13 items-center justify-center rounded-full border transition-colors ${
              visionMode === 'camera'
                ? 'bg-amber-500 border-amber-400 text-zinc-950 hover:bg-amber-400'
                : 'bg-white/[0.08] border-white/15 text-white hover:bg-white/[0.14]'
            }`}
          >
            {visionMode === 'camera' ? <VideoOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              if (visionMode === 'screen') onStopVision();
              else onStartScreen();
            }}
            aria-label={visionMode === 'screen' ? 'Stop screen share' : 'Share screen with Jervise'}
            title={visionMode === 'screen' ? 'Stop sharing screen' : 'Share screen for help or editing'}
            className={`flex h-13 w-13 items-center justify-center rounded-full border transition-colors ${
              visionMode === 'screen'
                ? 'bg-amber-500 border-amber-400 text-zinc-950 hover:bg-amber-400'
                : 'bg-white/[0.08] border-white/15 text-white hover:bg-white/[0.14]'
            }`}
          >
            {visionMode === 'screen' ? (
              <MonitorOff className="h-5 w-5" />
            ) : (
              <MonitorUp className="h-5 w-5" />
            )}
          </button>

          {voiceState === 'speaking' && (
            <button
              type="button"
              onClick={onInterrupt}
              className="inline-flex h-13 items-center gap-2 rounded-full bg-amber-400 px-5 text-sm font-semibold text-zinc-950 hover:bg-amber-300 transition-colors"
            >
              <Hand className="h-4 w-4" />
              <span>Interrupt</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-13 items-center gap-2 rounded-full bg-rose-600/15 border border-rose-500/35 px-5 text-sm font-medium text-rose-300 hover:bg-rose-600/25 transition-colors"
          >
            <X className="h-4 w-4" />
            <span>End</span>
          </button>
        </div>
      </div>

      {/* Voice Style Picker Sheet */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-10 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#121318] p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <div>
                <h2 className="text-base font-semibold text-zinc-100">
                  Choose Voice Style
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Each style changes both Indian voice timbre and conversational personality.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                aria-label="Close voice picker"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-[60vh] overflow-y-auto space-y-2">
              {voices.map((v) => {
                const selected = v.id === activeVoice.id;
                const isPreviewing = previewingVoiceId === v.id;
                return (
                  <div
                    key={v.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      onSelectVoice(v.id);
                      setPickerOpen(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectVoice(v.id);
                        setPickerOpen(false);
                      }
                    }}
                    className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                      selected
                        ? 'border-amber-500/55 bg-amber-500/12'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-zinc-100">
                        {v.name}{' '}
                        <span className="text-xs font-normal text-zinc-400">
                          · {v.styleLabel} · {v.gender}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-400">
                        {v.vibe}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (isPreviewing) onStopPreview();
                        else onPreviewVoice(v);
                      }}
                      aria-label={isPreviewing ? 'Stop preview' : `Preview ${v.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-black/40 text-zinc-200 hover:bg-white/10"
                    >
                      {isPreviewing ? (
                        <Square className="h-3.5 w-3.5 fill-current" />
                      ) : (
                        <Play className="h-3.5 w-3.5 fill-current" />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
