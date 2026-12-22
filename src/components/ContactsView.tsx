import React, { useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Mic,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { ContactEntry, MessageAppType } from '../types';
import { isContactPickerSupported } from '../lib/contacts';

interface ContactsViewProps {
  contacts: ContactEntry[];
  onSyncFromDevice: () => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
  onAddContact: (entry: {
    name: string;
    phone: string;
    email?: string;
    relation?: string;
  }) => void;
  onToggleFavorite: (id: string) => void;
  onDeleteContact: (id: string) => void;
  onRequestCall: (contact: ContactEntry) => void;
  onRequestMessage: (
    contact: ContactEntry,
    app: MessageAppType,
    messageType: 'text' | 'voice'
  ) => void;
}

export const ContactsView: React.FC<ContactsViewProps> = ({
  contacts,
  onSyncFromDevice,
  onImportFile,
  onAddContact,
  onToggleFavorite,
  onDeleteContact,
  onRequestCall,
  onRequestMessage,
}) => {
  const [query, setQuery] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState('');
  const [email, setEmail] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const pickerSupported = isContactPickerSupported();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.relation && c.relation.toLowerCase().includes(q)) ||
        (c.email && c.email.toLowerCase().includes(q))
    );
  }, [contacts, query]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await onSyncFromDevice();
    } finally {
      setSyncing(false);
    }
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || (!phone.trim() && !email.trim())) return;
    onAddContact({
      name: name.trim(),
      phone: phone.trim(),
      relation: relation.trim() || undefined,
      email: email.trim() || undefined,
    });
    setName('');
    setPhone('');
    setRelation('');
    setEmail('');
    setAddOpen(false);
  };

  return (
    <div className="h-full overflow-y-auto bg-white dark:bg-[#111214] px-5 sm:px-8 py-6">
      <div className="mx-auto max-w-4xl space-y-6 pb-10">
        {/* Header */}
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-200 dark:border-zinc-800 pb-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Contacts
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Sync your phone contact list so Jervise can call after confirming or message anyone on WhatsApp and SMS.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing...' : 'Sync Phone Contacts'}</span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import .vcf / .csv</span>
            </button>
            <button
              type="button"
              onClick={() => setAddOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".vcf,.vcard,.csv,text/vcard,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onImportFile(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        {/* Browser capability note (honest & clean) */}
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {pickerSupported
            ? 'Direct phone contact picker is supported on this browser · Tap Sync Phone Contacts to select people.'
            : 'Direct phone contact picker runs on Android Chrome/Edge · On desktop or iOS, export contacts as .vcf or .csv and import above, or add numbers manually.'}{' '}
          · Calls always ask for your confirmation first.
        </p>

        {/* Inline add form */}
        {addOpen && (
          <form
            onSubmit={handleAddSubmit}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#181a1e] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
                <UserPlus className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                <span>Add Contact</span>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                aria-label="Close add contact form"
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name (e.g. Rahul Sharma)"
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
              <input
                type="tel"
                required={!email.trim()}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Phone number (e.g. +91 98765 43210)"
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
              <input
                type="text"
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                placeholder="Nickname / relation (e.g. Mom, Bhai, Boss)"
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email (optional)"
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-3.5 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700"
              >
                Save Contact
              </button>
            </div>
          </form>
        )}

        {/* Search */}
        {contacts.length > 0 && (
          <div className="flex items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, relation, or phone..."
                className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#181a1e] pl-9 pr-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-teal-500"
              />
            </div>
            <span className="text-xs text-zinc-500 tabular-nums whitespace-nowrap">
              {filtered.length} contact{filtered.length === 1 ? '' : 's'}
            </span>
          </div>
        )}

        {/* Empty state */}
        {contacts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 py-14 px-6 text-center space-y-3">
            <h2 className="text-base font-medium text-zinc-900 dark:text-zinc-100">
              No contacts synced yet
            </h2>
            <p className="mx-auto max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              Sync from your phone on Android, import a .vcf or .csv contact export, or add your frequent people manually. Then just say “Rahul ko call karo” or “Mom ko WhatsApp message bhejo”.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void handleSync()}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-xs font-medium text-white hover:bg-teal-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Sync Phone Contacts</span>
              </button>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Manually</span>
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-zinc-500">
            No contacts match “{query}”.
          </p>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            {filtered.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 bg-zinc-50/40 dark:bg-[#181a1e] hover:bg-zinc-100/70 dark:hover:bg-zinc-800/40 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(c.id)}
                    aria-label={c.favorite ? 'Remove favorite' : 'Mark favorite'}
                    className={`shrink-0 ${
                      c.favorite
                        ? 'text-amber-500'
                        : 'text-zinc-300 dark:text-zinc-600 hover:text-amber-400'
                    }`}
                  >
                    <Star className={`h-4 w-4 ${c.favorite ? 'fill-current' : ''}`} />
                  </button>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                      {c.name}
                      {c.relation && (
                        <span className="ml-2 text-xs font-normal text-zinc-500 dark:text-zinc-400">
                          · {c.relation}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums truncate">
                      {c.phone || c.email}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>
                        {c.source === 'device'
                          ? 'Synced'
                          : c.source === 'vcf'
                            ? 'Imported'
                            : 'Manual'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {c.phone && (
                    <>
                      <button
                        type="button"
                        onClick={() => onRequestCall(c)}
                        title={`Call ${c.name} (asks confirmation)`}
                        aria-label={`Call ${c.name}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-teal-600/10 hover:border-teal-600/40 hover:text-teal-700 dark:hover:text-teal-300 transition-colors"
                      >
                        <Phone className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Call</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestMessage(c, 'whatsapp', 'text')}
                        title={`WhatsApp text to ${c.name}`}
                        aria-label={`WhatsApp text to ${c.name}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:bg-emerald-600/10 hover:border-emerald-600/40 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors"
                      >
                        <MessageSquare className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRequestMessage(c, 'whatsapp', 'voice')}
                        title={`Send voice note to ${c.name} on WhatsApp`}
                        aria-label={`Voice note to ${c.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-amber-500/10 hover:border-amber-500/40 hover:text-amber-600 dark:hover:text-amber-300 transition-colors"
                      >
                        <Mic className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteContact(c.id)}
                    title={`Remove ${c.name}`}
                    aria-label={`Remove ${c.name}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
