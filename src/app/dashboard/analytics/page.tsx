import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { currentUser, myOrganizations, serverClient } from '@/lib/auth';
import { RANGES, summarize, type DailyRow } from './summary';

export const metadata: Metadata = { title: 'Analytics · Grandeza Cards', robots: { index: false } };

const DAY_MS = 86_400_000;
const shortDay = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(iso));

export default function AnalyticsPage({ searchParams }: PageProps<'/dashboard/analytics'>) {
  return (
    <main className="home dash">
      <Suspense fallback={<p className="lede">Loading analytics…</p>}>
        <Analytics searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Analytics({ searchParams }: Pick<PageProps<'/dashboard/analytics'>, 'searchParams'>) {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard/analytics');
  const { org, days: wanted } = await searchParams;
  const { current } = await myOrganizations(user, org);
  if (!current) return <><h1>Analytics</h1><p className="lede">You’re not on a team yet.</p></>;
  const orgId = current.organizations.id;
  const days = RANGES.find((r) => String(r) === wanted) ?? 30;
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - (days - 1) * DAY_MS);
  const { data, error } = await (await serverClient()).rpc('analytics_daily', { org: orgId, since: since.toISOString() });
  if (error) throw new Error(`analytics: ${error.message}`);
  const s = summarize((data ?? []) as DailyRow[], days, now);
  const peak = Math.max(1, ...s.series.map((d) => d.n));

  return (
    <>
      <h1>Analytics</h1>
      <p className="lede">
        What visitors did on {current.organizations.name}’s cards. Counted without cookies or any visitor identifier, so
        one person opening a card twice counts twice. Days are UTC.
      </p>
      <nav className="tabs" aria-label="Time range">
        {RANGES.map((r) => (
          <Link key={r} href={`/dashboard/analytics?org=${orgId}&days=${r}`} aria-current={r === days ? 'page' : undefined}>Last {r} days</Link>
        ))}
      </nav>

      <div className="tiles">
        <div className="tile"><span className="tile-n">{s.opens}</span><span>Card opens</span></div>
        <div className="tile"><span className="tile-n">{s.bySource.nfc}</span><span>from NFC taps</span></div>
        <div className="tile"><span className="tile-n">{s.bySource.qr}</span><span>from QR scans</span></div>
        <div className="tile"><span className="tile-n">{s.saveRate === null ? '–' : `${s.saveRate}%`}</span><span>saved the contact</span></div>
      </div>

      <section className="chart" aria-labelledby="opens-title">
        <h2 id="opens-title">Card opens per day</h2>
        <ol className="bars" style={{ gridTemplateColumns: `repeat(${days}, 1fr)` }}>
          {s.series.map((d) => (
            <li key={d.day} tabIndex={0} aria-label={`${shortDay(d.day)}: ${d.n} opens`}>
              <span className="bar" style={{ height: `${(d.n / peak) * 100}%` }} />
              <span className="tip" aria-hidden="true">{shortDay(d.day)} · {d.n}</span>
            </li>
          ))}
        </ol>
        <div className="axis" aria-hidden="true"><span>{shortDay(s.series[0].day)}</span><span>peak {peak === 1 && s.opens === 0 ? 0 : peak}</span><span>{shortDay(s.series.at(-1)!.day)}</span></div>
        <details className="table-view">
          <summary>Show as a table</summary>
          <table>
            <thead><tr><th scope="col">Day (UTC)</th><th scope="col">Opens</th></tr></thead>
            <tbody>{s.series.map((d) => <tr key={d.day}><td>{shortDay(d.day)}</td><td>{d.n}</td></tr>)}</tbody>
          </table>
        </details>
      </section>

      <section aria-labelledby="actions-title">
        <h2 id="actions-title" className="section-label">What visitors did next</h2>
        <ul className="rows">
          {s.actions.map((a) => <li key={a.kind}><span>{a.label}</span><strong>{a.n}</strong></li>)}
        </ul>
        <p className="hint">Opened by link (not a tap or scan): {s.bySource.link}.</p>
      </section>

      {s.cards.length > 1 && (
        <section aria-labelledby="cards-title">
          <h2 id="cards-title" className="section-label">Opens by card</h2>
          <ul className="rows">{s.cards.map((c) => <li key={c.slug}><span>/p/{c.slug}</span><strong>{c.opens}</strong></li>)}</ul>
        </section>
      )}
    </>
  );
}
