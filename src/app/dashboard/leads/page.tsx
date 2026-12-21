import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { currentUser, myOrganizations, serverClient } from '@/lib/auth';
import { EraseForm, StatusForm } from './LeadControls';
import { qualify, servicesBySlug, SERVICES_SELECT, type ProfileServices } from './qualify';
import { LEAD_COLUMNS, LEAD_STATUSES, SOURCE_LABELS, STATUS_LABELS, when, type LeadRow } from './statuses';

export const metadata: Metadata = { title: 'Leads · Grandeza Cards', robots: { index: false } };

const PAGE = 200;
const TEMPERATURE = { hot: 'Hot', warm: 'Warm', cold: 'Cold' } as const;

export default function LeadsPage({ searchParams }: PageProps<'/dashboard/leads'>) {
  return (
    <main className="home dash">
      <Suspense fallback={<p className="lede">Loading leads…</p>}>
        <Leads searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Leads({ searchParams }: Pick<PageProps<'/dashboard/leads'>, 'searchParams'>) {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard/leads');
  const { org, status: wanted, sort } = await searchParams;
  const { current } = await myOrganizations(user, org);
  if (!current) return <><h1>Leads</h1><p className="lede">You’re not on a team yet.</p></>;
  if (!['owner', 'admin', 'sales'].includes(current.role)) {
    return <><h1>Leads</h1><p className="notice">Owners, admins and sales can see the people who shared their details.</p></>;
  }
  const orgId = current.organizations.id;
  const status = LEAD_STATUSES.find((s) => s === wanted);
  let query = (await serverClient()).from('leads').select(LEAD_COLUMNS)
    .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(PAGE);
  if (status) query = query.eq('status', status);
  const supabase = await serverClient();
  const [{ data, error }, { data: profiles, error: profilesError }] = await Promise.all([
    query.returns<LeadRow[]>(),
    supabase.from('digital_profiles').select(SERVICES_SELECT).eq('organization_id', orgId).returns<ProfileServices[]>(),
  ]);
  if (error) throw new Error(`leads: ${error.message}`);
  if (profilesError) throw new Error(`leads: profiles ${profilesError.message}`);
  const services = servicesBySlug(profiles);
  const scored = data.map((l) => ({ ...l, q: qualify(l, services.get(l.digital_profiles?.slug ?? '') ?? []) }));
  const hottest = sort === 'score';
  if (hottest) scored.sort((a, b) => b.q.score - a.q.score);
  const canErase = current.role !== 'sales';
  const tab = (s?: string, by = hottest) => `/dashboard/leads?org=${orgId}${s ? `&status=${s}` : ''}${by ? '&sort=score' : ''}`;

  return (
    <>
      <h1>Leads</h1>
      <p className="lede">
        People who shared their details from {current.organizations.name}’s cards, with the consent they gave.
        {' '}<a href={`/dashboard/leads/export?org=${orgId}`}>Download CSV</a>
      </p>
      <nav className="tabs" aria-label="Filter by status">
        <Link href={tab()} aria-current={!status ? 'page' : undefined}>All</Link>
        {LEAD_STATUSES.map((s) => <Link key={s} href={tab(s)} aria-current={status === s ? 'page' : undefined}>{STATUS_LABELS[s]}</Link>)}
      </nav>
      <nav className="tabs" aria-label="Sort">
        <Link href={tab(status, false)} aria-current={!hottest ? 'page' : undefined}>Newest first</Link>
        <Link href={tab(status, true)} aria-current={hottest ? 'page' : undefined}>Hottest first</Link>
      </nav>
      {scored.length === 0 ? (
        <p className="notice">No leads {status ? `marked ${STATUS_LABELS[status].toLowerCase()} ` : ''}yet. They appear here when a visitor taps “Share your details” on a card.</p>
      ) : (
        <ul className="leads">
          {scored.map((l) => (
            <li key={l.id}>
              <div className="lead-head">
                <span className={`temp temp-${l.q.temperature}`}>{TEMPERATURE[l.q.temperature]} · {l.q.score}</span>
                <strong>{l.name}</strong>
                {l.company && <span> · {l.company}</span>}
                <small>{when(l.created_at)} · {SOURCE_LABELS[l.source] ?? l.source}{l.digital_profiles && ` · /p/${l.digital_profiles.slug}`}</small>
              </div>
              <p className="lead-links">
                {l.email && <a href={`mailto:${l.email}`}>{l.email}</a>}
                {l.phone && <a href={`tel:${l.phone}`}>{l.phone}</a>}
              </p>
              {l.message && <p className="lead-message">{l.message}</p>}
              {l.q.reasons.length > 0 && <p className="hint">Why: {l.q.reasons.join(' · ')}</p>}
              <details className="consent">
                <summary>Consent</summary>
                <p>“{l.consent_statement}” — agreed {when(l.consented_at)}</p>
              </details>
              <div className="row-actions">
                <StatusForm id={l.id} status={l.status} />
                {canErase && <EraseForm id={l.id} name={l.name} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      {data.length === PAGE && <p className="hint">Showing the latest {PAGE}. Download the CSV for all of them.</p>}
    </>
  );
}
