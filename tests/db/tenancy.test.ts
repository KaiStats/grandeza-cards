// Runs the real migration on an in-process Postgres 17 (PGlite) set up like Supabase:
// `anon` / `authenticated` roles, `auth.uid()` from the JWT `sub`, default grants on public tables.
// Every test acts through those roles, so RLS is what decides — never the test's superuser.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, test } from 'vitest';

const MIGRATIONS = path.resolve(__dirname, '../../supabase/migrations');
const db = new PGlite();

const SUPABASE_SHIM = `
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(auth.jwt() ->> 'sub', '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`;

const U = {
  ana: '00000000-0000-4000-8000-00000000000a', // owner, org A
  ben: '00000000-0000-4000-8000-00000000000b', // designer, org A
  cal: '00000000-0000-4000-8000-00000000000c', // analyst, org A
  eve: '00000000-0000-4000-8000-00000000000e', // owner, org B (the other tenant)
  ghost: '00000000-0000-4000-8000-0000000000f0', // Supabase anonymous sign-in
  dan: '00000000-0000-4000-8000-00000000000d', // not on any team yet
  fay: '00000000-0000-4000-8000-0000000000fa', // signed up, email not confirmed
};

async function as(who: keyof typeof U | 'anon') {
  await db.exec('reset role');
  const claims = who === 'anon' ? {} : { sub: U[who], is_anonymous: who === 'ghost' };
  await db.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(claims)]);
  await db.exec(`set role ${who === 'anon' ? 'anon' : 'authenticated'}`);
}
const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
const count = async (sql: string, params: unknown[] = []) =>
  Number((await one<{ n: number }>(`select count(*)::int as n from (${sql}) q`, params))!.n);

let orgA = '';
let orgB = '';
let draftA = '';
let pubA = '';
let draftB = '';

beforeAll(async () => {
  await db.exec(SUPABASE_SHIM);
  for (const f of readdirSync(MIGRATIONS).sort()) await db.exec(readFileSync(path.join(MIGRATIONS, f), 'utf8'));
  await db.exec(`insert into private.server_keys values ('app', sha256(convert_to('test-server-key', 'UTF8')))`);
  await db.exec(`insert into auth.users (id, email, email_confirmed_at) values ${Object.entries(U).map(([n, id]) => `('${id}', '${n}@example.com', ${n === 'fay' ? 'null' : 'now()'})`).join(',')}`);

  await as('ana');
  orgA = (await one<{ id: string }>(`select public.create_organization('Grandeza', 'grandeza') as id`))!.id;
  await db.exec('reset role'); // seeding: people join only through invitations
  await db.query(`insert into public.organization_memberships values ($1, $2, 'designer'), ($1, $3, 'analyst')`, [orgA, U.ben, U.cal]);
  await as('ana');
  draftA = (await one<{ id: string }>(`insert into public.digital_profiles (organization_id, slug) values ($1, 'kai-draft') returning id`, [orgA]))!.id;
  pubA = (await one<{ id: string }>(`insert into public.digital_profiles (organization_id, slug, status, content) values ($1, 'kai', 'published', '{"name":"Kai"}') returning id`, [orgA]))!.id;
  await db.query(`insert into public.physical_cards (organization_id, profile_id, token) values ($1, $2, 'G6CapDnB51CeNkeU')`, [orgA, pubA]);

  await as('eve');
  orgB = (await one<{ id: string }>(`select public.create_organization('Other Co', 'other-co') as id`))!.id;
  draftB = (await one<{ id: string }>(`insert into public.digital_profiles (organization_id, slug) values ($1, 'eve-draft') returning id`, [orgB]))!.id;
  await db.exec('reset role');
});

