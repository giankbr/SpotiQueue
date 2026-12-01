import { Toaster } from '@/components/ui/toaster';
import type { Metadata } from 'next';
import { Inter, Instrument_Serif } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
const instrumentSerif = Instrument_Serif({ subsets: ['latin'], weight: '400', variable: '--font-instrument-serif' });

const description = 'Collaborative music queue for your parties and gatherings. Add songs together and vibe.';

export const metadata: Metadata = {
  title: 'TuneQueue',
  description,
  openGraph: {
    title: 'TuneQueue',
    description,
    siteName: 'TuneQueue',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'TuneQueue',
    description,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${instrumentSerif.variable}`}>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
