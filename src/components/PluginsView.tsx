import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Globe,
  Play,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  Webhook,
  X,
} from 'lucide-react';
import type { PluginCategory, PluginEntry, PluginKind } from '../types';
import {
  PLUGIN_KIND_LABELS,
  PLUGIN_TEMPLATES,
  type PluginTemplate,
} from '../lib/pluginTemplates';

interface PluginsViewProps {
  plugins: PluginEntry[];
  sessionTokens: Record<string, string>;
  onAddPlugin: (plugin: Omit<PluginEntry, 'id' | 'createdAt'>, authToken?: string) => void;
  onUpdatePlugin: (id: string, patch: Partial<PluginEntry>, authToken?: string) => void;
  onTogglePlugin: (id: string) => void;
  onDeletePlugin: (id: string) => void;
  onRunPlugin: (
    plugin: PluginEntry,
    inputText?: string
  ) => Promise<{ ok: boolean; statusText: string; preview?: string }>;
  onSyncAll: () => void;
}

const KIND_ICON: Record<PluginKind, React.ComponentType<{ className?: string }>> = {
  knowledge: BookOpen,
  webhook: Webhook,
  api: Globe,
  shortcut: ArrowUpRight,
};

const CATEGORIES: Array<'All' | PluginCategory> = [
  'All',
  'Productivity',
  'Automation',
  'Data & API',
  'Smart Home',
  'Custom',
];