describe('tenant isolation', () => {
  test('a member sees only their own organization and its drafts', async () => {
    await as('ana');
    expect(await count(`select id from public.organizations`)).toBe(1);
    expect(await count(`select id from public.digital_profiles where id = $1`, [draftB])).toBe(0);
    expect(await count(`select id from public.digital_profiles where organization_id = $1`, [orgA])).toBe(2);
  });

  test('another tenant cannot read, edit or delete our drafts, cards or team', async () => {
    await as('eve');
    expect(await count(`select id from public.digital_profiles where id = $1`, [draftA])).toBe(0);
    expect(await count(`select id from public.physical_cards`)).toBe(0);
    expect(await count(`select user_id from public.organization_memberships where organization_id = $1`, [orgA])).toBe(0);
    expect((await db.query(`update public.digital_profiles set theme = 'noir' where id = $1`, [draftA])).affectedRows).toBe(0);
    expect((await db.query(`delete from public.digital_profiles where id = $1`, [pubA])).affectedRows).toBe(0);
  });

  test('another tenant cannot insert into our organization or add themselves to it', async () => {
    await as('eve');
    await expect(db.query(`insert into public.digital_profiles (organization_id, slug) values ($1, 'hijack')`, [orgA])).rejects.toThrow(/row-level security/);
    await expect(db.query(`insert into public.organization_memberships values ($1, $2, 'owner')`, [orgA, U.eve])).rejects.toThrow(/permission denied/);
  });

  test('a card cannot point at another organization\u2019s profile, even by its own owner', async () => {
    await as('eve');
    await expect(db.query(`insert into public.physical_cards (organization_id, profile_id, token) values ($1, $2, 'EveCardToken00001')`, [orgB, pubA])).rejects.toThrow(/foreign key/);
  });

  test('TRUNCATE (which ignores RLS) is not available to signed-in users', async () => {
    await as('eve');
    await expect(db.query(`truncate public.physical_cards`)).rejects.toThrow(/permission denied/);
    await expect(db.query(`truncate public.digital_profiles cascade`)).rejects.toThrow(/permission denied/);
  });

  test('a membership cannot be rewritten to another person', async () => {
    await as('ana');
    await expect(db.query(`update public.organization_memberships set user_id = $1 where user_id = $2`, [U.eve, U.ben])).rejects.toThrow(/only a membership/);
  });

  test('rows cannot be moved to another organization', async () => {
    await as('ana');
    await expect(db.query(`update public.digital_profiles set organization_id = $1 where id = $2`, [orgB, draftA])).rejects.toThrow();
  });
});

describe('public visitors', () => {
  test('read one published profile by slug, never a draft, never a list', async () => {
    await as('anon');
    expect(await one(`select slug, content from public.get_published_profile('kai')`)).toEqual({ slug: 'kai', content: { name: 'Kai' } });
    expect(await one(`select * from public.get_published_profile('kai-draft')`)).toBeUndefined();
    await expect(db.query(`select slug, content from public.digital_profiles`)).rejects.toThrow(/permission denied/);
  });

  test('a signed-in user of another tenant cannot bulk-read published profiles either', async () => {
    await as('eve');
    expect(await count(`select id from public.digital_profiles where organization_id = $1`, [orgA])).toBe(0);
  });

  test('resolve a card token without being able to list cards', async () => {
    await as('anon');
    expect(await one(`select * from public.resolve_card('G6CapDnB51CeNkeU')`)).toEqual({ slug: 'kai', card_status: 'active' });
    expect(await one(`select * from public.resolve_card('AAAAAAAAAAAAAAAAAAAA')`)).toBeUndefined();
    await expect(db.query(`select id from public.physical_cards`)).rejects.toThrow(/permission denied/);
  });

  test('cannot call the internal policy helpers', async () => {
    await as('anon');
    await expect(db.query(`select private.is_org_member($1)`, [orgA])).rejects.toThrow(/permission denied/);
  });

  test('cannot reach the trigger functions as RPC endpoints', async () => {
    const { rows } = await db.query<{ fn: string; role: string }>(`
      select p.oid::regprocedure::text fn, r.role from pg_proc p
      cross join (values ('anon'), ('authenticated')) r(role)
      where p.pronamespace = 'public'::regnamespace and p.prorettype = 'trigger'::regtype
        and has_function_privilege(r.role, p.oid, 'execute')`);
    expect(rows).toEqual([]);
  });

  test('cannot write anything or create organizations', async () => {
    await as('anon');
    await expect(db.query(`update public.digital_profiles set theme = 'noir'`)).rejects.toThrow(/permission denied/);
    await expect(db.query(`select public.create_organization('x', 'x')`)).rejects.toThrow(/permission denied/);
  });
});

