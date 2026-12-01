import { generateDeveloperToken, isAppleMusicConfigured } from '@/lib/apple-music';
import { NextResponse } from 'next/server';

// Returns the Apple Music developer token for MusicKit JS to configure itself.
// The developer token is safe to expose to the client (that is its purpose).
export async function GET() {
  try {
    if (!isAppleMusicConfigured()) {
      return NextResponse.json({ error: 'Apple Music not configured' }, { status: 503 });
    }

    const token = generateDeveloperToken();
    return NextResponse.json({ token });
  } catch (error) {
    console.error('Error generating Apple Music developer token:', error);
    return NextResponse.json({ error: 'Failed to generate token' }, { status: 500 });
  }
}
