import { createHmac } from 'node:crypto';
import { describe, expect, test, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { checkWebhookUrl, isPublicAddress, sign } = await import('@/lib/webhook');

describe('webhook address guard', () => {
  test('refuses private, loopback, link-local and metadata addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254',
      '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1',
      '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::127.0.0.1', '2002:7f00:1::', '64:ff9b::a9fe:a9fe', '192.0.2.1', '198.18.0.1']) {
      expect(isPublicAddress(ip), ip).toBe(false);
    }
  });

  test('accepts public addresses', () => {
    for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111']) expect(isPublicAddress(ip), ip).toBe(true);
  });

  test('refuses non-https, credentials, odd ports and literal private hosts', async () => {
    expect(await checkWebhookUrl('http://hooks.example.com')).toMatchObject({ ok: false });
    expect(await checkWebhookUrl('https://u:p@hooks.example.com')).toMatchObject({ ok: false });
    expect(await checkWebhookUrl('https://hooks.example.com:8443/x')).toMatchObject({ ok: false });
    expect(await checkWebhookUrl('https://169.254.169.254/latest/meta-data')).toMatchObject({ ok: false });
    expect(await checkWebhookUrl('https://[::1]/x')).toMatchObject({ ok: false });
    expect(await checkWebhookUrl('https://[::ffff:127.0.0.1]/')).toMatchObject({ ok: false });
    expect(await checkWebhookUrl('https://[::ffff:a9fe:a9fe]/')).toMatchObject({ ok: false });
    expect(await checkWebhookUrl('https://2130706433/')).toMatchObject({ ok: false });
    expect(await checkWebhookUrl('https://localhost/x')).toMatchObject({ ok: false });
  });
});

test('signature is HMAC-SHA256 over "timestamp.body", verifiable by the receiver', () => {
  const header = sign('whsec_test', '{"a":1}', 1_800_000_000);
  const expected = createHmac('sha256', 'whsec_test').update('1800000000.{"a":1}').digest('hex');
  expect(header).toBe(`t=1800000000,v1=${expected}`);
});
