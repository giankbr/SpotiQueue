import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { Music } from 'lucide-react';
import Link from 'next/link';

export default function Home() {
  return (
    <div className="min-h-screen app-bg text-foreground">
      <div className="fixed top-4 right-4 z-20"><ThemeToggle /></div>
      <div className="flex flex-col items-center justify-center min-h-screen px-6 py-12">
        {/* Main Card */}
        <div className="w-full max-w-md glass-card rounded-2xl p-8 shadow-xl">
          {/* Logo */}
          <div className="flex justify-center mb-6">
            <div className="bg-brand-500 p-4 rounded-full shadow-lg shadow-brand-500/20">
              <Music className="w-12 h-12 text-white" />
            </div>
          </div>

          {/* Title & Description */}
          <div className="text-center mb-8">
            <h1 className="text-4xl font-bold mb-3">TuneQueue</h1>
            <p className="text-lg text-muted-foreground">Collaborative music queue for your parties and gatherings</p>
          </div>

          {/* Buttons */}
          <div className="space-y-4">
            <Link href="/host" className="block">
              <Button className="w-full py-6 text-lg bg-brand-500 hover:bg-brand-600 text-white btn-glow font-medium">Host a Session</Button>
            </Link>

            <Link href="/join" className="block">
              <Button variant="outline" className="w-full py-6 text-lg border-brand-500 text-brand-500 hover:bg-brand-500/10">
                Join a Session
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