describe('roles inside an organization', () => {
  test('a designer edits profiles but cannot issue cards or change the team', async () => {
    await as('ben');
    expect((await db.query(`update public.digital_profiles set theme = 'emerald' where id = $1`, [draftA])).affectedRows).toBe(1);
    await expect(db.query(`insert into public.physical_cards (organization_id, profile_id, token) values ($1, $2, 'BenCardToken00001')`, [orgA, pubA])).rejects.toThrow(/row-level security/);
    expect((await db.query(`update public.organization_memberships set role = 'owner' where user_id = $1`, [U.ben])).affectedRows).toBe(0);
  });

  test('an analyst reads but cannot edit, and cannot read consent or the audit log', async () => {
    await as('cal');
    expect(await count(`select id from public.digital_profiles`)).toBe(2);
    expect((await db.query(`update public.digital_profiles set theme = 'noir' where id = $1`, [draftA])).affectedRows).toBe(0);
    expect(await count(`select id from public.audit_logs`)).toBe(0);
    expect(await count(`select id from public.consent_records`)).toBe(0);
  });

  test('anonymous sign-ins cannot create organizations (slug squatting)', async () => {
    await as('ghost');
    await expect(db.query(`select public.create_organization('Squat', 'squat')`)).rejects.toThrow(/sign in with an account/);
  });

  test('reserved slugs cannot be claimed', async () => {
    await as('ana');
    await expect(db.query(`insert into public.digital_profiles (organization_id, slug) values ($1, 'admin')`, [orgA])).rejects.toThrow(/check constraint/);
  });

  test('editors cannot forge publish or creation dates', async () => {
    await as('ben');
    const r = await one<{ published_at: string; created_at: string }>(
      `update public.digital_profiles set published_at = '2000-01-01', created_at = '2000-01-01' where id = $1 returning published_at, created_at`, [pubA]);
    expect(new Date(r!.published_at).getFullYear()).toBeGreaterThan(2000);
    expect(new Date(r!.created_at).getFullYear()).toBeGreaterThan(2000);
  });

  test('nobody can create an organization row directly (only via create_organization)', async () => {
    await as('ana');
    await expect(db.query(`insert into public.organizations (name, slug) values ('x', 'x')`)).rejects.toThrow(/permission denied/);
  });

  test('the last owner cannot leave or be demoted', async () => {
    await as('ana');
    await expect(db.query(`update public.organization_memberships set role = 'admin' where user_id = $1`, [U.ana])).rejects.toThrow(/at least one owner/);
    await expect(db.query(`delete from public.organization_memberships where user_id = $1`, [U.ana])).rejects.toThrow(/at least one owner/);
  });
});

