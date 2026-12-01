import { getSupabaseAdmin } from '@/lib/supabase-client';
import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuidv4 } from 'uuid';

export async function POST(req: NextRequest) {
  try {
    const supabaseClient = getSupabaseAdmin();
    const { name, code, hostId, hostName } = await req.json();

    if (!name) {
      return NextResponse.json({ error: 'Session name is required' }, { status: 400 });
    }

    if (typeof name !== 'string' || name.length > 100 || (code && (typeof code !== 'string' || code.length > 24)) || (hostName && String(hostName).length > 60)) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
    }

    // Host identity is generated client-side (no OAuth login).
    const userId = hostId || uuidv4();

    // Use the provided code instead of generating a random one
    const sessionCode = code || generateSessionCode();

    // Check if the code is already in use
    const { data: existingSession } = await supabaseClient.from('sessions').select('id').eq('code', sessionCode).eq('active', true).single();

    if (existingSession) {
      return NextResponse.json({ error: 'Session code already in use. Please try a different code.' }, { status: 409 });
    }

    // Create session in database
    const { data: newSession, error: sessionError } = await supabaseClient
      .from('sessions')
      .insert({
        id: uuidv4(),
        name,
        code: sessionCode,
        host_id: userId,
        active: true,
      })
      .select()
      .single();

    if (sessionError) {
      console.error('Error creating session:', sessionError);
      return NextResponse.json({ error: 'Failed to create session' }, { status: 500 });
    }

    // Create user record for the host
    const { error: userError } = await supabaseClient.from('session_users').insert({
      id: userId,
      session_id: newSession.id,
      name: hostName || 'Host',
      songs_added: 0,
    });

    if (userError) {
      console.error('Error creating user record:', userError);
      // Continue anyway as we have created the session
    }

    return NextResponse.json({
      success: true,
      session: newSession,
    });
  } catch (error) {
    console.error('Error creating session:', error);
    return NextResponse.json({ error: 'Failed to create session' }, { status: 500 });
  }
}

// Helper function to generate random code (only used as fallback)
function generateSessionCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}
