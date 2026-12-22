import React, { useEffect, useRef, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  Bluetooth,
  Calculator,
  Camera,
  Clock,
  ExternalLink,
  Flashlight,
  FolderOpen,
  LocateFixed,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Moon,
  Music,
  Pause,
  Plane,
  Play,
  Plus,
  Radio,
  RotateCcw,
  RotateCw,
  Search,
  Settings,
  Signal,
  Smartphone,
  StickyNote,
  Sun,
  Trash2,
  Video,
  Volume2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type {
  AppNote,
  AppTimer,
  DeviceApp,
  DeviceSettings,
  ExecutedAction,
} from '../types';
import { formatDuration, formatTimeShort } from '../lib/deviceDefaults';

interface DeviceHubViewProps {
  settings: DeviceSettings;
  apps: DeviceApp[];
  notes: AppNote[];
  timers: AppTimer[];
  actionLog: ExecutedAction[];
  activeToolModal: 'calculator' | 'notes' | 'timer' | 'camera' | null;
  onToggleSetting: (key: keyof DeviceSettings, value?: boolean | number) => void;
  onLaunchApp: (app: DeviceApp) => void;
  onCloseToolModal: () => void;
  onOpenToolModal: (tool: 'calculator' | 'notes' | 'timer' | 'camera') => void;
  onAddNote: (title: string, body: string) => void;
  onDeleteNote: (id: string) => void;
  onCreateTimer: (seconds: number, label: string) => void;
  onToggleTimer: (id: string) => void;
  onDeleteTimer: (id: string) => void;
}

const APP_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  notes: StickyNote,
  calculator: Calculator,
  clock: Clock,
  camera: Camera,
  files: FolderOpen,
  settings: Settings,
  youtube: Video,
  spotify: Music,
  whatsapp: MessageCircle,
  maps: MapPin,
  mail: Mail,
  calendar: Clock,
};

const CATEGORIES = ['All', 'Utilities', 'Productivity', 'Media', 'Communication'] as const;

