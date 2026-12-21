import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Card } from '@/components/card/Card';
import { fullName, PROFILES } from '@/config/profiles';
import { loadProfile } from '@/lib/data';
import { db, serverKey } from '@/lib/supabase';

export async function generateStaticParams() {
  return PROFILES.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<'/p/[slug]'>): Promise<Metadata> {
  const profile = await loadProfile((await params).slug);
  if (!profile) return {};
  const title = `${fullName(profile)} · ${profile.company}`;
  return {
    title,
    description: profile.positioning.en,
    openGraph: { title, description: profile.positioning.en, images: [profile.media.portrait] },
    robots: { index: false }, // personal cards are shared by tap, not search
  };
}

export default async function ProfilePage({ params }: PageProps<'/p/[slug]'>) {
  const profile = await loadProfile((await params).slug);
  if (!profile) notFound();
  return <Card profile={profile} live={db() !== null && serverKey() !== null} />;
}
