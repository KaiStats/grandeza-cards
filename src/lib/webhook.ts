import 'server-only';
import { createHmac } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

// Outbound lead webhooks. The URL is chosen by a tenant, so the server must never be steered at
// internal addresses (cloud metadata, localhost, private networks).

// Everything that isn't globally routable unicast. BlockList also matches IPv4-mapped IPv6 in any spelling.
const BLOCKED = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) BLOCKED.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['100::', 64], ['2001::', 23],
  ['2001:db8::', 32], ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) BLOCKED.addSubnet(net, bits, 'ipv6');

/** True only for globally routable unicast addresses. */
export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 0) return false;
  if (family === 6) {
    const mapped = new URL(`http://[${ip}]`).hostname.match(/^\[::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})\]$/);
    if (mapped) { // ::ffff:a.b.c.d in hex form: judge the IPv4 address it carries
      const n = (parseInt(mapped[1], 16) << 16) | parseInt(mapped[2], 16);
      return isPublicAddress([24, 16, 8, 0].map((sh) => (n >>> sh) & 255).join('.'));
    }
  }
  return !BLOCKED.check(ip, family === 4 ? 'ipv4' : 'ipv6');
}

export type SafeUrl = { ok: true; url: URL } | { ok: false; reason: string };

/** https on port 443 to a host that resolves only to public addresses. */
export async function checkWebhookUrl(raw: string): Promise<SafeUrl> {
  if (!URL.canParse(raw)) return { ok: false, reason: 'That isn’t a valid URL.' };
  const url = new URL(raw);
  if (url.protocol !== 'https:') return { ok: false, reason: 'Use an https:// URL.' };
  if (url.username || url.password) return { ok: false, reason: 'Remove the user name or password from the URL.' };
  if (url.port && url.port !== '443') return { ok: false, reason: 'Use the standard https port.' };
  const host = url.hostname.replace(/^\[|\]$/g, '');
  try {
    const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true, verbatim: true });
    if (addrs.length === 0 || !addrs.every((a) => isPublicAddress(a.address))) {
      return { ok: false, reason: 'That address points at a private network.' };
    }
  } catch {
    return { ok: false, reason: 'That host name doesn’t resolve.' };
  }
  return { ok: true, url };
}

/** `t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">`, the same scheme Stripe uses. */
export function sign(secret: string, body: string, at = Math.floor(Date.now() / 1000)): string {
  return `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')}`;
}

// Resolve, refuse if any address is private, and connect to exactly what was checked (no rebinding window).
const guardedLookup: LookupFunction = (host, options, done) => {
  lookup(host, { all: true, verbatim: true }).then((addrs) => {
    if (addrs.length === 0 || !addrs.every((a) => isPublicAddress(a.address))) {
      done(new Error('private address'), '', 0);
    } else if (options.all) {
      (done as unknown as (e: null, a: typeof addrs) => void)(null, addrs);
    } else {
      done(null, addrs[0].address, addrs[0].family);
    }
  }, (err: NodeJS.ErrnoException) => done(err, '', 0));
};

const TIMEOUT_MS = 5000;

/** POST once, no redirects, 5 s budget, response body discarded. Returns the HTTP status, or 0 with a reason. */
export async function post(rawUrl: string, secret: string, payload: unknown): Promise<{ status: number; error: string | null }> {
  const safe = await checkWebhookUrl(rawUrl); // friendly early answer; the connection re-checks below
  if (!safe.ok) return { status: 0, error: safe.reason };
  const body = JSON.stringify(payload);
  return new Promise((resolve) => {
    const req = request(safe.url, {
      method: 'POST',
      lookup: guardedLookup,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body),
        'User-Agent': 'GrandezaCards-Webhook/1', 'Grandeza-Signature': sign(secret, body),
      },
    }, (res) => {
      res.resume(); // discard the body; redirects (3xx) are reported, never followed
      const status = res.statusCode ?? 0;
      resolve({ status, error: status >= 200 && status < 300 ? null : `Answered ${status}` });
    });
    req.on('error', (err) => resolve({
      status: 0,
      error: err.name === 'AbortError' ? `Timed out after ${TIMEOUT_MS / 1000} s` : err.message === 'private address' ? 'That address points at a private network.' : 'Could not connect',
    }));
    req.end(body);
  });
}
