import type { PluginCategory, PluginEntry, PluginKind } from '../types';

export interface PluginTemplate {
  id: string;
  name: string;
  description: string;
  kind: PluginKind;
  category: PluginCategory;
  defaultMethod?: 'GET' | 'POST';
  placeholderUrl?: string;
  defaultInstructions?: string;
  defaultPayload?: string;
}

export const PLUGIN_TEMPLATES: PluginTemplate[] = [
  {
    id: 'tpl-knowledge',
    name: 'Personal Instructions & Rules',
    description:
      'Plug in custom knowledge, business SOPs, study notes, or habits that Jervise remembers and follows in every chat and voice reply.',
    kind: 'knowledge',
    category: 'Productivity',
    defaultInstructions:
      'Always answer concisely. Prioritize morning focus tasks before 12 PM. Remember my work hours are 10 AM to 6 PM IST.',
  },
  {
    id: 'tpl-zapier-n8n',
    name: 'n8n / Zapier / Make Webhook',
    description:
      'Connect any workflow automation webhook URL so Jervise can trigger tasks, alerts, emails, or logs directly from your voice.',
    kind: 'webhook',
    category: 'Automation',
    defaultMethod: 'POST',
    placeholderUrl: 'https://hooks.zapier.com/hooks/catch/...',
    defaultPayload: '{\n  "source": "jervise",\n  "message": "{{input}}"\n}',
  },
  {
    id: 'tpl-rest-api',
    name: 'REST API Data Connector',
    description:
      'Connect any public HTTPS JSON API (weather, currency rates, status checks, CRM feeds) and fetch live responses from Jervise.',
    kind: 'api',
    category: 'Data & API',
    defaultMethod: 'GET',
    placeholderUrl: 'https://api.example.com/v1/status',
  },
  {
    id: 'tpl-smart-home',
    name: 'Smart Home / IoT Webhook',
    description:
      'Link a public Home Assistant, IFTTT, or cloud relay webhook so Jervise can toggle lights, fans, or scenes on command.',
    kind: 'webhook',
    category: 'Smart Home',
    defaultMethod: 'POST',
    placeholderUrl: 'https://maker.ifttt.com/trigger/lights_on/with/key/...',
    defaultPayload: '{\n  "value1": "{{input}}"\n}',
  },
  {
    id: 'tpl-crm-sheets',
    name: 'Sheets / CRM Logger',
    description:
      'Send quick voice notes, expenses, or leads straight to a Google Apps Script web app or CRM webhook endpoint.',
    kind: 'webhook',
    category: 'Productivity',
    defaultMethod: 'POST',
    placeholderUrl: 'https://script.google.com/macros/s/.../exec',
    defaultPayload: '{\n  "entry": "{{input}}",\n  "source": "Jervise"\n}',
  },
  {
    id: 'tpl-shortcut',
    name: 'Web App / Dashboard Shortcut',
    description:
      'Plug in your favorite dashboard, Notion page, GitHub repo, or tool URL to launch it instantly with a voice command.',
    kind: 'shortcut',
    category: 'Productivity',
    placeholderUrl: 'https://notion.so/...',
  },
];

export const DEFAULT_PLUGINS: PluginEntry[] = [];

export const PLUGIN_KIND_LABELS: Record<PluginKind, string> = {
  knowledge: 'Knowledge & Rules',
  webhook: 'Webhook',
  api: 'REST API',
  shortcut: 'App Shortcut',
};