describe('team invitations', () => {
  const invite = async (email: string, role = 'designer') =>
    (await one<{ t: string }>(`select public.create_invitation($1, $2, $3::public.org_role) as t`, [orgA, email, role]))!.t;
  const accept = (token: string) => db.query(`select public.accept_invitation($1) as org`, [token]);

  test('an owner invites by email and only the hash of the link is stored', async () => {
    await as('ana');
    const token = await invite(' Dan@Example.com ');
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    const row = await one<{ email: string; hash: string }>(`select email, encode(token_hash, 'hex') as hash from public.organization_invitations where organization_id = $1`, [orgA]);
    expect(row!.email).toBe('dan@example.com');
    expect(row!.hash).not.toContain(token);
  });

  test('designers, analysts, other tenants and visitors cannot invite or see invitations', async () => {
    for (const who of ['ben', 'cal', 'eve'] as const) {
      await as(who);
      await expect(invite('x@example.com')).rejects.toThrow(/not allowed/);
      expect(await count(`select id from public.organization_invitations`)).toBe(0);
    }
    await as('anon');
    await expect(invite('x@example.com')).rejects.toThrow(/permission denied/);
  });

  test('nobody can write invitations directly', async () => {
    await as('ana');
    await expect(db.query(`insert into public.organization_invitations (organization_id, email, role, token_hash) values ($1, 'z@example.com', 'owner', '\\x00')`, [orgA])).rejects.toThrow(/permission denied/);
    await expect(db.query(`update public.organization_invitations set role = 'owner'`)).rejects.toThrow(/permission denied/);
  });

  test('an admin cannot invite an owner', async () => {
    await db.exec('reset role');
    await db.query(`update public.organization_memberships set role = 'admin' where user_id = $1`, [U.ben]);
    await as('ben');
    await expect(invite('boss@example.com', 'owner')).rejects.toThrow(/not allowed/);
    await db.exec('reset role');
    await db.query(`update public.organization_memberships set role = 'designer' where user_id = $1`, [U.ben]);
  });

  test('the link only works for the invited, confirmed address, once', async () => {
    await as('ana');
    const token = await invite('dan@example.com', 'sales');
    await as('eve');
    await expect(accept(token)).rejects.toThrow(/different email/);
    await as('ghost');
    await expect(accept(token)).rejects.toThrow(/sign in/);
    await as('dan');
    await expect(accept('0'.repeat(64))).rejects.toThrow(/invalid or has expired/);
    expect((await one<{ org: string }>(`select public.accept_invitation($1) as org`, [token]))!.org).toBe(orgA);
    expect((await one<{ role: string }>(`select role from public.organization_memberships where user_id = $1`, [U.dan]))!.role).toBe('sales');
    await expect(accept(token)).rejects.toThrow(/invalid or has expired/);
  });

  test('an unconfirmed email cannot accept', async () => {
    await as('ana');
    const token = await invite('fay@example.com');
    await as('fay');
    await expect(accept(token)).rejects.toThrow(/different email/);
  });

  test('an expired link does not work', async () => {
    await as('ana');
    const token = await invite('late@example.com');
    await db.exec('reset role');
    await db.query(`update public.organization_invitations set expires_at = now() - interval '1 second' where email = 'late@example.com'`);
    await as('ana');
    await expect(accept(token)).rejects.toThrow(/invalid or has expired/);
  });

  test('even an owner cannot add someone without their acceptance', async () => {
    await as('ana');
    await expect(db.query(`insert into public.organization_memberships values ($1, $2, 'designer')`, [orgA, U.dan])).rejects.toThrow(/permission denied/);
  });

  test('a removed admin cannot get back in with a link they created', async () => {
    await db.exec('reset role');
    await db.query(`update public.organization_memberships set role = 'admin' where user_id = $1`, [U.ben]);
    await as('ben');
    const token = await invite('fay2@example.com', 'admin');
    await db.exec('reset role');
    await db.query(`update auth.users set email = 'fay2@example.com', email_confirmed_at = now() where id = $1`, [U.fay]);
    await db.query(`delete from public.organization_memberships where user_id = $1`, [U.ben]);
    await as('fay');
    await expect(accept(token)).rejects.toThrow(/invalid or has expired/);
    await db.exec('reset role');
    await db.query(`insert into public.organization_memberships values ($1, $2, 'designer')`, [orgA, U.ben]);
    await db.query(`update auth.users set email = 'fay@example.com', email_confirmed_at = null where id = $1`, [U.fay]);
    await db.query(`delete from public.organization_invitations where email = 'fay2@example.com'`);
  });

  test('an admin cannot overwrite a pending owner invitation', async () => {
    await as('ana');
    await invite('heir@example.com', 'owner');
    await db.exec('reset role');
    await db.query(`update public.organization_memberships set role = 'admin' where user_id = $1`, [U.ben]);
    await as('ben');
    await expect(invite('heir@example.com', 'designer')).rejects.toThrow(/not allowed to replace/);
    await db.exec('reset role');
    expect((await one<{ role: string }>(`select role from public.organization_invitations where email = 'heir@example.com'`))!.role).toBe('owner');
    await db.query(`update public.organization_memberships set role = 'designer' where user_id = $1`, [U.ben]);
  });

  test('existing members cannot be invited again', async () => {
    await as('ana');
    await expect(invite('cal@example.com')).rejects.toThrow(/already on the team/);
  });

  test('members see teammates with emails; other tenants see nothing', async () => {
    await as('cal');
    const team = (await db.query<{ email: string }>(`select email from public.team_members($1)`, [orgA])).rows.map((r) => r.email);
    expect(team).toEqual(expect.arrayContaining(['ana@example.com', 'ben@example.com', 'cal@example.com', 'dan@example.com']));
    await as('eve');
    expect(await count(`select * from public.team_members($1)`, [orgA])).toBe(0);
    await as('anon');
    await expect(db.query(`select * from public.team_members($1)`, [orgA])).rejects.toThrow(/permission denied/);
  });

  test('an owner revokes an invitation and it is audited', async () => {
    await as('ana');
    await invite('gone@example.com');
    expect((await db.query(`delete from public.organization_invitations where email = 'gone@example.com'`)).affectedRows).toBe(1);
    expect(await count(`select id from public.audit_logs where target_table = 'organization_invitations' and action = 'delete'`)).toBeGreaterThan(0);
    await db.exec('reset role');
    await db.query(`delete from public.organization_memberships where user_id = $1`, [U.dan]); // keep later counts as before
    await db.query(`delete from public.organization_invitations`);
  });
});

