import { getSupabaseAdmin } from '@/lib/supabase-client';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const supabaseClient = getSupabaseAdmin();
    const { sessionId, trackId, userId, queueItemId } = await req.json();

    if (!sessionId || !trackId || !userId) {
      return NextResponse.json({ error: 'Session ID, track ID, and user ID are required' }, { status: 400 });
    }

    // Get session info including host
    const { data: session, error: sessionError } = await supabaseClient.from('sessions').select('host_id').eq('id', sessionId).eq('active', true).single();

    if (sessionError || !session) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    // Check who added this song (to update their song count later)
    const { data: queueItem, error: queueItemError } = await supabaseClient.from('queue_items').select('added_by').eq('id', queueItemId).single();

    if (queueItemError) {
      console.error('Error finding queue item:', queueItemError);
      return NextResponse.json({ error: 'Queue item not found' }, { status: 404 });
    }

    // Check authorization - only host or the person who added it can remove
    const isHost = userId === session.host_id;
    if (!isHost && queueItem.added_by !== userId) {
      return NextResponse.json({ error: 'Not authorized to remove this track' }, { status: 403 });
    }

    // Remove the track from our DB queue
    const { error: removeError } = await supabaseClient.from('queue_items').delete().eq('id', queueItemId);

    if (removeError) {
      console.error('Error removing track:', removeError);
      return NextResponse.json({ error: 'Failed to remove track from queue' }, { status: 500 });
    }

    // songs_added is maintained atomically by a DB trigger (sync_songs_added).

    return NextResponse.json({
      success: true,
    });
  } catch (error) {
    console.error('Error removing track:', error);
    return NextResponse.json({ error: 'Failed to remove track from queue' }, { status: 500 });
  }
}
