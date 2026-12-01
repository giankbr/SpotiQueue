'use client';

import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/theme-toggle';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/components/ui/use-toast';
import { LogIn, Music } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function HostPage() {
  const [sessionName, setSessionName] = useState('');
  const [hostName, setHostName] = useState('');
  const [sessionCode, setSessionCode] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const router = useRouter();

  const handleCreate = async () => {
    if (!sessionName.trim()) return;

    if (!hostName.trim()) {
      toast({
        title: 'Name Required',
        description: 'Please enter your name.',
        variant: 'destructive',
      });
      return;
    }

    if (!sessionCode.trim()) {
      toast({
        title: 'Session Code Required',
        description: 'Please enter a session code for your guests to join with.',
        variant: 'destructive',
      });
      return;
    }

    setIsLoading(true);

    // Generate a host identity client-side (no login required).
    const hostId = `host_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    try {
      const response = await fetch('/api/session/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: sessionName,
          code: sessionCode,
          hostId,
          hostName,
        }),
      });

      if (!response.ok) {
        let message = `Server error (${response.status}). Make sure Supabase env vars are set.`;
        try {
          const errorData = await response.json();
          if (errorData?.error) message = errorData.error;
        } catch {
          // Response was not JSON (e.g. an HTML error page) — keep the friendly message.
        }
        throw new Error(message);
      }

      const data = await response.json();

      router.push(`/dashboard?session=${data.session.id}&code=${data.session.code}&host=true&userId=${hostId}&username=${encodeURIComponent(hostName)}`);
    } catch (error: any) {
      console.error('Error creating session:', error);
      toast({
        title: 'Session Error',
        description: error.message || 'Failed to create session',
        variant: 'destructive',
      });
      setIsLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen app-bg p-4">
      <div className="fixed top-4 right-4 z-20"><ThemeToggle /></div>
      <Card className="w-full max-w-md glass-card">
        <CardHeader>
          <div className="flex items-center justify-center mb-4">
            <div className="bg-brand-500 p-3 rounded-full">
              <Music className="w-8 h-8 text-white" />
            </div>
          </div>
          <CardTitle className="text-2xl text-center text-foreground">Host a TuneQueue Session</CardTitle>
          <CardDescription className="text-center text-muted-foreground">Start a collaborative queue. Music plays in this browser tab.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="session-name" className="text-foreground">
              Session Name
            </Label>
            <Input id="session-name" placeholder="My Awesome Party" value={sessionName} onChange={(e) => setSessionName(e.target.value)} className="glass-card text-foreground" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="host-name" className="text-foreground">
              Your Name
            </Label>
            <Input id="host-name" placeholder="Host name" value={hostName} onChange={(e) => setHostName(e.target.value)} className="glass-card text-foreground" />
          </div>
          <div className="space-y-2">
            <Label htmlFor="session-code" className="text-foreground">
              Session Code
            </Label>
            <Input
              id="session-code"
              placeholder="Create a simple code (e.g. PARTY123)"
              value={sessionCode}
              onChange={(e) => setSessionCode(e.target.value)}
              className="glass-card text-foreground"
            />
            <p className="text-sm text-muted-foreground">Create a simple code that's easy for your friends to type in.</p>
          </div>
        </CardContent>
        <CardFooter>
          <Button className="w-full py-6 text-lg bg-brand-500 hover:bg-brand-600 text-white btn-glow" onClick={handleCreate} disabled={isLoading || !sessionName.trim() || !hostName.trim() || !sessionCode.trim()}>
            {isLoading ? (
              <span className="flex items-center">
                <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                Creating...
              </span>
            ) : (
              <span className="flex items-center">
                <LogIn className="mr-2 h-5 w-5" />
                Create Session
              </span>
            )}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
