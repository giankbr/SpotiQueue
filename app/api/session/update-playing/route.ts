import { getSessionById, updateCurrentlyPlaying } from '@/lib/session-store';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const { sessionId, hostId, currentTrack } = await req.json();

    if (!sessionId || !hostId) {
      return NextResponse.json({ error: 'Session ID and host ID are required' }, { status: 400 });
    }

    const queueSession = await getSessionById(sessionId);

    if (!queueSession) {
      return NextResponse.json({ error: 'Session not found' }, { status: 404 });
    }

    // Only the host may update the currently playing track.
    if (queueSession.hostId !== hostId) {
      return NextResponse.json({ error: 'Only the host can update the currently playing track' }, { status: 403 });
    }

    const updated = await updateCurrentlyPlaying(sessionId, currentTrack);

    if (!updated) {
      return NextResponse.json({ error: 'Failed to update currently playing track' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error updating currently playing:', error);
    return NextResponse.json({ error: 'Failed to update currently playing' }, { status: 500 });
  }
}
