import { createClient } from '@supabase/supabase-js';

// Initialize Supabase client
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL as string;
// Prefer the service-role key; fall back to the anon key (works because these
// tables have RLS disabled and the app has no per-user auth).
const supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) as string;
const supabase = createClient(supabaseUrl, supabaseKey);

export type SessionUser = {
  id: string;
  name: string;
  avatar?: string;
  songsAdded: number;
};

export type QueuedTrack = {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  albumArt: string;
  duration: number;
  addedBy: string;
  addedAt: number;
};

export type Session = {
  id: string;
  code: string;
  name: string;
  hostId: string;
  active: boolean;
  createdAt: number;
  users: SessionUser[];
  queue: QueuedTrack[];
  currentlyPlaying?: any;
};

export async function getSessionByCode(code: string): Promise<Session | undefined> {
  if (!code) return undefined;

  // Query the session
  const { data: sessionData, error: sessionError } = await supabase.from('sessions').select('*').eq('code', code.toUpperCase()).eq('active', true).single();

  if (sessionError || !sessionData) return undefined;

  // Get users for this session
  const { data: usersData, error: usersError } = await supabase.from('session_users').select('*').eq('session_id', sessionData.id);

  if (usersError) throw usersError;

  // Get queue items for this session
  const { data: queueData, error: queueError } = await supabase.from('queue_items').select('*').eq('session_id', sessionData.id).order('added_at', { ascending: true });

  if (queueError) throw queueError;

  // Format users for our Session type
  const users: SessionUser[] = (usersData || []).map((user) => ({
    id: user.id,
    name: user.name,
    avatar: user.avatar,
    songsAdded: user.songs_added,
  }));

  // Format queue items for our Session type
  const queue: QueuedTrack[] = (queueData || []).map((item) => ({
    id: item.track_id,
    uri: item.track_uri,
    name: item.track_name,
    artists: item.artists,
    album: item.album,
    albumArt: item.album_art,
    duration: item.duration,
    addedBy: item.added_by,
    addedAt: new Date(item.added_at).getTime(),
  }));

  // Construct and return the session
  return {
    id: sessionData.id,
    code: sessionData.code,
    name: sessionData.name,
    hostId: sessionData.host_id,
    active: sessionData.active,
    createdAt: new Date(sessionData.created_at).getTime(),
    users,
    queue,
    currentlyPlaying: sessionData.currently_playing,
  };
}

export async function getSessionById(id: string): Promise<Session | undefined> {
  if (!id) return undefined;

  // Query the session
  const { data: sessionData, error: sessionError } = await supabase.from('sessions').select('*').eq('id', id).eq('active', true).single();

  if (sessionError || !sessionData) return undefined;

  // Get users for this session
  const { data: usersData, error: usersError } = await supabase.from('session_users').select('*').eq('session_id', id);

  if (usersError) throw usersError;

  // Get queue items for this session
  const { data: queueData, error: queueError } = await supabase.from('queue_items').select('*').eq('session_id', id).order('added_at', { ascending: true });

  if (queueError) throw queueError;

  // Format users for our Session type
  const users: SessionUser[] = (usersData || []).map((user) => ({
    id: user.id,
    name: user.name,
    avatar: user.avatar,
    songsAdded: user.songs_added,
  }));

  // Format queue items for our Session type
  const queue: QueuedTrack[] = (queueData || []).map((item) => ({
    id: item.track_id,
    uri: item.track_uri,
    name: item.track_name,
    artists: item.artists,
    album: item.album,
    albumArt: item.album_art,
    duration: item.duration,
    addedBy: item.added_by,
    addedAt: new Date(item.added_at).getTime(),
  }));

  // Construct and return the session
  return {
    id: sessionData.id,
    code: sessionData.code,
    name: sessionData.name,
    hostId: sessionData.host_id,
    active: sessionData.active,
    createdAt: new Date(sessionData.created_at).getTime(),
    users,
    queue,
    currentlyPlaying: sessionData.currently_playing,
  };
}

export async function addUserToSession(sessionId: string, userId: string, userName: string, avatar?: string): Promise<SessionUser | null> {
  // Add user to the database
  const { data, error } = await supabase
    .from('session_users')
    .insert({
      id: userId,
      session_id: sessionId,
      name: userName,
      avatar: avatar,
    })
    .select()
    .single();

  if (error) {
    console.error('Error adding user to session:', error);
    return null;
  }

  // Return the user as SessionUser type
  return {
    id: data.id,
    name: data.name,
    avatar: data.avatar,
    songsAdded: data.songs_added,
  };
}

export async function updateCurrentlyPlaying(sessionId: string, currentTrack: any): Promise<boolean> {
  const { error } = await supabase.from('sessions').update({ currently_playing: currentTrack }).eq('id', sessionId);

  if (error) {
    console.error('Error updating currently playing:', error);
    return false;
  }

  return true;
}
