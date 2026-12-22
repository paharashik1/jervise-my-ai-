import type { ContactEntry, MessageAppType } from '../types';

function makeContactId(): string {
  return `ct_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function isContactPickerSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'contacts' in navigator &&
    typeof (navigator as unknown as { contacts?: { select?: unknown } }).contacts
      ?.select === 'function'
  );
}

/**
 * Clean phone number for tel: and wa.me/ links.
 * For 10-digit Indian mobile numbers without country code, adds 91 for WhatsApp links.
 */
export function normalizePhoneDigits(raw: string, forWhatsApp = false): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (forWhatsApp && digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }
  if (forWhatsApp && digits.length === 11 && digits.startsWith('0')) {
    return `91${digits.slice(1)}`;
  }
  return digits;
}

export function formatPhoneForTel(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function buildCallUri(phone: string): string {
  const formatted = formatPhoneForTel(phone);
  return formatted ? `tel:${formatted}` : '';
}

export function buildMessageUri(
  app: MessageAppType,
  contact: { phone?: string; email?: string; contactName?: string },
  text: string
): string {
  const encoded = encodeURIComponent(text || '');
  if (app === 'whatsapp') {
    const waDigits = normalizePhoneDigits(contact.phone || '', true);
    if (waDigits) {
      return encoded
        ? `https://wa.me/${waDigits}?text=${encoded}`
        : `https://wa.me/${waDigits}`;
    }
    return encoded ? `https://wa.me/?text=${encoded}` : 'https://wa.me/';
  }
  if (app === 'sms') {
    const tel = formatPhoneForTel(contact.phone || '');
    return encoded ? `sms:${tel}?body=${encoded}` : `sms:${tel}`;
  }
  if (app === 'email') {
    const to = (contact.email || '').trim();
    const subject = encodeURIComponent(`Message from Jervise`);
    return `mailto:${to}?subject=${subject}&body=${encoded}`;
  }
  if (app === 'telegram') {
    const tel = formatPhoneForTel(contact.phone || '');
    return encoded
      ? `https://t.me/share/url?url=&text=${encoded}`
      : tel
        ? `https://t.me/+${tel.replace(/^\+/, '')}`
        : 'https://t.me/';
  }
  return '';
}

export function matchContact(
  query: string,
  contacts: ContactEntry[]
): ContactEntry | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const qDigits = q.replace(/\D/g, '');

  // 1. Exact name or relation match
  const exact = contacts.find(
    (c) =>
      c.name.toLowerCase() === q ||
      (c.relation && c.relation.toLowerCase() === q)
  );
  if (exact) return exact;

  // 2. Starts-with match
  const starts = contacts.find(
    (c) =>
      c.name.toLowerCase().startsWith(q) ||
      (c.relation && c.relation.toLowerCase().startsWith(q))
  );
  if (starts) return starts;

  // 3. Contains match (name, relation, email, or phone digits)
  const partial = contacts.find((c) => {
    if (c.name.toLowerCase().includes(q)) return true;
    if (c.relation && c.relation.toLowerCase().includes(q)) return true;
    if (c.email && c.email.toLowerCase().includes(q)) return true;
    if (qDigits.length >= 4 && c.phone.replace(/\D/g, '').includes(qDigits)) {
      return true;
    }
    return false;
  });
  if (partial) return partial;

  // 4. Reverse word match ("Rahul Sharma ji" matching "Rahul")
  const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
  for (const tok of tokens) {
    const byToken = contacts.find(
      (c) =>
        c.name.toLowerCase().includes(tok) ||
        (c.relation && c.relation.toLowerCase().includes(tok))
    );
    if (byToken) return byToken;
  }

  return null;
}

