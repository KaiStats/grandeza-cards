import { currentUser, myOrganizations, serverClient } from '@/lib/auth';
import { csvCell as cell, LEAD_COLUMNS, type LeadRow } from '../statuses';

const MAX_ROWS = 10_000;


export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response('Sign in first.', { status: 401 });
  const { current } = await myOrganizations(user, new URL(req.url).searchParams.get('org'));
  if (!current || !['owner', 'admin', 'sales'].includes(current.role)) return new Response('Not allowed.', { status: 403 });
  const { data, error } = await (await serverClient()).from('leads').select(LEAD_COLUMNS)
    .eq('organization_id', current.organizations.id).order('created_at', { ascending: false }).limit(MAX_ROWS)
    .returns<LeadRow[]>();
  if (error) throw new Error(`leads export: ${error.message}`);
  const header = ['Received (UTC)', 'Name', 'Email', 'Phone', 'Company', 'Message', 'Status', 'Source', 'Card', 'Consent', 'Consented at (UTC)'];
  const lines = data.map((l) => [l.created_at, l.name, l.email, l.phone, l.company, l.message, l.status, l.source,
    l.digital_profiles?.slug ?? '', l.consent_statement, l.consented_at].map(cell).join(','));
  return new Response(`\uFEFF${[header.map(cell).join(','), ...lines].join('\r\n')}\r\n`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="leads.csv"',
      'Cache-Control': 'private, no-store',
    },
  });
}
