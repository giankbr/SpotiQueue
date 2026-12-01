import AsciiField from '@/components/ascii-field';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/toaster';
import type { Metadata } from 'next';
import './globals.css';

const description = 'Collaborative music queue for your parties and gatherings. Add songs together and vibe.';

export const metadata: Metadata = {
  title: 'Setlist',
  description,
  openGraph: {
    title: 'Setlist',
    description,
    siteName: 'Setlist',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Setlist',
    description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://api.fontshare.com" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://api.fontshare.com/v2/css?f[]=satoshi@300,400,500,700,900&display=swap" rel="stylesheet" />
        <link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600&display=swap" rel="stylesheet" />
      </head>
      <body>
        <ThemeProvider>
          <AsciiField />
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
