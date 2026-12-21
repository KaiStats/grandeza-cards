export const LEAD_STATUSES = ['new', 'held', 'contacted', 'qualified', 'closed'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const STATUS_LABELS: Record<LeadStatus, string> = { new: 'New', held: 'Held (unusual volume)', contacted: 'Contacted', qualified: 'Qualified', closed: 'Closed' };
export const SOURCE_LABELS: Record<string, string> = { nfc: 'NFC tap', qr: 'QR scan', link: 'Link' };

export type LeadRow = {
  id: string; name: string; email: string | null; phone: string | null; company: string | null; message: string | null;
  source: string; status: LeadStatus; consent_statement: string; consented_at: string; created_at: string;
  digital_profiles: { slug: string } | null;
};
export const LEAD_COLUMNS = 'id, name, email, phone, company, message, source, status, consent_statement, consented_at, created_at, digital_profiles(slug)';

// Fixed format and zone so the server's locale never changes what members read.
export const when = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(iso)) + ' UTC';

// Spreadsheet apps run cells that start with = + - @ (or tab/CR) as formulas: prefix them with '.
export const csvCell = (v: string | null | undefined) => {
  const s = v ?? '';
  const safe = /^[=+\-@\t\r]/.test(s) && !/^\+\d{7,15}$/.test(s) ? `'${s}` : s; // E.164 phones stay as they are
  return `"${safe.replaceAll('"', '""')}"`;
};
