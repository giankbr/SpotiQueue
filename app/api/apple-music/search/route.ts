import { searchTracks } from '@/lib/apple-music';
import { NextRequest, NextResponse } from 'next/server';

// Apple Music catalog search. Works for hosts and guests (server uses the
// developer token; no per-user auth needed just to search).
export async function GET(req: NextRequest) {
  try {
    const searchQuery = req.nextUrl.searchParams.get('q');

    if (!searchQuery) {
      return NextResponse.json({ error: 'Search query is required' }, { status: 400 });
    }

    const tracks = await searchTracks(searchQuery);
    return NextResponse.json({ tracks });
  } catch (error) {
    console.error('Error searching Apple Music tracks:', error);
    return NextResponse.json({ error: 'Failed to search tracks' }, { status: 500 });
  }
}
