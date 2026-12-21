import { describe, expect, test } from 'vitest';
import { leadSource, readLead } from '@/lib/lead';

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ name: 'Ana Ruiz', email: 'Ana@Example.com', consent: 'yes', ...fields })) f.set(k, v);
  return f;
};

describe('readLead', () => {
  test('normalises a friendly submission', () => {
    expect(readLead(form({ phone: '(702) 555-0100', company: '  Acme   HVAC ', message: 'Hi\r\nthere' }))).toEqual({
      lead: { name: 'Ana Ruiz', email: 'ana@example.com', phone: '+17025550100', company: 'Acme HVAC', message: 'Hi\nthere' },
    });
  });

  test('needs a name, a way to reply and explicit consent', () => {
    expect(readLead(form({ name: '   ' }))).toEqual({ error: 'name' });
    expect(readLead(form({ email: '', phone: '' }))).toEqual({ error: 'contact' });
    expect(readLead(form({ consent: '' }))).toEqual({ error: 'consent' });
    expect(readLead(form({ consent: 'on' }))).toEqual({ error: 'consent' });
  });

  test('refuses malformed or disguised input', () => {
    expect(readLead(form({ email: 'ana@' }))).toEqual({ error: 'email' });
    expect(readLead(form({ email: 'a b@example.com' }))).toEqual({ error: 'email' });
    expect(readLead(form({ phone: '555-0100' }))).toEqual({ error: 'phone' });
    expect(readLead(form({ name: 'Ana\u202eevil' }))).toEqual({ error: 'name' });
    expect(readLead(form({ name: 'x'.repeat(121) }))).toEqual({ error: 'name' });
    expect(readLead(form({ message: 'bell\u0007' }))).toEqual({ error: 'failed' });
  });

  test('source is one of the known values', () => {
    expect(leadSource('nfc')).toBe('nfc');
    expect(leadSource('qr')).toBe('qr');
    expect(leadSource('javascript:')).toBe('link');
    expect(leadSource(null)).toBe('link');
  });
});

test('CSV cells are quoted and cannot run as spreadsheet formulas', async () => {
  const { csvCell } = await import('@/app/dashboard/leads/statuses');
  expect(csvCell('=HYPERLINK("http://evil","x")')).toBe(`"'=HYPERLINK(""http://evil"",""x"")"`);
  expect(csvCell('+1 702')).toBe(`"'+1 702"`);
  expect(csvCell('+17025550100')).toBe('"+17025550100"');
  expect(csvCell('@SUM(A1)')).toBe(`"'@SUM(A1)"`);
  expect(csvCell('a,b\nc')).toBe('"a,b\nc"');
  expect(csvCell(null)).toBe('""');
});
