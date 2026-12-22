import React from 'react';
import {
  Battery,
  BatteryCharging,
  BatteryLow,
  FolderOpen,
  MessageSquare,
  Plug,
  Plus,
  Settings,
  SlidersHorizontal,
  Sun,
  Moon,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  BatteryTelemetry,
  Conversation,
  NavSection,
  ThemeMode,
} from '../types';
import { formatDateShort } from '../lib/deviceDefaults';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  battery: BatteryTelemetry;
  batterySaver: boolean;
  onToggleBatterySaver: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'device', label: 'Device Hub', icon: SlidersHorizontal },
  { id: 'contacts', label: 'Contacts', icon: Users },
  { id: 'plugins', label: 'Plugins', icon: Plug },
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  battery,
  batterySaver,
  onToggleBatterySaver,
  theme,
  onToggleTheme,
  isOpenMobile,
  onCloseMobile,
}) => {
  const BatteryIcon = battery.charging
    ? BatteryCharging
    : battery.level <= 20
      ? BatteryLow
      : Battery;

  const content = (
    <aside className="flex h-full w-[264px] flex-col bg-[#f4f4f5] dark:bg-[#17181b] border-r border-zinc-200 dark:border-zinc-800/80 text-zinc-900 dark:text-zinc-100 select-none">
      {/* Brand header */}
      <div className="flex items-center justify-between px-4 h-14 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelectNav('chat');
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
        >
          <BrandLogo size={28} className="rounded-lg" />
          <span className="text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Jervise
          </span>
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            title="New chat"
            aria-label="New chat"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="flex md:hidden h-9 w-9 items-center justify-center rounded-lg text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Primary navigation */}
      <nav className="px-3 pb-3 space-y-0.5 shrink-0" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectNav(item.id);
                onCloseMobile();
              }}
              className={`flex w-full items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-zinc-200/85 dark:bg-zinc-800/90 text-zinc-950 dark:text-white'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-zinc-800/50 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Hairline divider */}
      <div className="mx-4 border-t border-zinc-200 dark:border-zinc-800/80" />

      {/* Recent conversations */}
      <div className="flex-1 overflow-y-auto px-3 py-3 min-h-0">
        <div className="px-3 pb-2 text-xs font-medium text-zinc-500 dark:text-zinc-500">
          Conversations
        </div>
        <div className="space-y-0.5">
          {conversations.map((conv) => {
            const active = activeNav === 'chat' && conv.id === activeConversationId;
            return (
              <div
                key={conv.id}
                className={`group flex items-center gap-1 rounded-lg px-3 py-2 transition-colors ${
                  active
                    ? 'bg-zinc-200/80 dark:bg-zinc-800/85 text-zinc-950 dark:text-zinc-100'
                    : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/45 dark:hover:bg-zinc-800/45'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectConversation(conv.id);
                    onSelectNav('chat');
                    onCloseMobile();
                  }}
                  className="flex-1 min-w-0 text-left"
                >
                  <div className="truncate text-[13.5px] leading-snug">
                    {conv.title || 'New conversation'}
                  </div>
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-500 tabular-nums mt-0.5">
                    {formatDateShort(conv.updatedAt)} · {conv.messages.length} msg
                  </div>
                </button>
                {conversations.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteConversation(conv.id);
                    }}
                    title="Delete conversation"
                    aria-label="Delete conversation"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-zinc-400 hover:text-rose-500 hover:bg-zinc-300/40 dark:hover:bg-zinc-700/60 transition-all"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom power & theme bar */}
      <div className="px-3 py-3 border-t border-zinc-200 dark:border-zinc-800/80 shrink-0 space-y-2">
        <div className="flex items-center justify-between px-2.5 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex items-center gap-1.5 tabular-nums">
            <BatteryIcon className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            <span>
              {battery.supported ? `${battery.level}%` : 'AC'}
              {battery.charging ? ' · Charging' : ''}
            </span>
          </div>
          <span className="text-zinc-400 dark:text-zinc-500">
            {batterySaver ? 'Eco' : 'Normal'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleBatterySaver}
            className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
              batterySaver
                ? 'bg-teal-600/12 border-teal-600/35 text-teal-700 dark:text-teal-300'
                : 'bg-white dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Eco Mode</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="flex h-[34px] w-[38px] items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>

        <PWAInstallButton variant="sidebar" />
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <div className="hidden md:flex h-full shrink-0">{content}</div>

      {/* Mobile drawer sidebar */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
