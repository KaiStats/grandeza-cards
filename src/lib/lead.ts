// Contact exchange: what a visitor may send. The database checks the same rules again.
import { normalizePhone } from './studio-form';

export type LeadError = 'name' | 'email' | 'phone' | 'contact' | 'consent' | 'busy' | 'closed' | 'failed';
export type Lead = { name: string; email: string | null; phone: string | null; company: string | null; message: string | null };

const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u2028-\u202e\u2066-\u2069]/;
const MESSAGE_CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/; // keeps line breaks
const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/;
const PHONE = /^\+[1-9]\d{6,14}$/;
export const SOURCES = ['nfc', 'qr', 'link'] as const;

const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

export function readLead(form: FormData): { lead: Lead } | { error: LeadError } {
  const name = field(form, 'name').replace(/\s+/g, ' ');
  if (!name || name.length > 120 || CONTROL.test(name)) return { error: 'name' };
  const email = field(form, 'email').toLowerCase() || null;
  if (email && (email.length > 254 || !EMAIL.test(email))) return { error: 'email' };
  const phone = field(form, 'phone') ? normalizePhone(field(form, 'phone')) : null;
  if (phone && !PHONE.test(phone)) return { error: 'phone' };
  if (!email && !phone) return { error: 'contact' };
  const company = field(form, 'company').replace(/\s+/g, ' ').slice(0, 120) || null;
  if (company && CONTROL.test(company)) return { error: 'name' };
  const message = field(form, 'message').replace(/\r\n?/g, '\n').slice(0, 1000) || null;
  if (message && MESSAGE_CONTROL.test(message)) return { error: 'failed' };
  if (form.get('consent') !== 'yes') return { error: 'consent' };
  return { lead: { name, email, phone, company, message } };
}

export const leadSource = (v: unknown) => SOURCES.find((s) => s === v) ?? 'link';