export function dedupeContacts(
  existing: ContactEntry[],
  incoming: ContactEntry[]
): ContactEntry[] {
  const byKey = new Map<string, ContactEntry>();
  for (const c of existing) {
    const key = normalizePhoneDigits(c.phone) || c.name.toLowerCase().trim();
    byKey.set(key, c);
  }
  for (const c of incoming) {
    const key = normalizePhoneDigits(c.phone) || c.name.toLowerCase().trim();
    if (!key) continue;
    const prev = byKey.get(key);
    byKey.set(key, prev ? { ...prev, ...c, id: prev.id } : c);
  }
  return Array.from(byKey.values()).sort((a, b) => {
    if (Boolean(a.favorite) !== Boolean(b.favorite)) {
      return a.favorite ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });
}

/**
 * Native Android Chrome Contact Picker API
 */
export async function pickDeviceContacts(): Promise<{
  contacts: ContactEntry[];
  error?: string;
}> {
  if (!isContactPickerSupported()) {
    return {
      contacts: [],
      error:
        'Direct contact sync works on Android Chrome/Edge. On desktop or iOS, export your contacts as .vcf or .csv and click Import.',
    };
  }
  try {
    const contactsApi = (
      navigator as unknown as {
        contacts: {
          select: (
            props: string[],
            opts?: { multiple?: boolean }
          ) => Promise<
            Array<{ name?: string[]; tel?: string[]; email?: string[] }>
          >;
        };
      }
    ).contacts;
    const picked = await contactsApi.select(['name', 'tel', 'email'], {
      multiple: true,
    });
    const now = new Date().toISOString();
    const mapped: ContactEntry[] = picked
      .map((item) => ({
        id: makeContactId(),
        name: (item.name?.[0] || 'Unnamed').trim(),
        phone: (item.tel?.[0] || '').trim(),
        email: item.email?.[0]?.trim() || undefined,
        source: 'device' as const,
        syncedAt: now,
      }))
      .filter((c) => c.phone || c.email);
    return { contacts: mapped };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Contact picker cancelled.';
    return { contacts: [], error: msg };
  }
}

/**
 * Parse real exported vCard (.vcf) phone contacts
 */
export function parseVcfText(raw: string): ContactEntry[] {
  const now = new Date().toISOString();
  const blocks = raw.split(/BEGIN:VCARD/i).slice(1);
  const out: ContactEntry[] = [];

  for (const block of blocks) {
    const lines = block.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    let name = '';
    let phone = '';
    let email = '';

    for (const line of lines) {
      if (/^FN[;:]/i.test(line)) {
        name = line.split(':').slice(1).join(':').trim();
      } else if (!name && /^N[;:]/i.test(line)) {
        const parts = line
          .split(':')
          .slice(1)
          .join(':')
          .split(';')
          .map((p) => p.trim())
          .filter(Boolean);
        name = parts.reverse().join(' ');
      } else if (!phone && /^TEL[;:]/i.test(line)) {
        phone = line.split(':').slice(1).join(':').trim();
      } else if (!email && /^EMAIL[;:]/i.test(line)) {
        email = line.split(':').slice(1).join(':').trim();
      }
    }

    if (name && (phone || email)) {
      out.push({
        id: makeContactId(),
        name,
        phone,
        email: email || undefined,
        source: 'vcf',
        syncedAt: now,
      });
    }
  }
  return out;
}

/**
 * Parse Google Contacts / simple CSV exports
 */
export function parseCsvContacts(raw: string): ContactEntry[] {
  const now = new Date().toISOString();
  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];

  const splitCsvLine = (line: string) => {
    const cols: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  };

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const nameIdx = headers.findIndex((h) => h === 'name' || h.includes('first name'));
  const lastIdx = headers.findIndex((h) => h.includes('last name'));
  const phoneIdx = headers.findIndex(
    (h) => h.includes('phone') || h.includes('mobile') || h.includes('tel')
  );
  const emailIdx = headers.findIndex((h) => h.includes('e-mail') || h.includes('email'));

  const out: ContactEntry[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const first = nameIdx >= 0 ? cols[nameIdx] || '' : cols[0] || '';
    const last = lastIdx >= 0 && lastIdx !== nameIdx ? cols[lastIdx] || '' : '';
    const name = `${first} ${last}`.trim();
    const phone = phoneIdx >= 0 ? cols[phoneIdx] || '' : cols[1] || '';
    const email = emailIdx >= 0 ? cols[emailIdx] || '' : '';
    if (name && (phone || email)) {
      out.push({
        id: makeContactId(),
        name,
        phone,
        email: email || undefined,
        source: 'vcf',
        syncedAt: now,
      });
    }
  }
  return out;
}

/**
 * Multilingual instant confirmation detection (Hindi, Hinglish, Bengali, Banglish, English)
 */
export function detectConfirmationReply(
  text: string
): 'confirm' | 'cancel' | null {
  const clean = text
    .toLowerCase()
    .replace(/[.,!?;:"'()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || clean.split(' ').length > 7) return null;

  const cancelPatterns = [
    /\b(no|nope|nah|cancel|stop|abort|don'?t|never mind)\b/,
    /\b(nahi|nhi|na|mat|ruko|rehne do|mat karo|band karo|cancel karo)\b/,
    /(ना|नहीं|मत करो|रुक जाओ|रहने दो|ক্যানসেল|করো না|থাক|না)/,
  ];
  if (cancelPatterns.some((re) => re.test(clean))) return 'cancel';

  const confirmPatterns = [
    /\b(yes|yeah|yep|yup|sure|ok|okay|confirm|proceed|go ahead|do it|call now|send it|send)\b/,
    /\b(haan|han|ha|ji|bilkul|kar do|kardo|laga do|lagado|bhej do|bhejdo|theek hai|thik hai|chalu karo|daal do|haanji)\b/,
    /(हाँ|हां|जी|बिल्कुल|कर दो|लगा दो|भेज दो|ठीक है|হ্যাঁ|হ্যা|ঠিক আছে|করো|পাঠিয়ে দাও|পাঠাও|কল করো|করে দাও)/,
  ];
  if (confirmPatterns.some((re) => re.test(clean))) return 'confirm';

  return null;
}
