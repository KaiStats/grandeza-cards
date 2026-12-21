import { currentUser, myOrganizations, serverClient } from '@/lib/auth';
import { qualify, servicesBySlug, SERVICES_SELECT, type ProfileServices } from '../qualify';
import { csvCell as cell, LEAD_COLUMNS, type LeadRow } from '../statuses';

const MAX_ROWS = 10_000;


export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response('Sign in first.', { status: 401 });
  const { current } = await myOrganizations(user, new URL(req.url).searchParams.get('org'));
  if (!current || !['owner', 'admin', 'sales'].includes(current.role)) return new Response('Not allowed.', { status: 403 });
  const supabase = await serverClient();
  const orgId = current.organizations.id;
  const [{ data, error }, { data: profiles, error: profilesError }] = await Promise.all([
    supabase.from('leads').select(LEAD_COLUMNS).eq('organization_id', orgId)
      .order('created_at', { ascending: false }).limit(MAX_ROWS).returns<LeadRow[]>(),
    supabase.from('digital_profiles').select(SERVICES_SELECT).eq('organization_id', orgId).returns<ProfileServices[]>(),
  ]);
  if (error) throw new Error(`leads export: ${error.message}`);
  if (profilesError) throw new Error(`leads export: profiles ${profilesError.message}`);
  const services = servicesBySlug(profiles);
  const header = ['Received (UTC)', 'Name', 'Email', 'Phone', 'Company', 'Message', 'Status', 'Source', 'Card', 'Temperature', 'Score', 'Why', 'Consent', 'Consented at (UTC)'];
  const lines = data.map((l) => {
    const q = qualify(l, services.get(l.digital_profiles?.slug ?? '') ?? []);
    return [l.created_at, l.name, l.email, l.phone, l.company, l.message, l.status, l.source, l.digital_profiles?.slug ?? '',
      q.temperature, String(q.score), q.reasons.join('; '), l.consent_statement, l.consented_at].map(cell).join(',');
  });
  return new Response(`\uFEFF${[header.map(cell).join(','), ...lines].join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="leads.csv"',
      'Cache-Control': 'private, no-store',
    },
  });
}
