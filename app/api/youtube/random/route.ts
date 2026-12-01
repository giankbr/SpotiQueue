import { getRandomTracks } from '@/lib/youtube';
import { NextResponse } from 'next/server';

// Popular music videos for autoplay when the queue runs out.
export async function GET() {
  try {
    const tracks = await getRandomTracks();
    return NextResponse.json({ tracks });
  } catch (error) {
    console.error('Error fetching random YouTube tracks:', error);
    return NextResponse.json({ error: 'Failed to fetch tracks' }, { status: 500 });
  }
}
