import { expect, test } from 'vitest';
import { qualify } from '@/app/dashboard/leads/qualify';

const services = ['Grandeza Scan', 'Grandeza Hardening', 'Grandeza Protected Intake'];
const base = { source: 'link', email: 'a@example.com', phone: null, company: null, message: null };

test('a bare link submission is cold, with nothing claimed', () => {
  expect(qualify(base, services)).toEqual({ score: 0, temperature: 'cold', reasons: [] });
});

test('met in person, full details and a specific, urgent ask is hot, and says why', () => {
  const q = qualify({ ...base, source: 'nfc', phone: '+17025550100', company: 'Acme HVAC',
    message: 'Can we get a quote for the hardening this week?' }, services);
  expect(q.temperature).toBe('hot');
  expect(q.score).toBe(100);
  expect(q.reasons).toEqual(expect.arrayContaining(['Met in person (tapped the card)', 'Asked about one of your services', 'Mentions timing or price']));
});

test('a QR scan with a message is warm; Spanish urgency counts', () => {
  expect(qualify({ ...base, source: 'qr', message: 'Hola, ¿me pueden dar precio?' }, services))
    .toMatchObject({ temperature: 'warm', score: 15 + 15 + 15 });
});

test('naming the brand alone is not asking about a service', () => {
  expect(qualify({ ...base, message: 'Saw the Grandeza card at the expo' }, services).reasons).not.toContain('Asked about one of your services');
  expect(qualify({ ...base, message: 'Interested in protected intake' }, services).reasons).toContain('Asked about one of your services');
});

test('short service words do not match by accident', () => {
  expect(qualify({ ...base, message: 'scanning the room for a friend' }, ['Scan']).reasons).not.toContain('Asked about one of your services');
});