export const DeviceHubView: React.FC<DeviceHubViewProps> = ({
  settings,
  apps,
  notes,
  timers,
  actionLog,
  activeToolModal,
  onToggleSetting,
  onLaunchApp,
  onCloseToolModal,
  onOpenToolModal,
  onAddNote,
  onDeleteNote,
  onCreateTimer,
  onToggleTimer,
  onDeleteTimer,
}) => {
  const [appFilter, setAppFilter] = useState<(typeof CATEGORIES)[number]>('All');
  const [appQuery, setAppQuery] = useState('');

  // Calculator local state
  const [calcExpr, setCalcExpr] = useState('');
  const [calcResult, setCalcResult] = useState('0');

  // Notes modal draft
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');

  // Timer draft
  const [timerMinutes, setTimerMinutes] = useState('5');
  const [timerLabel, setTimerLabel] = useState('Break timer');

  // Camera preview
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    if (activeToolModal !== 'camera') return;
    let stream: MediaStream | null = null;
    setCameraError('');
    navigator.mediaDevices
      ?.getUserMedia({ video: true })
      .then((s) => {
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
        }
      })
      .catch(() => {
        setCameraError('Camera permission denied or unavailable in this browser.');
      });

    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [activeToolModal]);

  const evalCalc = (expr: string) => {
    try {
      const sanitized = expr.replace(/[^0-9+\-*/().% ]/g, '');
      if (!sanitized.trim()) {
        setCalcResult('0');
        return;
      }
      // Safe arithmetic evaluation using Function with strictly sanitized chars
      const val = Function(`"use strict"; return (${sanitized});`)() as unknown;
      if (typeof val === 'number' && Number.isFinite(val)) {
        setCalcResult(String(Number(val.toFixed(6))));
      } else {
        setCalcResult('Error');
      }
    } catch {
      setCalcResult('Error');
    }
  };

  const quickToggles: Array<{
    key: keyof DeviceSettings;
    label: string;
    scope: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'wifi', label: 'Wi-Fi', scope: 'Hub', icon: Wifi },
    { key: 'bluetooth', label: 'Bluetooth', scope: 'Hub', icon: Bluetooth },
    { key: 'mobileData', label: 'Mobile Data', scope: 'Hub', icon: Signal },
    { key: 'hotspot', label: 'Hotspot', scope: 'Hub', icon: Radio },
    { key: 'airplaneMode', label: 'Airplane', scope: 'Hub', icon: Plane },
    { key: 'dnd', label: 'Do Not Disturb', scope: 'Hub', icon: Moon },
    { key: 'flashlight', label: 'Flashlight', scope: 'Hub', icon: Flashlight },
    { key: 'autoRotate', label: 'Auto Rotate', scope: 'Hub', icon: RotateCw },
    { key: 'location', label: 'Location', scope: 'Hub', icon: LocateFixed },
    { key: 'batterySaver', label: 'Battery Saver', scope: 'Device API', icon: Zap },
    { key: 'wakeLockEnabled', label: 'Keep Awake', scope: 'Device API', icon: Lock },
    { key: 'notificationsEnabled', label: 'Alerts', scope: 'Device API', icon: Bell },
  ];

  const filteredApps = apps.filter((a) => {
    const matchCat = appFilter === 'All' || a.category === appFilter;
    const q = appQuery.trim().toLowerCase();
    const matchQ =
      !q ||
      a.name.toLowerCase().includes(q) ||
      a.hindiAliases.some((alias) => alias.toLowerCase().includes(q));
    return matchCat && matchQ;
  });

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-[#111214] px-5 sm:px-8 py-6">
      <div className="mx-auto max-w-5xl space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Device Hub
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Tap or control via Hindi and English voice commands. Native APIs run directly; OS toggles sync with the hub and optional webhook.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenToolModal('timer')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#191b1f] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <Clock className="h-3.5 w-3.5" />
              <span>Timers ({timers.length})</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenToolModal('notes')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#191b1f] px-3.5 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <StickyNote className="h-3.5 w-3.5" />
              <span>Notes ({notes.length})</span>
            </button>
          </div>
        </div>

        {/* Sliders: Brightness & Volume */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#181a1e] p-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-2 font-medium text-zinc-900 dark:text-zinc-100">
                <Sun className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                Screen Brightness
              </span>
              <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {settings.brightness}% · In-app dimmer
              </span>
            </div>
            <input
              type="range"
              min={15}
              max={100}
              value={settings.brightness}
              onChange={(e) => onToggleSetting('brightness', Number(e.target.value))}
              aria-label="Screen brightness"
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>

          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#181a1e] p-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-2 font-medium text-zinc-900 dark:text-zinc-100">
                <Volume2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                Voice Volume
              </span>
              <span className="font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
                {settings.volume}% · Real audio level
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.volume}
              onChange={(e) => onToggleSetting('volume', Number(e.target.value))}
              aria-label="Voice volume"
              className="w-full accent-teal-600 cursor-pointer"
            />
          </div>
        </section>

        {/* System Quick Toggles */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Quick Controls
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {quickToggles.map((item) => {
              const Icon = item.icon;
              const active = Boolean(settings[item.key]);
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onToggleSetting(item.key, !active)}
                  className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-teal-600/45 bg-teal-600/10 text-zinc-950 dark:text-white'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#181a1e] text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/70'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <Icon
                      className={`h-4 w-4 ${
                        active ? 'text-teal-600 dark:text-teal-400' : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    />
                    <span
                      className={`text-[11px] font-medium ${
                        active ? 'text-teal-700 dark:text-teal-300' : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      {active ? 'On' : 'Off'}
                    </span>
                  </div>
                  <div className="mt-3 text-sm font-medium">{item.label}</div>
                  <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                    {item.scope}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Timers strip (if any) */}
        {timers.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Active Timers
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {timers.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#181a1e] px-4 py-3"
                >
                  <div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400">{t.label}</div>
                    <div className="mt-0.5 font-mono text-xl font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
                      {formatDuration(t.remainingSec)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onToggleTimer(t.id)}
                      aria-label={t.running ? 'Pause timer' : 'Resume timer'}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-200/70 dark:hover:bg-zinc-700/60 transition-colors"
                    >
                      {t.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTimer(t.id)}
                      aria-label="Delete timer"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-zinc-200/50 dark:hover:bg-zinc-800 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Apps launcher */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Apps & Tools
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={appQuery}
                  onChange={(e) => setAppQuery(e.target.value)}
                  placeholder="Search app..."
                  className="w-44 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#191b1f] pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-teal-500"
                />
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-0.5">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAppFilter(cat)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      appFilter === cat
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {filteredApps.map((app) => {
              const Icon = APP_ICONS[app.id] || Smartphone;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => onLaunchApp(app)}
                  className="flex flex-col items-start rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#181a1e] p-4 text-left hover:bg-zinc-100 dark:hover:bg-zinc-800/70 transition-colors"
                >
                  <div className="flex w-full items-center justify-between">
                    <Icon className="h-4.5 w-4.5 text-zinc-700 dark:text-zinc-300" />
                    {app.externalUrl && <ExternalLink className="h-3 w-3 text-zinc-400" />}
                  </div>
                  <div className="mt-3 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {app.name}
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 line-clamp-1">
                    {app.description}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Recent voice & device action log */}
        <section className="space-y-3 pb-6">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Recent Activity
            </h2>
            <span className="text-xs text-zinc-500 tabular-nums">
              {actionLog.length} actions
            </span>
          </div>

          {actionLog.length === 0 ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Voice commands and toggle changes will appear here.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 dark:divide-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
              {actionLog.slice(0, 12).map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm bg-zinc-50/40 dark:bg-[#16181c]"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">
                      {entry.label}
                    </span>
                    <span className="mx-2 text-zinc-400">·</span>
                    <span className="text-zinc-600 dark:text-zinc-400">{entry.detail}</span>
                  </div>
                  <div className="shrink-0 text-xs text-zinc-500 tabular-nums whitespace-nowrap">
                    {entry.scope === 'real' ? 'Native' : 'Hub'} · {formatTimeShort(entry.timestamp)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Flashlight bright screen overlay when toggled */}
      {settings.flashlight && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white text-zinc-900 p-6 text-center"
          role="dialog"
          aria-label="Screen flashlight"
        >
          <Flashlight className="h-10 w-10 text-amber-500 mb-4" />
          <h2 className="text-xl font-semibold">Screen Flashlight On</h2>
          <p className="mt-1 text-sm text-zinc-500">Say “Flashlight band karo” or tap below.</p>
          <button
            type="button"
            onClick={() => onToggleSetting('flashlight', false)}
            className="mt-6 rounded-xl bg-zinc-900 px-6 py-2.5 text-sm font-medium text-white hover:bg-zinc-800"
          >
            Turn Off
          </button>
        </div>
      )}

      {/* Built-in Tool Modals */}
      {activeToolModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-4"
          onClick={onCloseToolModal}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#181a1e] text-zinc-900 dark:text-zinc-100 p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <h3 className="text-base font-semibold capitalize">
                {activeToolModal === 'timer' ? 'Clock & Timers' : activeToolModal}
              </h3>
              <button
                type="button"
                onClick={onCloseToolModal}
                aria-label="Close modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeToolModal === 'calculator' && (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 px-4 py-3 text-right">
                  <div className="text-xs text-zinc-500 min-h-[16px] font-mono truncate">
                    {calcExpr || '0'}
                  </div>
                  <div className="text-2xl font-mono font-semibold tabular-nums mt-0.5">
                    {calcResult}
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '=', '+'].map(
                    (key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => {
                          if (key === '=') {
                            evalCalc(calcExpr);
                          } else {
                            const next = calcExpr + key;
                            setCalcExpr(next);
                          }
                        }}
                        className={`h-11 rounded-xl font-mono text-sm font-medium transition-colors ${
                          key === '='
                            ? 'bg-teal-600 text-white hover:bg-teal-700'
                            : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        {key}
                      </button>
                    )
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setCalcExpr('');
                    setCalcResult('0');
                  }}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Clear
                </button>
              </div>
            )}

            {activeToolModal === 'notes' && (
              <div className="mt-4 space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!noteBody.trim()) return;
                    onAddNote(noteTitle.trim() || 'Quick note', noteBody.trim());
                    setNoteTitle('');
                    setNoteBody('');
                  }}
                  className="space-y-2"
                >
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Title"
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
                  />
                  <textarea
                    rows={3}
                    value={noteBody}
                    onChange={(e) => setNoteBody(e.target.value)}
                    placeholder="Write a note..."
                    className="w-full resize-none rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm focus:outline-none focus:border-teal-500"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Save Note
                  </button>
                </form>

                <div className="max-h-60 overflow-y-auto space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  {notes.map((n) => (
                    <div
                      key={n.id}
                      className="rounded-lg bg-zinc-50 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800 p-3 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium">{n.title}</div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 whitespace-pre-wrap">
                          {n.body}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteNote(n.id)}
                        aria-label="Delete note"
                        className="text-zinc-400 hover:text-rose-500 shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeToolModal === 'timer' && (
              <div className="mt-4 space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const mins = Number(timerMinutes);
                    if (!Number.isFinite(mins) || mins <= 0) return;
                    onCreateTimer(Math.round(mins * 60), timerLabel.trim() || 'Timer');
                  }}
                  className="grid grid-cols-3 gap-2"
                >
                  <input
                    type="number"
                    min={0.1}
                    step={0.5}
                    value={timerMinutes}
                    onChange={(e) => setTimerMinutes(e.target.value)}
                    placeholder="Min"
                    className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm tabular-nums"
                  />
                  <input
                    type="text"
                    value={timerLabel}
                    onChange={(e) => setTimerLabel(e.target.value)}
                    placeholder="Label"
                    className="col-span-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="col-span-3 rounded-lg bg-teal-600 py-2 text-xs font-medium text-white hover:bg-teal-700"
                  >
                    Start Countdown
                  </button>
                </form>

                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {timers.length === 0 ? (
                    <p className="text-xs text-zinc-500 text-center py-4">No active timers.</p>
                  ) : (
                    timers.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-lg border border-zinc-200 dark:border-zinc-800 px-3 py-2"
                      >
                        <div>
                          <div className="text-xs text-zinc-500">{t.label}</div>
                          <div className="font-mono text-lg tabular-nums">
                            {formatDuration(t.remainingSec)}
                          </div>
                        </div>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleTimer(t.id)}
                            className="p-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800"
                          >
                            {t.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTimer(t.id)}
                            className="p-2 rounded-lg text-zinc-400 hover:text-rose-500"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeToolModal === 'camera' && (
              <div className="mt-4 space-y-3">
                {cameraError ? (
                  <div className="rounded-xl bg-zinc-100 dark:bg-zinc-900 p-6 text-center text-sm text-zinc-500">
                    {cameraError}
                  </div>
                ) : (
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full rounded-xl bg-black aspect-video object-cover"
                  />
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
