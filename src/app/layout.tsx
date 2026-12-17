import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { themeCss } from '@/config/themes';
import { configuredSiteUrl } from '@/lib/site-url';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });

const site = configuredSiteUrl();

export const metadata: Metadata = {
  ...(site && { metadataBase: new URL(site) }),
  title: 'Grandeza Cards',
  description: 'An intelligent digital identity, one tap away.',
};

export const viewport: Viewport = {
  themeColor: '#08090B',
  viewportFit: 'cover',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" data-theme="obsidian" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>
        <style dangerouslySetInnerHTML={{ __html: themeCss() }} />
        {children}
      </body>
    </html>
  );
}
