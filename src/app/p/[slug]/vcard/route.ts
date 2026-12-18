import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fullName, PROFILES } from '@/config/profiles';
import { loadProfile } from '@/lib/data';
import { buildVCard } from '@/lib/vcard';
import { configuredSiteUrl } from '@/lib/site-url';

export async function generateStaticParams() {
  return PROFILES.map((p) => ({ slug: p.slug }));
}

export async function GET(_req: Request, ctx: RouteContext<'/p/[slug]/vcard'>) {
  const { slug } = await ctx.params;
  const p = await loadProfile(slug);
  if (!p) return new Response('Not found', { status: 404 });

  let photoBase64: string | undefined;
  if (p.media.vcardPhoto) {
    try {
      photoBase64 = (await readFile(path.join(process.cwd(), 'public', p.media.vcardPhoto))).toString('base64');
    } catch (err) {
      console.error('[vcard] photo unreadable, sending card without it', err); // contact still saves
    }
  }

  const site = configuredSiteUrl();
  const vcf = buildVCard({
    firstName: p.firstName,
    lastName: p.lastName,
    org: p.org,
    title: p.title.en,
    phone: p.contact.phone,
    email: p.contact.email,
    website: p.contact.website,
    profileUrl: site ? `${site}/p/${p.slug}` : undefined,
    note: p.positioning.en,
    socials: p.socials,
    photoBase64,
  });

  return new Response(vcf, {
    headers: {
      'Content-Type': 'text/vcard; charset=utf-8',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(fullName(p).replace(/\s+/g, '-'))}.vcf"`,
    },
  });
}