export const PluginsView: React.FC<PluginsViewProps> = ({
  plugins,
  sessionTokens,
  onAddPlugin,
  onUpdatePlugin,
  onTogglePlugin,
  onDeletePlugin,
  onRunPlugin,
  onSyncAll,
}) => {
  const [filterCat, setFilterCat] = useState<'All' | PluginCategory>('All');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [runResults, setRunResults] = useState<
    Record<string, { ok: boolean; statusText: string; preview?: string }>
  >({});

  // Form fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<PluginKind>('webhook');
  const [category, setCategory] = useState<PluginCategory>('Automation');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [method, setMethod] = useState<'GET' | 'POST'>('POST');
  const [instructions, setInstructions] = useState('');
  const [samplePayload, setSamplePayload] = useState('');
  const [authToken, setAuthToken] = useState('');

  const enabledCount = useMemo(
    () => plugins.filter((p) => p.enabled).length,
    [plugins]
  );

  const visibleTemplates = useMemo(() => {
    if (filterCat === 'All') return PLUGIN_TEMPLATES;
    return PLUGIN_TEMPLATES.filter((t) => t.category === filterCat);
  }, [filterCat]);

  const visiblePlugins = useMemo(() => {
    if (filterCat === 'All') return plugins;
    return plugins.filter((p) => p.category === filterCat);
  }, [plugins, filterCat]);

  const openFromTemplate = (tpl: PluginTemplate) => {
    setEditingId(null);
    setName(tpl.name);
    setDescription(tpl.description);
    setKind(tpl.kind);
    setCategory(tpl.category);
    setEndpointUrl('');
    setMethod(tpl.defaultMethod || 'POST');
    setInstructions(tpl.defaultInstructions || '');
    setSamplePayload(tpl.defaultPayload || '');
    setAuthToken('');
    setModalOpen(true);
  };

  const openCustomModal = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setKind('webhook');
    setCategory('Custom');
    setEndpointUrl('');
    setMethod('POST');
    setInstructions('');
    setSamplePayload('{\n  "source": "jervise",\n  "message": "{{input}}"\n}');
    setAuthToken('');
    setModalOpen(true);
  };

  const openEditModal = (plugin: PluginEntry) => {
    setEditingId(plugin.id);
    setName(plugin.name);
    setDescription(plugin.description);
    setKind(plugin.kind);
    setCategory(plugin.category);
    setEndpointUrl(plugin.endpointUrl || '');
    setMethod(plugin.method || 'POST');
    setInstructions(plugin.instructions || '');
    setSamplePayload(plugin.samplePayload || '');
    setAuthToken(sessionTokens[plugin.id] || '');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const base = {
      name: name.trim(),
      description: description.trim() || `${PLUGIN_KIND_LABELS[kind]} connector`,
      kind,
      category,
      enabled: true,
      endpointUrl: kind === 'knowledge' ? undefined : endpointUrl.trim() || undefined,
      method: kind === 'api' || kind === 'webhook' ? method : undefined,
      instructions: kind === 'knowledge' ? instructions.trim() : undefined,
      samplePayload:
        (kind === 'api' || kind === 'webhook') && method === 'POST'
          ? samplePayload.trim() || undefined
          : undefined,
      lastSyncedAt: new Date().toISOString(),
    };
    if (editingId) {
      onUpdatePlugin(editingId, base, authToken.trim() || undefined);
    } else {
      onAddPlugin(base, authToken.trim() || undefined);
    }
    setModalOpen(false);
  };

  const handleTestRun = async (plugin: PluginEntry) => {
    setRunningId(plugin.id);
    try {
      const res = await onRunPlugin(plugin, 'Test ping from Jervise');
      setRunResults((prev) => ({ ...prev, [plugin.id]: res }));
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-[#111214] px-5 sm:px-8 py-6">
      <div className="mx-auto max-w-5xl space-y-8 pb-10">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Plugins & Connectors
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Plug in your own rules, webhooks, REST APIs, or shortcuts and sync them directly with Jervise.
              <span className="ml-2 text-zinc-400 dark:text-zinc-500 tabular-nums">
                · {enabledCount} active synced
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onSyncAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sync with Jervise</span>
            </button>
            <button
              type="button"
              onClick={openCustomModal}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-700 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Custom Plugin</span>
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 p-1 w-fit">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilterCat(cat)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                filterCat === cat
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Connected / Synced Plugins */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Connected Plugins
            </h2>
            <span className="text-xs text-zinc-500 tabular-nums">
              {visiblePlugins.length} installed
            </span>
          </div>

          {visiblePlugins.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 py-10 px-6 text-center space-y-2">
              <Plug className="h-5 w-5 mx-auto text-zinc-400" />
              <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                No plugins connected yet
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Pick a template below or add a custom connector to sync it with Jervise chat and voice mode.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visiblePlugins.map((plugin) => {
                const Icon = KIND_ICON[plugin.kind];
                const runInfo = runResults[plugin.id];
                const isRunning = runningId === plugin.id;
                return (
                  <div
                    key={plugin.id}
                    className={`rounded-xl border p-4 space-y-3 transition-colors ${
                      plugin.enabled
                        ? 'border-teal-600/35 bg-zinc-50/70 dark:bg-[#181a1e]'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/30 dark:bg-[#14161a] opacity-80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-600/12 text-teal-700 dark:text-teal-300">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(plugin)}
                            className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 hover:text-teal-600 dark:hover:text-teal-400 text-left truncate block max-w-full"
                          >
                            {plugin.name}
                          </button>
                          <div className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {PLUGIN_KIND_LABELS[plugin.kind]} · {plugin.category} ·{' '}
                            {plugin.enabled ? 'Synced' : 'Paused'}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onTogglePlugin(plugin.id)}
                        aria-pressed={plugin.enabled}
                        aria-label={`Toggle ${plugin.name}`}
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                          plugin.enabled ? 'bg-teal-600' : 'bg-zinc-300 dark:bg-zinc-700'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                            plugin.enabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-400 line-clamp-2">
                      {plugin.description}
                    </p>

                    {runInfo && (
                      <div
                        className={`rounded-lg border px-3 py-2 text-[11px] font-mono break-words ${
                          runInfo.ok
                            ? 'border-teal-600/30 bg-teal-600/8 text-teal-800 dark:text-teal-200'
                            : 'border-rose-500/30 bg-rose-500/8 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        <div>{runInfo.statusText}</div>
                        {runInfo.preview && (
                          <div className="mt-1 line-clamp-3 opacity-85">
                            {runInfo.preview}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-200/70 dark:border-zinc-800/80">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleTestRun(plugin)}
                          disabled={isRunning}
                          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
                        >
                          <Play className="h-3 w-3" />
                          <span>
                            {isRunning
                              ? 'Running...'
                              : plugin.kind === 'shortcut'
                                ? 'Open'
                                : plugin.kind === 'knowledge'
                                  ? 'Sync'
                                  : 'Test'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(plugin)}
                          className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 hover:text-zinc-900 dark:hover:text-zinc-100"
                        >
                          Configure
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeletePlugin(plugin.id)}
                        aria-label={`Remove ${plugin.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Plugin Directory / Templates (Claude-style connector gallery) */}
        <section className="space-y-3 border-t border-zinc-200 dark:border-zinc-800 pt-6">
          <div>
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Available Connectors
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Connect a workflow template and customize it for your daily tasks. Auth tokens stay in session memory only.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleTemplates.map((tpl) => {
              const Icon = KIND_ICON[tpl.kind];
              return (
                <div
                  key={tpl.id}
                  className="flex flex-col justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-[#181a1e] p-4 space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                          {tpl.name}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {PLUGIN_KIND_LABELS[tpl.kind]} · {tpl.category}
                        </div>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                      {tpl.description}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openFromTemplate(tpl)}
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 py-2 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-teal-600/50 hover:text-teal-700 dark:hover:text-teal-300 transition-colors"
                  >
                    Connect
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Add / Edit Plugin Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setModalOpen(false)}
        >
          <form
            onSubmit={handleSave}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#17181c] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 pb-3">
              <div>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                  {editingId ? 'Configure Plugin' : 'Connect Plugin'}
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Enabled plugins sync straight into Jervise’s voice and chat context.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Plugin Type
                </label>
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as PluginKind)}
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
                >
                  <option value="knowledge">Knowledge & Rules</option>
                  <option value="webhook">Webhook (Zapier / n8n / Make)</option>
                  <option value="api">REST API Connector</option>
                  <option value="shortcut">Web App Shortcut</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PluginCategory)}
                  className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
                >
                  <option value="Productivity">Productivity</option>
                  <option value="Automation">Automation</option>
                  <option value="Data & API">Data & API</option>
                  <option value="Smart Home">Smart Home</option>
                  <option value="Custom">Custom</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. My Shop Inventory, Daily Routine, Zapier Mailer"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                When should Jervise use this?
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Trigger when I say log expense or send invoice alert"
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
            </div>

            {kind === 'knowledge' ? (
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Instructions / Knowledge to sync
                </label>
                <textarea
                  rows={5}
                  required
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Write your rules, business details, schedule, or notes that Jervise should always keep in mind..."
                  className="w-full resize-none rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
                />
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Endpoint / App URL
                  </label>
                  <input
                    type="url"
                    required
                    value={endpointUrl}
                    onChange={(e) => setEndpointUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
                  />
                </div>

                {(kind === 'webhook' || kind === 'api') && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          HTTP Method
                        </label>
                        <select
                          value={method}
                          onChange={(e) =>
                            setMethod(e.target.value === 'GET' ? 'GET' : 'POST')
                          }
                          className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
                        >
                          <option value="POST">POST (Send JSON)</option>
                          <option value="GET">GET (Fetch Data)</option>
                        </select>
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          Optional Bearer Token (session only)
                        </label>
                        <input
                          type="password"
                          value={authToken}
                          onChange={(e) => setAuthToken(e.target.value)}
                          placeholder="Not saved to disk"
                          autoComplete="off"
                          className="w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
                        />
                      </div>
                    </div>

                    {method === 'POST' && (
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          JSON Payload Template (use {'{{input}}'} for voice/chat text)
                        </label>
                        <textarea
                          rows={3}
                          value={samplePayload}
                          onChange={(e) => setSamplePayload(e.target.value)}
                          className="w-full resize-none rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
                        />
                      </div>
                    )}
                  </>
                )}
              </>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700"
              >
                {editingId ? 'Save & Sync' : 'Connect & Sync'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
