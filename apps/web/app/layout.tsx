import type { ReactNode } from 'react';

export const metadata = { title: 'Лента' };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
