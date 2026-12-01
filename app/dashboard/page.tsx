'use client';

import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ThemeToggle } from '@/components/theme-toggle';
import { toast } from '@/components/ui/use-toast';
import { supabaseClient } from '@/lib/supabase-client';
import { ChevronDown, Clock, FileText, Music, Pause, Play, Plus, RefreshCw, Search, Share2, SkipForward, Users, Volume2, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type Track = {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  albumArt: string;
  duration: number;
};

type QueueItem = Track & {
  addedBy: string;
  addedAt: number;
  dbId?: string; // the queue_items row id, when loaded from the DB
};

type SessionUser = {
  id: string;
  name: string;
  avatar?: string;
  songsAdded: number;
};

// Build a Spotify-shaped "now playing" object so the existing UI/lyrics code keeps working.
function buildNowPlaying(track: QueueItem, isPlaying: boolean) {
  return {
    is_playing: isPlaying,
    timestamp: Date.now(),
    item: {
      id: track.id,
      uri: track.uri,
      name: track.name,
      artists: [{ name: track.artists }],
      album: {
        name: track.album || '',
        images: [{ url: track.albumArt }],
      },
      duration_ms: track.duration,
    },
  };
}

const itemKey = (item: QueueItem) => `${item.id}-${item.addedAt}`;

// Music provider: 'youtube' (default) or 'apple'. Set NEXT_PUBLIC_MUSIC_PROVIDER=apple to use Apple Music.
const MUSIC_PROVIDER = process.env.NEXT_PUBLIC_MUSIC_PROVIDER === 'apple' ? 'apple' : 'youtube';
const SEARCH_ENDPOINT = MUSIC_PROVIDER === 'apple' ? '/api/apple-music/search' : '/api/youtube/search';
const RANDOM_ENDPOINT = MUSIC_PROVIDER === 'apple' ? '/api/apple-music/random' : '/api/youtube/random';

// Read a JSON response safely. If the server returned an HTML error page
// (e.g. a 500 because env vars are missing), give a clear message instead of
// a raw "Unexpected token '<'" JSON parse error.
async function parseJsonResponse(response: Response, fallback: string): Promise<any> {
  if (!response.ok) {
    let message = `${fallback} (${response.status})`;
    try {
      const data = await response.json();
      if (data?.error) message = data.error;
    } catch {
      // not JSON — keep the fallback message
    }
    throw new Error(message);
  }
  try {
    return await response.json();
  } catch {
    throw new Error(fallback);
  }
}

export default function Dashboard() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [users, setUsers] = useState<SessionUser[]>([]);
  const [currentlyPlaying, setCurrentlyPlaying] = useState<any>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [sessionCode, setSessionCode] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [userName, setUserName] = useState<string | null>(null);
  const [hostId, setHostId] = useState<string | null>(null);
  const [playbackHistory, setPlaybackHistory] = useState<string[]>([]);
  const [playedKeys, setPlayedKeys] = useState<string[]>([]);
  const [currentItemKey, setCurrentItemKey] = useState<string | null>(null);
  const [isLoadingTrack, setIsLoadingTrack] = useState(false);
  const [lyricsData, setLyricsData] = useState<{ plain: string; synced: { time: number; text: string }[] | null } | null>(null);
  const [lyricsOpen, setLyricsOpen] = useState(true);
  const [loadingLyrics, setLoadingLyrics] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [apiReady, setApiReady] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);

  // Refs used by the YouTube player event callbacks (stable across renders).
  const playerRef = useRef<any>(null);
  const playerCreatedRef = useRef(false);
  const queueRef = useRef<QueueItem[]>([]);
  const playedKeysRef = useRef<Set<string>>(new Set());
  const currentKeyRef = useRef<string | null>(null);
  const currentNpRef = useRef<any>(null);
  const lastAdvanceRef = useRef(0);
  const autoplayRef = useRef(true);
  const playbackHistoryRef = useRef<string[]>([]);
  const playerHasTrackRef = useRef(false);
  const notFoundCountRef = useRef(0);
  const sessionIdRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);

  // Keep refs in sync with state.
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);
  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);
  useEffect(() => {
    autoplayRef.current = autoplay;
  }, [autoplay]);
  useEffect(() => {
    playbackHistoryRef.current = playbackHistory;
  }, [playbackHistory]);

  // Host: after a reload, restore the playback position from the saved session
  // so skip/next continues from the current song instead of restarting at the top.
  useEffect(() => {
    if (!isHost || playerHasTrackRef.current || currentKeyRef.current) return;
    const cp = currentlyPlaying;
    if (!cp?.item?.id || queue.length === 0) return;
    const idx = queue.findIndex((i) => i.id === cp.item.id);
    if (idx < 0) return;
    const keys: string[] = [];
    for (let k = 0; k <= idx; k++) {
      const key = itemKey(queue[k]);
      playedKeysRef.current.add(key);
      keys.push(key);
    }
    currentKeyRef.current = itemKey(queue[idx]);
    currentNpRef.current = cp;
    setPlayedKeys(keys);
    setCurrentItemKey(itemKey(queue[idx]));
    setIsPlaying(false); // player isn't actually playing until the host presses play
  }, [isHost, currentlyPlaying, queue]);

  // Host: poll the player for playback progress (seconds).
  useEffect(() => {
    if (!isHost || !playerReady) return;
    const id = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        if (MUSIC_PROVIDER === 'apple') {
          setElapsed(p.currentPlaybackTime || 0);
          setDuration(p.currentPlaybackDuration || 0);
        } else if (typeof p.getCurrentTime === 'function') {
          setElapsed(p.getCurrentTime() || 0);
          setDuration(typeof p.getDuration === 'function' ? p.getDuration() || 0 : 0);
        }
      } catch {
        // player not ready for these calls yet
      }
    }, 1000);
    return () => clearInterval(id);
  }, [isHost, playerReady]);

  // Host: apply volume changes to the player.
  useEffect(() => {
    const p = playerRef.current;
    if (!isHost || !p) return;
    try {
      if (MUSIC_PROVIDER === 'apple') p.volume = volume;
      else if (typeof p.setVolume === 'function') p.setVolume(Math.round(volume * 100));
    } catch {
      // ignore
    }
  }, [volume, isHost, playerReady]);

  // Get session info from URL params.
  useEffect(() => {
    const code = searchParams.get('code');
    const id = searchParams.get('session');
    const uid = searchParams.get('userId');
    const name = searchParams.get('username') || 'Guest';

    if (code) setSessionCode(code);
    if (id) setSessionId(id);
    if (uid) setUserId(uid);
    if (name) setUserName(name);

    const hostQuery = searchParams.get('host');
    setIsHost(hostQuery === 'true');

    setPlaybackHistory([]);
  }, [searchParams]);

  // Push the host's current track to the session so guests see it.
  const pushNowPlaying = useCallback((np: any) => {
    if (!sessionIdRef.current) return;
    fetch('/api/session/update-playing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: sessionIdRef.current,
        hostId: userIdRef.current,
        currentTrack: np,
      }),
    }).catch((err) => console.error('Error updating currently playing:', err));
  }, []);

  // Host: load and play the next unplayed track in the queue.
  // Start playing a specific track on the host's player.
  const startPlayback = useCallback(
    (item: QueueItem) => {
      if (!playerRef.current) return;

      const key = itemKey(item);
      lastAdvanceRef.current = Date.now();
      playerHasTrackRef.current = true;
      playedKeysRef.current.add(key);
      currentKeyRef.current = key;
      setPlayedKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
      setCurrentItemKey(key);
      setIsLoadingTrack(true);

      try {
        if (MUSIC_PROVIDER === 'apple') {
          // playerRef holds the MusicKit instance.
          playerRef.current
            .setQueue({ song: item.id })
            .then(() => playerRef.current.play())
            .catch((err: any) => {
              console.error('Error playing Apple Music track:', err);
              setIsLoadingTrack(false);
            });
        } else {
          playerRef.current.loadVideoById(item.id);
        }
      } catch (err) {
        console.error('Error loading track:', err);
        setIsLoadingTrack(false);
      }
      // Failsafe: clear the loading state even if the player never reports "playing".
      setTimeout(() => setIsLoadingTrack(false), 8000);

      const np = buildNowPlaying(item, true);
      currentNpRef.current = np;
      setCurrentlyPlaying(np);
      setIsPlaying(true);
      setPlaybackHistory((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
      pushNowPlaying(np);
    },
    [pushNowPlaying]
  );

  // Autoplay: when the queue runs out, pick a popular track and keep the music going.
  const playRandom = useCallback(async () => {
    try {
      const res = await fetch(RANDOM_ENDPOINT);
      const data = await res.json();
      const tracks: Track[] = data.tracks || [];
      if (!tracks.length) return;

      // Prefer tracks we haven't played yet this session.
      const fresh = tracks.filter((t) => !playbackHistoryRef.current.includes(t.id));
      const pool = fresh.length ? fresh : tracks;
      const pick = pool[Math.floor(Math.random() * pool.length)];

      startPlayback({ ...pick, addedBy: 'autoplay', addedAt: Date.now() });
    } catch (err) {
      console.error('Autoplay error:', err);
    }
  }, [startPlayback]);

  const playNext = useCallback(() => {
    const q = queueRef.current;
    if (!playerRef.current) return;

    // Find the next *unplayed* queue item after the current position (robust
    // against duplicate ids, reordering, and random autoplay tracks).
    const curIdx = currentKeyRef.current ? q.findIndex((item) => itemKey(item) === currentKeyRef.current) : -1;

    let next: QueueItem | null = null;
    for (let i = curIdx + 1; i < q.length; i++) {
      if (!playedKeysRef.current.has(itemKey(q[i]))) {
        next = q[i];
        break;
      }
    }
    // Nothing after the current track: fall back to any earlier unplayed item.
    if (!next) next = q.find((item) => !playedKeysRef.current.has(itemKey(item))) || null;

    if (next) {
      startPlayback(next);
      return;
    }

    // Everything in the queue has played — keep going with a random pick.
    if (autoplayRef.current) playRandom();
  }, [startPlayback, playRandom]);

  // Host: load the YouTube IFrame API script.
  useEffect(() => {
    if (!isHost) return;

    const w = window as any;
    if (w.YT && w.YT.Player) {
      setApiReady(true);
      return;
    }

    w.onYouTubeIframeAPIReady = () => setApiReady(true);

    if (!document.getElementById('youtube-iframe-api')) {
      const tag = document.createElement('script');
      tag.id = 'youtube-iframe-api';
      tag.src = 'https://www.youtube.com/iframe_api';
      document.body.appendChild(tag);
    }
  }, [isHost]);

  // Host: create the player once the API and container are ready.
  useEffect(() => {
    if (!isHost || !apiReady || playerCreatedRef.current) return;
    if (!document.getElementById('yt-player')) return;

    const w = window as any;
    playerCreatedRef.current = true;

    playerRef.current = new w.YT.Player('yt-player', {
      width: '100%',
      height: '100%',
      playerVars: {
        autoplay: 0,
        controls: 1,
        modestbranding: 1,
        rel: 0,
      },
      events: {
        onReady: () => setPlayerReady(true),
        onStateChange: (e: any) => {
          const YT = (window as any).YT;
          if (e.data === YT.PlayerState.ENDED) {
            if (Date.now() - lastAdvanceRef.current > 1200) playNext();
          } else if (e.data === YT.PlayerState.PLAYING) {
            setIsPlaying(true);
            setIsLoadingTrack(false);
            if (currentNpRef.current && !currentNpRef.current.is_playing) {
              const np = { ...currentNpRef.current, is_playing: true };
              currentNpRef.current = np;
              setCurrentlyPlaying(np);
              pushNowPlaying(np);
            }
          } else if (e.data === YT.PlayerState.PAUSED) {
            setIsPlaying(false);
            if (currentNpRef.current && currentNpRef.current.is_playing) {
              const np = { ...currentNpRef.current, is_playing: false };
              currentNpRef.current = np;
              setCurrentlyPlaying(np);
              pushNowPlaying(np);
            }
          }
        },
      },
    });
  }, [isHost, apiReady, playNext, pushNowPlaying]);

  // Host (Apple Music): load MusicKit JS, configure it, wire playback events.
  useEffect(() => {
    if (!isHost || MUSIC_PROVIDER !== 'apple' || playerCreatedRef.current) return;

    let cancelled = false;

    const loadScript = () =>
      new Promise<void>((resolve, reject) => {
        const w = window as any;
        if (w.MusicKit) return resolve();
        const existing = document.getElementById('musickit-js');
        if (existing) {
          existing.addEventListener('load', () => resolve());
          existing.addEventListener('error', () => reject(new Error('Failed to load MusicKit')));
          return;
        }
        const tag = document.createElement('script');
        tag.id = 'musickit-js';
        tag.src = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
        tag.async = true;
        tag.addEventListener('load', () => resolve());
        tag.addEventListener('error', () => reject(new Error('Failed to load MusicKit')));
        document.body.appendChild(tag);
      });

    const init = async () => {
      await loadScript();

      const tokenRes = await fetch('/api/apple-music/token');
      if (!tokenRes.ok) throw new Error('Apple Music is not configured on the server');
      const { token } = await tokenRes.json();

      const MusicKit = (window as any).MusicKit;
      const music = await MusicKit.configure({
        developerToken: token,
        app: { name: 'Setlist', build: '1.0.0' },
      });

      if (cancelled) return;

      playerCreatedRef.current = true;
      playerRef.current = music;

      music.addEventListener('playbackStateDidChange', () => {
        const states = MusicKit.PlaybackStates;
        const st = music.playbackState;

        if (st === states.playing) {
          setIsPlaying(true);
          setIsLoadingTrack(false);
          if (currentNpRef.current && !currentNpRef.current.is_playing) {
            const np = { ...currentNpRef.current, is_playing: true };
            currentNpRef.current = np;
            setCurrentlyPlaying(np);
            pushNowPlaying(np);
          }
        } else if (st === states.paused) {
          setIsPlaying(false);
          if (currentNpRef.current && currentNpRef.current.is_playing) {
            const np = { ...currentNpRef.current, is_playing: false };
            currentNpRef.current = np;
            setCurrentlyPlaying(np);
            pushNowPlaying(np);
          }
        } else if (st === states.completed || st === states.ended) {
          // Ignore the "completed" that fires when we swap the queue on a manual skip.
          if (Date.now() - lastAdvanceRef.current > 1200) playNext();
        }
      });

      setPlayerReady(true);
    };

    init().catch((err) => {
      console.error('Error initializing Apple Music:', err);
      toast({
        title: 'Apple Music Error',
        description: err instanceof Error ? err.message : 'Failed to initialize Apple Music',
        variant: 'destructive',
      });
    });

    return () => {
      cancelled = true;
    };
  }, [isHost, playNext, pushNowPlaying]);

  // Guests: poll session status for queue/users/currently playing.
  useEffect(() => {
    if (!sessionId || isHost) return;

    let isActive = true;
    let timeoutId: NodeJS.Timeout | null = null;
    let consecutiveErrors = 0;
    const minInterval = 3000;
    const maxInterval = 15000;

    const pollSessionStatus = async () => {
      if (!isActive) return;

      try {
        const response = await fetch(`/api/session/status?sessionId=${sessionId}`, {
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
            Expires: '0',
          },
        });

        if (!response.ok) {
          if (response.status === 404) {
            // Tolerate transient 404s (e.g. during a deploy) — only leave after a few in a row.
            notFoundCountRef.current++;
            if (notFoundCountRef.current >= 3) {
              toast({
                title: 'Session Ended',
                description: 'The session has ended or no longer exists.',
                variant: 'destructive',
              });
              router.push('/');
              return;
            }
          } else {
            throw new Error(`Status error: ${response.status}`);
          }
        }

        const data = response.ok ? await response.json() : null;

        if (isActive && data) {
          notFoundCountRef.current = 0;
          setQueue(data.session.queue || []);
          setUsers(data.session.users || []);

          if (data.session.currentlyPlaying) {
            setCurrentlyPlaying(data.session.currentlyPlaying);
            setIsPlaying(data.session.currentlyPlaying.is_playing || false);
          }

          consecutiveErrors = 0;
        }
      } catch (error) {
        console.error('Error polling session status:', error);
        if (isActive) consecutiveErrors++;
      }

      if (isActive) {
        const nextInterval = Math.min(minInterval * Math.pow(1.5, consecutiveErrors), maxInterval);
        timeoutId = setTimeout(pollSessionStatus, nextInterval);
      }
    };

    pollSessionStatus();

    return () => {
      isActive = false;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [sessionId, isHost, router]);

  // Initial fetch + realtime subscriptions for queue/users/session.
  useEffect(() => {
    if (!sessionId) return;

    const fetchSessionData = async () => {
      try {
        const response = await fetch(`/api/session/status?sessionId=${sessionId}`);

        if (!response.ok) {
          // Don't kick the user on a transient failure here; the status poll
          // (guests) and realtime keep things in sync, and a real "gone" is
          // handled there after repeated 404s.
          return;
        }

        const data = await response.json();
        setQueue(data.session.queue || []);
        setUsers(data.session.users || []);
        setHostId(data.session.host_id || null);

        if (data.session.currentlyPlaying) {
          setCurrentlyPlaying(data.session.currentlyPlaying);
          setIsPlaying(data.session.currentlyPlaying.is_playing || false);
        }
      } catch (error) {
        console.error('Error fetching session data:', error);
      }
    };

    fetchSessionData();

    const queueSubscription = supabaseClient
      .channel(`queue-${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'queue_items',
          filter: `session_id=eq.${sessionId}`,
        },
        async () => {
          try {
            const { data, error } = await supabaseClient.from('queue_items').select('*').eq('session_id', sessionId).order('added_at', { ascending: true });
            if (error) throw error;

            const formattedQueue = data.map((item) => ({
              id: item.track_id,
              dbId: item.id,
              uri: item.track_uri,
              name: item.track_name,
              artists: item.artists,
              album: item.album,
              albumArt: item.album_art,
              duration: item.duration,
              addedBy: item.added_by,
              addedAt: new Date(item.added_at).getTime(),
            }));

            setQueue(formattedQueue);
          } catch (error) {
            console.error('Error updating queue:', error);
          }
        }
      )
      .subscribe();

    const usersSubscription = supabaseClient
      .channel(`users-${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'session_users',
          filter: `session_id=eq.${sessionId}`,
        },
        async () => {
          try {
            const { data, error } = await supabaseClient.from('session_users').select('*').eq('session_id', sessionId);
            if (error) throw error;

            const formattedUsers = data.map((user) => ({
              id: user.id,
              name: user.name,
              avatar: user.avatar,
              songsAdded: user.songs_added,
            }));

            setUsers(formattedUsers);
          } catch (error) {
            console.error('Error updating users:', error);
          }
        }
      )
      .subscribe();

    const sessionSubscription = supabaseClient
      .channel(`session-${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'sessions',
          filter: `id=eq.${sessionId}`,
        },
        async (payload) => {
          try {
            const currentlyPlayingUpdate = payload.new.currently_playing;

            if (payload.new.host_id) {
              setHostId(payload.new.host_id);
            }

            // Only guests follow the host's broadcast; the host is the source of truth.
            if (currentlyPlayingUpdate && !isHost) {
              setCurrentlyPlaying(currentlyPlayingUpdate);
              setIsPlaying(currentlyPlayingUpdate.is_playing || false);
            }

            if (!payload.new.active) {
              toast({
                title: 'Session Ended',
                description: 'The session has ended or no longer exists.',
                variant: 'destructive',
              });
              router.push('/');
            }
          } catch (error) {
            console.error('Error updating session state:', error);
          }
        }
      )
      .subscribe();

    return () => {
      supabaseClient.removeChannel(queueSubscription);
      supabaseClient.removeChannel(usersSubscription);
      supabaseClient.removeChannel(sessionSubscription);
    };
  }, [sessionId, isHost, router]);

  // Track played songs for the "recently played" view.
  useEffect(() => {
    if (currentlyPlaying?.item?.id && !playbackHistory.includes(currentlyPlaying.item.id)) {
      setPlaybackHistory((prev) => [...prev, currentlyPlaying.item.id]);
    }
  }, [currentlyPlaying?.item?.id, playbackHistory]);

  // Handle search.
  const handleSearch = async () => {
    if (!searchQuery.trim()) return;

    setIsSearching(true);
    try {
      const response = await fetch(`${SEARCH_ENDPOINT}?q=${encodeURIComponent(searchQuery)}`);
      const data = await parseJsonResponse(response, 'Search failed');
      setSearchResults(data.tracks || []);
    } catch (error) {
      console.error('Error searching tracks:', error);
      toast({
        title: 'Search Error',
        description: 'Failed to search for tracks. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSearching(false);
    }
  };

  // Debounced auto-search: search as the user types (no need to click Search).
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      handleSearch();
    }, 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery]);

  // Handle adding to queue.
  // Reload the queue from the database (single source of truth, idempotent).
  const refreshQueue = async (sid: string) => {
    const { data } = await supabaseClient.from('queue_items').select('*').eq('session_id', sid).order('added_at', { ascending: true });
    if (data) {
      setQueue(
        data.map((item) => ({
          id: item.track_id,
          dbId: item.id,
          uri: item.track_uri,
          name: item.track_name,
          artists: item.artists,
          album: item.album,
          albumArt: item.album_art,
          duration: item.duration,
          addedBy: item.added_by,
          addedAt: new Date(item.added_at).getTime(),
        }))
      );
    }
  };

  const handleAddToQueue = async (track: Track) => {
    if (!sessionId || !userId) {
      toast({
        title: 'Session Error',
        description: 'No active session found.',
        variant: 'destructive',
      });
      return;
    }

    // Optimistic + instant: append right away. The realtime subscription
    // reloads the queue (a full replace), which reconciles this entry with the
    // DB row — so there is no lingering duplicate and no waiting on the network.
    const optimistic: QueueItem = { ...track, addedBy: userId, addedAt: Date.now() };
    setQueue((prev) => [...prev, optimistic]);

    try {
      const response = await fetch('/api/queue/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          userId,
          track: {
            id: track.id,
            uri: track.uri,
            name: track.name,
            artists: track.artists,
            album: track.album,
            albumArt: track.albumArt,
            duration: track.duration,
          },
        }),
      });

      await parseJsonResponse(response, 'Failed to add track to queue');
    } catch (error) {
      console.error('Error adding to queue:', error);
      // Revert the optimistic entry on failure.
      setQueue((prev) => prev.filter((q) => !(q.id === optimistic.id && q.addedAt === optimistic.addedAt)));
      toast({
        title: 'Queue Error',
        description: 'Failed to add track to queue.',
        variant: 'destructive',
      });
    }
  };

  const handleRemoveFromQueue = async (item: QueueItem) => {
    if (!sessionId || !userId) return;

    // Optimistic: remove from the UI immediately so it never feels stuck.
    setQueue((prevQueue) => prevQueue.filter((qItem) => !(qItem.id === item.id && qItem.addedBy === item.addedBy && qItem.addedAt === item.addedAt)));
    if (item.addedBy) {
      setUsers((prevUsers) =>
        prevUsers.map((user) => (user.id === item.addedBy ? { ...user, songsAdded: Math.max(0, (user.songsAdded || 1) - 1) } : user))
      );
    }

    try {
      // Prefer the exact DB row id (removes the precise instance, even with duplicates).
      let queueItemId = item.dbId;
      if (!queueItemId) {
        const { data: queueItemData } = await supabaseClient.from('queue_items').select('id').eq('session_id', sessionId).eq('track_id', item.id).eq('added_by', item.addedBy).limit(1).single();
        queueItemId = queueItemData?.id;
      }
      if (!queueItemId) return; // already gone

      const response = await fetch('/api/queue/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          trackId: item.id,
          userId,
          queueItemId,
        }),
      });

      await parseJsonResponse(response, 'Failed to remove track');
    } catch (error) {
      console.error('Error removing from queue:', error);
      // Removal failed — resync with the DB so the item reappears.
      await refreshQueue(sessionId).catch(() => {});
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to remove track',
        variant: 'destructive',
      });
    }
  };

  // Playback controls (host only).
  const handlePlayPause = () => {
    if (!isHost || !playerRef.current) return;

    // Nothing loaded into the player yet (fresh page / after a reload).
    const needsLoad = !playerHasTrackRef.current;

    // Resume the current (restored) track, or start from the top / next.
    const loadCurrentOrNext = () => {
      const cur = currentKeyRef.current ? queueRef.current.find((i) => itemKey(i) === currentKeyRef.current) : null;
      if (cur) startPlayback(cur);
      else playNext();
    };

    if (MUSIC_PROVIDER === 'apple') {
      const music = playerRef.current;
      if (needsLoad) {
        // This click is the user gesture that lets us authorize + start.
        if (!music.isAuthorized) {
          music
            .authorize()
            .then(() => loadCurrentOrNext())
            .catch((err: any) => console.error('Apple Music authorization failed:', err));
        } else {
          loadCurrentOrNext();
        }
        return;
      }
      if (isPlaying) music.pause();
      else music.play();
      return;
    }

    // YouTube
    if (needsLoad) {
      loadCurrentOrNext();
      return;
    }
    if (isPlaying) {
      playerRef.current.pauseVideo();
    } else {
      playerRef.current.playVideo();
    }
  };

  const handleSkip = () => {
    if (!isHost) return;
    playNext();
    toast({
      title: 'Track Skipped',
      description: 'Skipped to the next track in queue.',
    });
  };

  // Up-next / played split, keyed by itemKey so duplicate tracks behave correctly.
  const upNextQueue = queue.filter((item) => !playedKeys.includes(itemKey(item)));
  const playedQueue = queue.filter((item) => playedKeys.includes(itemKey(item)) && itemKey(item) !== currentItemKey);
  const hasUnplayedTracks = upNextQueue.length > 0;

  // Format time (ms to min:sec).
  const formatDuration = (ms: number) => {
    const minutes = Math.floor(ms / 60000);
    const seconds = Math.floor((ms % 60000) / 1000);
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  // Auto-fetch lyrics whenever the current track changes.
  const currentTrackId = currentlyPlaying?.item?.id;
  useEffect(() => {
    const item = currentlyPlaying?.item;
    if (!item?.name) {
      setLyricsData(null);
      return;
    }
    let cancelled = false;
    setLoadingLyrics(true);
    setLyricsData(null);
    const artist = item.artists?.[0]?.name || '';
    fetch(`/api/lyrics?track=${encodeURIComponent(item.name)}&artist=${encodeURIComponent(artist)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled) setLyricsData(d ? { plain: d.lyrics, synced: d.synced || null } : null);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingLyrics(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrackId]);

  // Which synced line is active for the current playback time (host-driven).
  const syncedActiveIdx = useMemo(() => {
    const synced = lyricsData?.synced;
    if (!synced || synced.length === 0) return -1;
    let idx = -1;
    for (let i = 0; i < synced.length; i++) {
      if (synced[i].time <= elapsed + 0.3) idx = i;
      else break;
    }
    return idx;
  }, [lyricsData, elapsed]);

  const activeLineRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    activeLineRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [syncedActiveIdx]);

  const hasLyrics = Boolean(lyricsData && (lyricsData.synced?.length || (lyricsData.plain && lyricsData.plain !== 'Lyrics not found')));

  return (
    <div className="min-h-screen app-bg text-foreground">
      {/* Header */}
      <header className="bg-background/80 backdrop-blur-xl border-b border-border px-4 py-3 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <div className="flex items-center space-x-3">
            <div className="bg-brand-500 p-2 rounded-full shadow-lg shadow-brand-500/20">
              <Music className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-bold">Setlist</h1>
          </div>

          <div className="flex items-center space-x-3">
            <div className="hidden md:block py-1 px-3 rounded-full bg-card border border-border">
              <span className="text-sm text-foreground">
                {isHost ? 'Host' : 'Guest'}: {userName || 'Guest'}
              </span>
            </div>
            <ThemeToggle />
            <Avatar className="border-2 border-border">
              <AvatarFallback className="bg-brand-800 text-white">{(userName?.charAt(0) || 'G').toUpperCase()}</AvatarFallback>
            </Avatar>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 md:p-6">
        {/* Host-only YouTube player (Apple Music is audio-only, no iframe) */}
        {isHost && MUSIC_PROVIDER === 'youtube' && (
          <section className="mb-6">
            <Card className="glass-card overflow-hidden">
              <CardContent className="p-4">
                <h2 className="text-lg font-bold mb-3 text-brand-500">Player</h2>
                <div className="relative w-full overflow-hidden rounded-lg bg-black" style={{ aspectRatio: '16 / 9' }}>
                  <div id="yt-player" className="absolute inset-0 h-full w-full" />
                  {!playerReady && (
                    <div className="absolute inset-0 flex items-center justify-center text-muted-foreground">
                      <RefreshCw className="w-6 h-6 animate-spin mr-2" /> Loading player...
                    </div>
                  )}
                </div>
                <p className="text-xs text-muted-foreground mt-2">Keep this tab open — music plays here and streams to your guests&apos; view.</p>
              </CardContent>
            </Card>
          </section>
        )}

        {/* Now Playing hero */}
        <section className="mb-6">
          <Card className="glass-card overflow-hidden">
            <CardContent className="p-6">
              <div className="flex flex-col md:flex-row md:items-start gap-6">
                {/* Album art */}
                <div className="flex-shrink-0 relative">
                  {currentlyPlaying && currentlyPlaying.item ? (
                    <img src={currentlyPlaying.item?.album.images[0]?.url} alt={currentlyPlaying.item?.name} className="w-32 h-32 md:w-44 md:h-44 object-cover rounded-2xl art-glow" />
                  ) : (
                    <div className="w-32 h-32 md:w-44 md:h-44 rounded-lg glass-soft flex items-center justify-center">
                      <Music className="w-16 h-16 text-brand-500/50" />
                    </div>
                  )}
                  {isLoadingTrack && (
                    <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-background/60 backdrop-blur-sm">
                      <RefreshCw className="w-8 h-8 animate-spin text-brand-500" />
                    </div>
                  )}
                </div>

                {/* Track info */}
                <div className="flex-grow">
                  <h2 className="text-xl font-bold mb-1 text-brand-500">Now Playing</h2>

                  {currentlyPlaying && currentlyPlaying.item ? (
                    <div className="space-y-2">
                      <h3 className="text-2xl md:text-3xl font-bold text-foreground">{currentlyPlaying.item?.name}</h3>
                      <p className="text-xl text-muted-foreground">{currentlyPlaying.item?.artists.map((a: any) => a.name).join(', ')}</p>

                      {isHost && duration > 0 && (
                        <div className="max-w-md pt-2">
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted/60">
                            <div className="h-full rounded-full bg-brand-500 transition-[width] duration-700 ease-linear" style={{ width: `${Math.min(100, (elapsed / duration) * 100)}%` }} />
                          </div>
                          <div className="mt-1 flex justify-between text-xs text-muted-foreground">
                            <span>{formatDuration(elapsed * 1000)}</span>
                            <span>{formatDuration(duration * 1000)}</span>
                          </div>
                        </div>
                      )}

                      <div className="mt-4 flex flex-wrap items-center gap-4">
                        {isHost && (
                          <div className="flex items-center space-x-2">
                            <Button variant="outline" size="icon" className="rounded-full border-brand-500 bg-card hover:bg-brand-500/10 h-12 w-12" onClick={handlePlayPause}>
                              {isPlaying ? <Pause className="h-6 w-6 text-brand-500" /> : <Play className="h-6 w-6 text-brand-500" />}
                            </Button>
                            <Button variant="outline" size="icon" className="rounded-full border-brand-500 bg-card hover:bg-brand-500/10 h-12 w-12" onClick={handleSkip}>
                              <SkipForward className="h-6 w-6 text-brand-500" />
                            </Button>
                          </div>
                        )}
                        {isHost && (
                          <div className="flex items-center gap-2 w-40">
                            <Volume2 className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                            <Slider value={[Math.round(volume * 100)]} max={100} step={1} onValueChange={(v) => setVolume((v[0] ?? 100) / 100)} aria-label="Volume" />
                          </div>
                        )}
                      </div>

                    </div>
                  ) : (
                    <div className="py-4">
                      <h3 className="text-2xl font-bold text-foreground mb-2">Nothing playing yet</h3>
                      <p className="text-muted-foreground">{isHost ? 'Add songs to the queue and press play to start.' : 'Waiting for the host to start the music.'}</p>
                      {isHost && (
                        <Button className="mt-4 bg-brand-500 hover:bg-brand-600 text-white btn-glow" onClick={handlePlayPause} disabled={!playerReady || !hasUnplayedTracks}>
                          <Play className="h-5 w-5 mr-2" /> Start Playing
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
              {currentlyPlaying?.item && (loadingLyrics || lyricsData) && (
                <div className="mt-6 glass-soft rounded-xl overflow-hidden">
                  <button type="button" onClick={() => setLyricsOpen((o) => !o)} className="flex w-full items-center justify-between px-4 py-2.5 text-sm font-medium">
                    <span className="flex items-center gap-2 text-brand-500">
                      <FileText className="h-4 w-4" /> Lyrics
                    </span>
                    {loadingLyrics ? (
                      <RefreshCw className="h-4 w-4 animate-spin text-muted-foreground" />
                    ) : (
                      <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${lyricsOpen ? 'rotate-180' : ''}`} />
                    )}
                  </button>

                  {lyricsOpen && (
                    <div className="max-h-[280px] overflow-y-auto custom-scrollbar px-4 pb-4">
                      {loadingLyrics ? (
                        <p className="py-2 text-sm text-muted-foreground">Loading lyrics…</p>
                      ) : lyricsData?.synced && lyricsData.synced.length > 0 ? (
                        <div className="space-y-1.5 py-1">
                          {lyricsData.synced.map((line, i) => (
                            <p
                              key={i}
                              ref={i === syncedActiveIdx ? activeLineRef : null}
                              className={`text-sm leading-relaxed transition-colors ${i === syncedActiveIdx ? 'font-semibold text-brand-500' : 'text-muted-foreground'}`}
                            >
                              {line.text || '♪'}
                            </p>
                          ))}
                        </div>
                      ) : hasLyrics ? (
                        <p className="whitespace-pre-line py-1 text-sm leading-relaxed text-foreground">{lyricsData?.plain}</p>
                      ) : (
                        <div className="py-6 text-center">
                          <Music className="mx-auto mb-2 h-8 w-8 text-brand-500/30" />
                          <p className="text-sm text-muted-foreground">No lyrics found for this track.</p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </section>

        {/* Main content grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left sidebar: people + session (sticky on desktop) */}
          <aside className="lg:col-span-1 space-y-6 lg:sticky lg:top-20 lg:self-start">
            {/* People section */}
            <Card className="glass-card">
              <CardContent className="p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold flex items-center text-brand-500">
                    <Users className="mr-2 h-4 w-4" />
                    Party People
                  </h2>
                  <span className="bg-muted/60 text-foreground text-xs font-medium px-2.5 py-1 rounded-full">{users.length}</span>
                </div>

                <div className="space-y-2 max-h-[300px] overflow-y-auto custom-scrollbar pr-1">
                  {users.map((user) => (
                    <div
                      key={user.id}
                      className={`flex items-center justify-between p-2 rounded-xl
                        ${user.id === userId ? 'bg-brand-500/20 border border-brand-500' : 'glass-soft'}`}
                    >
                      <div className="flex items-center space-x-2">
                        {user.avatar ? (
                          <img src={user.avatar} alt={user.name} className="w-8 h-8 rounded-full" />
                        ) : (
                          <div className="w-8 h-8 bg-brand-800 text-white rounded-full flex items-center justify-center text-sm font-medium">{user.name.charAt(0).toUpperCase()}</div>
                        )}
                        <div>
                          <div className="font-medium text-sm flex items-center text-foreground">
                            {user.name}
                            {user.id === hostId && <span className="ml-1 bg-brand-800 text-white text-xs px-1.5 py-0.5 rounded-full">Host</span>}
                          </div>
                          <span className="text-xs text-muted-foreground">Added {user.songsAdded || 0} songs</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Session info card */}
            <Card className="glass-card">
              <CardContent className="p-5">
                <h2 className="text-lg font-bold mb-3 text-brand-500">Session Info</h2>

                <div className="space-y-3 text-foreground">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Session Code:</span>
                    <div className="flex items-center space-x-1">
                      <span className="text-lg font-mono font-bold">{sessionCode}</span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 w-6 rounded-full hover:bg-brand-500/10 p-0"
                        onClick={() => {
                          navigator.clipboard.writeText(sessionCode || '');
                          toast({ title: 'Copied', description: 'Session code copied to clipboard' });
                        }}
                      >
                        <Share2 className="h-3 w-3 text-brand-500" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Queue length:</span>
                    <span className="font-medium">{queue.length} songs</span>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Your role:</span>
                    <span className={`font-medium ${isHost ? 'text-brand-500' : 'text-muted-foreground'}`}>{isHost ? 'Host' : 'Guest'}</span>
                  </div>

                  {isHost && (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">Autoplay when empty:</span>
                      <Switch checked={autoplay} onCheckedChange={setAutoplay} />
                    </div>
                  )}
                </div>

                <div className="mt-5">
                  <Button
                    className="w-full bg-brand-500 hover:bg-brand-600 text-white btn-glow font-medium"
                    onClick={() => {
                      const url = window.location.origin + `/join?code=${sessionCode}`;
                      navigator.clipboard.writeText(url);
                      toast({ title: 'Copied', description: 'Invite link copied to clipboard' });
                    }}
                  >
                    <Share2 className="mr-2 h-4 w-4" /> Share Invite Link
                  </Button>
                </div>
              </CardContent>
            </Card>
          </aside>

          {/* Main content area - Search and Queue */}
          <div className="lg:col-span-2 space-y-6">
            {/* Search Section */}
            <Card className="glass-card">
              <CardContent className="p-5">
                <h2 className="text-lg font-bold mb-4 text-brand-500">Add Songs</h2>
                <div className="flex space-x-2">
                  <div className="relative flex-grow">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="text"
                      placeholder="Search for songs, artists..."
                      className="pl-10 h-11 bg-muted/40 border-border text-foreground"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && handleSearch()}
                    />
                  </div>
                  <Button className="bg-brand-500 hover:bg-brand-600 text-white btn-glow font-medium" onClick={handleSearch} disabled={isSearching}>
                    {isSearching ? <RefreshCw className="h-5 w-5 animate-spin" /> : 'Search'}
                  </Button>
                </div>

                <div className="mt-4 space-y-2 max-h-[400px] overflow-y-auto custom-scrollbar pr-1">
                  {searchResults.length > 0 ? (
                    searchResults.map((track) => (
                      <div key={track.id} className="flex items-center justify-between p-3 glass-soft rounded-xl">
                        <div className="flex items-center space-x-3">
                          {track.albumArt ? (
                            <img src={track.albumArt} alt={track.name} className="w-12 h-12 rounded shadow-md object-cover" />
                          ) : (
                            <div className="w-12 h-12 bg-muted/40 rounded-lg flex items-center justify-center">
                              <Music className="w-6 h-6 text-brand-500/70" />
                            </div>
                          )}
                          <div>
                            <p className="font-medium text-foreground">{track.name}</p>
                            <p className="text-sm text-muted-foreground">{track.artists}</p>
                          </div>
                        </div>
                        <div className="flex items-center space-x-3">
                          {track.duration > 0 && <span className="text-sm text-muted-foreground">{formatDuration(track.duration)}</span>}
                          <Button size="sm" className="bg-brand-500 hover:bg-brand-600 text-white btn-glow" onClick={() => handleAddToQueue(track)}>
                            <Plus className="h-5 w-5" />
                          </Button>
                        </div>
                      </div>
                    ))
                  ) : searchQuery && !isSearching ? (
                    <div className="text-center py-10 text-muted-foreground">
                      <Search className="w-10 h-10 mx-auto mb-2 opacity-50" />
                      <p>No results found</p>
                      <p className="text-sm mt-1">Try different keywords</p>
                    </div>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            {/* Queue Section */}
            <Card className="glass-card">
              <CardContent className="p-5">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-brand-500">Up Next in Queue</h2>
                  <span className="bg-muted/60 text-foreground text-xs font-medium px-2.5 py-1 rounded-full">{upNextQueue.length} songs</span>
                </div>

                {upNextQueue.length > 0 ? (
                  <div className="space-y-2 max-h-[400px] overflow-y-auto custom-scrollbar pr-1">
                    {upNextQueue.map((item, index) => (
                        <div key={`${item.id}-${index}`} className="flex items-center space-x-3 p-3 glass-soft rounded-xl hover:bg-muted/50">
                          <div className="flex-shrink-0 w-10 text-xs font-medium text-muted-foreground text-center">{index + 1}</div>
                          <div className="flex-shrink-0">
                            {item.albumArt ? (
                              <img src={item.albumArt} alt={item.name} className="w-12 h-12 rounded shadow-sm object-cover" />
                            ) : (
                              <div className="w-12 h-12 bg-muted/40 rounded-lg flex items-center justify-center">
                                <Music className="w-5 h-5 text-brand-500/70" />
                              </div>
                            )}
                          </div>
                          <div className="flex-grow min-w-0 text-foreground">
                            <p className="font-medium truncate">{item.name}</p>
                            <div className="flex items-center text-xs text-muted-foreground">
                              <p className="truncate">{item.artists}</p>
                              {item.duration > 0 && (
                                <>
                                  <span className="mx-1">•</span>
                                  <span className="flex items-center">
                                    <Clock className="h-3 w-3 mr-1" />
                                    {formatDuration(item.duration)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center space-x-2">
                            <div className="flex-shrink-0 text-xs text-muted-foreground bg-muted/60 py-1 px-2.5 rounded-full">{users.find((u) => u.id === item.addedBy)?.name || 'Unknown'}</div>
                            {(isHost || item.addedBy === userId) && (
                              <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full hover:bg-red-500/20 hover:text-red-400" onClick={() => handleRemoveFromQueue(item)}>
                                <X className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>
                ) : (
                  <div className="text-center py-12 bg-background/60 rounded-lg border border-border">
                    <Music className="w-12 h-12 mx-auto mb-3 text-brand-500/50" />
                    <p className="text-lg font-medium text-foreground">Queue is empty</p>
                    <p className="text-sm mt-1 text-muted-foreground">Search and add songs to get started</p>
                  </div>
                )}

                {/* Display of played tracks */}
                {playedQueue.length > 0 && (
                  <div className="mt-6">
                    <div className="flex items-center mb-3">
                      <h3 className="text-sm font-medium text-muted-foreground">Recently Played</h3>
                      <div className="flex-grow ml-3 h-px bg-muted/40"></div>
                    </div>
                    <div className="space-y-2 max-h-[200px] overflow-y-auto opacity-60">
                      {playedQueue
                        .slice(-5)
                        .reverse()
                        .map((item, index) => (
                          <div key={`played-${item.id}-${index}`} className="flex items-center space-x-3 p-2 glass-soft rounded-xl">
                            <div className="flex-shrink-0">
                              {item.albumArt ? (
                                <img src={item.albumArt} alt={item.name} className="w-9 h-9 rounded opacity-70 object-cover" />
                              ) : (
                                <div className="w-9 h-9 bg-muted/40 rounded-lg flex items-center justify-center">
                                  <Music className="w-4 h-4 text-brand-500/50" />
                                </div>
                              )}
                            </div>
                            <div className="flex-grow min-w-0 text-muted-foreground">
                              <p className="text-sm font-medium truncate">{item.name}</p>
                              <p className="text-xs truncate">{item.artists}</p>
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

    </div>
  );
}
