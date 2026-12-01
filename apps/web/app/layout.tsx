import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Providers } from '@/app';
import '@/app/styles/globals.css';
import { Nav } from '@/widgets/nav';

export const metadata: Metadata = { title: 'Feed', description: 'A small social network' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <main className="mx-auto max-w-[632px] px-4 pb-24">{children}</main>
          <Nav />
        </Providers>
      </body>
    </html>
  );
}