describe('studio drafts', () => {
  test('editors save drafts that visitors never see', async () => {
    await as('ben');
    expect((await db.query(`update public.digital_profiles set draft = '{"theme":"noir","content":{"name":"Secret draft"}}' where id = $1`, [pubA])).affectedRows).toBe(1);
    await as('anon');
    const live = await one<{ content: unknown }>(`select content from public.get_published_profile('kai')`);
    expect(JSON.stringify(live)).not.toContain('Secret draft');
  });

  test('read-only roles and other tenants cannot write drafts', async () => {
    for (const who of ['cal', 'eve'] as const) {
      await as(who);
      expect((await db.query(`update public.digital_profiles set draft = '{}' where id = $1`, [pubA])).affectedRows).toBe(0);
    }
  });

  test('drafts and content are size-capped', async () => {
    await as('ben');
    const big = JSON.stringify({ blob: 'x'.repeat(70_000) });
    await expect(db.query(`update public.digital_profiles set draft = $2::jsonb where id = $1`, [pubA, big])).rejects.toThrow(/check constraint/);
    await expect(db.query(`update public.digital_profiles set content = $2::jsonb where id = $1`, [pubA, big])).rejects.toThrow(/check constraint/);
    await db.query(`update public.digital_profiles set draft = null where id = $1`, [pubA]);
  });
});

describe('contact exchange (leads)', () => {
  const submit = (slug: string, email: string | null, phone: string | null = null, extra: Partial<Record<'name' | 'message' | 'source' | 'lang', string>> = {}) =>
    db.query(`select public.submit_lead('test-server-key', $1, $2, $3, $4, null, $5, $6, $7)`,
      [slug, extra.name ?? 'Visitor', email, phone, extra.message ?? null, extra.source ?? 'nfc', extra.lang ?? 'en']);

  test('a visitor can leave details on a published card, never on a draft', async () => {
    await as('anon');
    await submit('kai', 'Lead@Example.com');
    await expect(submit('kai-draft', 'x@example.com')).rejects.toThrow(/not accepting/);
    await expect(submit('nobody', 'x@example.com')).rejects.toThrow(/not accepting/);
    await expect(db.query(`select * from public.leads`)).rejects.toThrow(/permission denied/);
    await expect(db.query(`insert into public.leads (organization_id, profile_id, name, email, consent_statement) values ($1, $2, 'x', 'x@example.com', 'forged')`, [orgA, pubA])).rejects.toThrow(/permission denied/);
  });

  test('the consent wording is written by the database, and duplicates are one lead', async () => {
    await as('anon');
    await submit('kai', 'lead@example.com'); // same person again within 10 minutes
    await submit('kai', null, '+17025550100', { lang: 'es', source: 'qr' });
    await as('ana');
    const rows = (await db.query<{ email: string; consent_statement: string; source: string }>(
      `select email, consent_statement, source from public.leads where organization_id = $1 order by created_at`, [orgA])).rows;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ email: 'lead@example.com', source: 'nfc' });
    expect(rows[0].consent_statement).toMatch(/^I agree that this business may contact me/);
    expect(rows[1].consent_statement).toMatch(/^Acepto que/);
  });

  test('bad input is refused by the table itself', async () => {
    await as('anon');
    await expect(submit('kai', null, null)).rejects.toThrow(/check constraint/);
    await expect(submit('kai', 'not-an-email')).rejects.toThrow(/check constraint/);
    await expect(submit('kai', null, '702-555-0100')).rejects.toThrow(/check constraint/);
    await expect(submit('kai', 'a@example.com', null, { name: 'x\u0007' })).rejects.toThrow(/check constraint/);
    await expect(submit('kai', 'a@example.com', null, { source: 'evil' })).rejects.toThrow(/check constraint/);
    await expect(submit('kai', 'a@example.com', null, { message: 'm'.repeat(1001) })).rejects.toThrow(/check constraint/);
  });

  test('only owners, admins and sales see leads; only the status can change', async () => {
    for (const who of ['ben', 'cal', 'eve'] as const) {
      await as(who);
      expect(await count(`select id from public.leads`)).toBe(0);
      expect((await db.query(`update public.leads set status = 'closed'`)).affectedRows).toBe(0);
    }
    await as('ana');
    expect((await db.query(`update public.leads set status = 'contacted' where email = 'lead@example.com'`)).affectedRows).toBe(1);
    await expect(db.query(`update public.leads set name = 'Changed'`)).rejects.toThrow(/permission denied/);
    await db.exec('reset role');
    await expect(db.query(`update public.leads set consent_statement = 'rewritten'`)).rejects.toThrow(/only a lead/);
  });

  test('admins can erase a lead (right to be forgotten); others cannot', async () => {
    await as('ben');
    expect((await db.query(`delete from public.leads`)).affectedRows).toBe(0);
    await as('ana');
    expect((await db.query(`delete from public.leads where phone = '+17025550100'`)).affectedRows).toBe(1);
  });

  test('only our server can submit or count: the public key alone is refused', async () => {
    await as('anon');
    await expect(db.query(`select public.submit_lead('guess', 'kai', 'x', 'x@example.com', null, null, null, 'nfc', 'en')`)).rejects.toThrow(/not allowed/);
    await expect(db.query(`select public.submit_lead(null, 'kai', 'x', 'x@example.com', null, null, null, 'nfc', 'en')`)).rejects.toThrow(/not allowed/);
    await expect(db.query(`select public.record_event('guess', 'kai', 'view', 'nfc')`)).rejects.toThrow(/not allowed/);
    await expect(db.query(`select * from private.server_keys`)).rejects.toThrow(/permission denied/);
    await expect(db.query(`select private.server_key_ok('test-server-key')`)).rejects.toThrow(/permission denied/);
  });

  test('a new message from the same person is kept; hidden direction marks are refused', async () => {
    await as('anon');
    await submit('kai', 'again@example.com', null, { message: 'first' });
    await submit('kai', 'again@example.com', null, { message: 'second' });
    await expect(submit('kai', 'bidi@example.com', null, { name: 'Ana\u202eevil' })).rejects.toThrow(/check constraint/);
    await as('ana');
    expect(await count(`select id from public.leads where email = 'again@example.com'`)).toBe(2);
  });

  test('a flood is held for review instead of locking real leads out', async () => {
    await db.exec('reset role');
    await db.exec(`delete from public.leads`);
    await db.query(`insert into public.leads (organization_id, profile_id, name, email, consent_statement)
      select $1, $2, 'Bulk', 'bulk' || g || '@example.com', 'seed' from generate_series(1, 60) g`, [orgA, pubA]);
    await as('anon');
    await submit('kai', 'real@example.com');
    await as('ana');
    expect((await one<{ status: string }>(`select status from public.leads where email = 'real@example.com'`))!.status).toBe('held');
    await db.exec('reset role');
    await db.query(`insert into public.leads (organization_id, profile_id, name, email, consent_statement)
      select $1, $2, 'Bulk', 'more' || g || '@example.com', 'seed' from generate_series(1, 540) g`, [orgA, pubA]);
    await as('anon');
    await expect(submit('kai', 'late@example.com')).rejects.toThrow(/too many/);
    await db.exec('reset role');
    await db.exec(`delete from public.leads`);
  });
});

