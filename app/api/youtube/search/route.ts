import { searchTracks } from '@/lib/youtube';
import { NextRequest, NextResponse } from 'next/server';

// Search works for both hosts and guests (no auth; server uses YOUTUBE_API_KEY).
export async function GET(req: NextRequest) {
  try {
    const searchQuery = req.nextUrl.searchParams.get('q');

    if (!searchQuery) {
      return NextResponse.json({ error: 'Search query is required' }, { status: 400 });
    }

    const tracks = await searchTracks(searchQuery);
    return NextResponse.json({ tracks });
  } catch (error) {
    console.error('Error searching tracks:', error);
    return NextResponse.json({ error: 'Failed to search tracks' }, { status: 500 });
  }
}
