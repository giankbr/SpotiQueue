import { getRandomTracks } from '@/lib/apple-music';
import { NextResponse } from 'next/server';

// Popular chart songs for autoplay when the queue runs out.
export async function GET() {
  try {
    const tracks = await getRandomTracks();
    return NextResponse.json({ tracks });
  } catch (error) {
    console.error('Error fetching random Apple Music tracks:', error);
    return NextResponse.json({ error: 'Failed to fetch tracks' }, { status: 500 });
  }
}