describe('analytics', () => {
  const record = (slug: string, kind: string, source = 'nfc') =>
    db.query(`select public.record_event('test-server-key', $1, $2, $3)`, [slug, kind, source]);

  test('visitors can count events on published cards only, and read nothing', async () => {
    await as('anon');
    await record('kai', 'view');
    await record('kai', 'save_contact', 'qr');
    await record('kai-draft', 'view'); // unpublished: silently not counted
    await record('nobody', 'view');
    await expect(record('kai', 'hack')).rejects.toThrow(/check constraint/);
    await expect(record('kai', 'view', 'email')).rejects.toThrow(/check constraint/);
    await expect(db.query(`select * from public.analytics_events`)).rejects.toThrow(/permission denied/);
    await expect(db.query(`insert into public.analytics_events (organization_id, profile_id, kind, source) values ($1, $2, 'view', 'nfc')`, [orgA, pubA])).rejects.toThrow(/permission denied/);
  });

  test('every member of the organization reads its counts; other tenants see none', async () => {
    await as('cal'); // analyst
    const rows = (await db.query<{ slug: string; kind: string; n: number }>(
      `select slug, kind, source, n::int from public.analytics_daily($1, now() - interval '1 day') order by kind`, [orgA])).rows;
    expect(rows).toEqual([
      expect.objectContaining({ slug: 'kai', kind: 'save_contact', source: 'qr', n: 1 }),
      expect.objectContaining({ slug: 'kai', kind: 'view', source: 'nfc', n: 1 }),
    ]);
    await as('eve');
    expect((await db.query(`select * from public.analytics_daily($1, now() - interval '1 day')`, [orgA])).rows).toHaveLength(0);
    expect(await count(`select id from public.analytics_events`)).toBe(0);
  });

  test('members cannot rewrite or delete counts', async () => {
    await as('ana');
    await expect(db.query(`update public.analytics_events set kind = 'book'`)).rejects.toThrow(/permission denied/);
    await expect(db.query(`delete from public.analytics_events`)).rejects.toThrow(/permission denied/);
  });

  test('stored events carry no visitor identifiers and only hour precision', async () => {
    await db.exec('reset role');
    const cols = (await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns where table_name = 'analytics_events' order by column_name`)).rows.map((r) => r.column_name);
    expect(cols).toEqual(['hour', 'id', 'kind', 'organization_id', 'profile_id', 'source']);
    expect(await count(`select id from public.analytics_events where hour <> date_trunc('hour', hour)`)).toBe(0);
  });
});

describe('lead webhooks', () => {
  test('owners and admins manage their webhook; others and other tenants cannot see it', async () => {
    await as('ana');
    const w = (await one<{ secret: string }>(`insert into public.webhooks (organization_id, url) values ($1, 'https://hooks.example.com/lead') returning secret`, [orgA]))!;
    expect(w.secret).toMatch(/^whsec_[0-9a-f]{64}$/);
    for (const who of ['ben', 'cal', 'eve'] as const) {
      await as(who);
      expect(await count(`select organization_id from public.webhooks`)).toBe(0);
      expect((await db.query(`update public.webhooks set url = 'https://evil.example.com'`)).affectedRows).toBe(0);
    }
    await as('eve');
    await expect(db.query(`insert into public.webhooks (organization_id, url) values ($1, 'https://evil.example.com')`, [orgA])).rejects.toThrow(/row-level security/);
  });

  test('the app server finds the target for a lead; the public key alone cannot', async () => {
    await as('anon');
    const id = (await one<{ id: string }>(`select public.submit_lead('test-server-key', 'kai', 'Hook Lead', 'hooklead@example.com', null, null, null, 'nfc', 'en') as id`))!.id;
    const [target] = (await db.query<{ url: string; consent_statement: string; status: string }>(`select * from public.webhook_target('test-server-key', $1)`, [id])).rows;
    expect(target).toMatchObject({ url: 'https://hooks.example.com/lead', status: 'new' });
    expect(target.consent_statement).toMatch(/^I agree that/);
    expect((await db.query(`select * from public.webhook_target('test-server-key', gen_random_uuid())`)).rows).toHaveLength(0);
    await expect(db.query(`select * from public.webhook_target('guess', $1)`, [id])).rejects.toThrow(/not allowed/);
    await expect(db.query(`select public.webhook_result('guess', $1, 200, null)`, [id])).rejects.toThrow(/not allowed/);
    await db.query(`select public.webhook_result('test-server-key', $1, 503, 'upstream down')`, [id]);
    await as('ana');
    expect(await one(`select last_status, last_error from public.webhooks`)).toEqual({ last_status: 503, last_error: 'upstream down' });
  });

  test('only https URLs, and the secret has a fixed shape', async () => {
    await as('ana');
    await expect(db.query(`update public.webhooks set url = 'http://hooks.example.com' where organization_id = $1`, [orgA])).rejects.toThrow(/check constraint/);
    await expect(db.query(`update public.webhooks set url = 'https://user@hooks.example.com' where organization_id = $1`, [orgA])).rejects.toThrow(/check constraint/);
    await expect(db.query(`update public.webhooks set secret = 'weak' where organization_id = $1`, [orgA])).rejects.toThrow(/check constraint/);
    await expect(db.query(`update public.webhooks set last_status = 200 where organization_id = $1`, [orgA])).rejects.toThrow(/permission denied/);
  });

  test('submit_lead returns the new id once, and nothing for a duplicate', async () => {
    await as('anon');
    const args = `'test-server-key', 'kai', 'Hook Test', 'hook@example.com', null, null, null, 'nfc', 'en'`;
    expect((await one<{ id: string | null }>(`select public.submit_lead(${args}) as id`))!.id).toMatch(/^[0-9a-f-]{36}$/);
    expect((await one<{ id: string | null }>(`select public.submit_lead(${args}) as id`))!.id).toBeNull();
    await db.exec('reset role');
    await db.exec(`delete from public.leads; delete from public.webhooks`);
  });
});

describe('cards, consent and audit', () => {
  test('new cards get a server-generated high-entropy token', async () => {
    await as('ana');
    const c = await one<{ token: string }>(`insert into public.physical_cards (organization_id, profile_id) values ($1, $2) returning token`, [orgA, pubA]);
    expect(c!.token).toMatch(/^[0-9a-f]{32}$/);
  });

  test('a lost card stays dead: revoked cards are frozen and tokens are permanent', async () => {
    await as('ana');
    const card = await one<{ id: string }>(`insert into public.physical_cards (organization_id, profile_id, token) values ($1, $2, 'LostCardToken0001') returning id`, [orgA, pubA]);
    const revoked = await one<{ revoked_at: string | null }>(`update public.physical_cards set status = 'revoked' where id = $1 returning revoked_at`, [card!.id]);
    expect(revoked!.revoked_at).not.toBeNull();
    await expect(db.query(`update public.physical_cards set status = 'active' where id = $1`, [card!.id])).rejects.toThrow(/frozen/);
    await expect(db.query(`update public.physical_cards set token = 'RetiredRetired01' where id = $1`, [card!.id])).rejects.toThrow(/frozen/);
    await expect(db.query(`update public.physical_cards set token = 'SwappedToken0001' where token = 'G6CapDnB51CeNkeU'`)).rejects.toThrow(/permanent/);
    await as('anon');
    expect(await one(`select * from public.resolve_card('LostCardToken0001')`)).toEqual({ slug: 'kai', card_status: 'revoked' });
  });

  test('a card follows its profile to a new destination within the organization', async () => {
    await as('ana');
    await db.query(`update public.digital_profiles set status = 'published' where id = $1`, [draftA]);
    await db.query(`update public.physical_cards set profile_id = $1 where token = 'G6CapDnB51CeNkeU'`, [draftA]);
    await as('anon');
    expect((await one<{ slug: string }>(`select slug from public.resolve_card('G6CapDnB51CeNkeU')`))!.slug).toBe('kai-draft');
  });

  test('consent is server-stamped and append-only: revocable, never backdated, rewritten or deleted', async () => {
    await as('ana');
    const c = await one<{ id: string; granted_at: string }>(`insert into public.consent_records (organization_id, kind, subject_name, purpose, provider, granted_at) values ($1, 'voice_clone', 'Kai Cogmon', 'Greeting on Kai''s card', 'elevenlabs', '2020-01-01') returning id, granted_at`, [orgA]);
    expect(new Date(c!.granted_at).getFullYear()).toBeGreaterThan(2020);
    await expect(db.query(`update public.consent_records set purpose = 'anything' where id = $1`, [c!.id])).rejects.toThrow(/append-only/);
    await expect(db.query(`delete from public.consent_records where id = $1`, [c!.id])).rejects.toThrow(/permission denied/);
    const r = await one<{ revoked_at: string }>(`update public.consent_records set revoked_at = '1999-01-01' where id = $1 returning revoked_at`, [c!.id]);
    expect(new Date(r.revoked_at).getFullYear()).toBeGreaterThan(1999);
  });

  test('changes are audited with the acting user, and the log cannot be forged', async () => {
    await as('ana');
    const row = await one<{ actor_user_id: string }>(`select actor_user_id from public.audit_logs where target_table = 'digital_profiles' and target_id = $1 and action = 'update' order by id desc limit 1`, [draftA]);
    expect(row!.actor_user_id).toBe(U.ana);
    await expect(db.query(`insert into public.audit_logs (organization_id, action, target_table, target_id) values ($1, 'x', 'x', 'x')`, [orgA])).rejects.toThrow(/permission denied/);
  });

  test('renaming an organization is audited', async () => {
    await as('ana');
    await db.query(`update public.organizations set name = 'Grandeza Cards' where id = $1`, [orgA]);
    expect(await count(`select id from public.audit_logs where target_table = 'organizations' and target_id = $1`, [orgA])).toBe(1);
  });

  test('publishing stamps published_at', async () => {
    await as('ana');
    expect((await one<{ published_at: string | null }>(`select published_at from public.digital_profiles where id = $1`, [pubA]))!.published_at).not.toBeNull();
  });

  test('clients cannot delete an organization; that is a server-side retention process', async () => {
    await as('eve');
    await expect(db.query(`delete from public.organizations where id = $1`, [orgB])).rejects.toThrow(/permission denied/);
  });

  test('server-side deletion keeps consent evidence and the audit trail', async () => {
    await db.exec('reset role');
    await expect(db.query(`delete from public.organizations where id = $1`, [orgA])).rejects.toThrow(/foreign key/);
    expect((await db.query(`delete from public.organizations where id = $1`, [orgB])).affectedRows).toBe(1);
    expect(await count(`select id from public.digital_profiles where organization_id = $1`, [orgB])).toBe(0);
    expect(await count(`select id from public.audit_logs where organization_id = $1 and action = 'delete'`, [orgB])).toBeGreaterThan(0);
  });
});
