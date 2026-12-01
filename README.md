# SpotiQueue

Collaborative music queue for parties. A host starts a session, guests join with a
code and add songs, and the host's browser tab plays the queue in order.

Playback happens **in the host's browser tab** (keep it open). Supported providers:

- **YouTube** (default) — free, no paid account needed
- **Apple Music** — needs an Apple Developer account

## Setup

```bash
bun install
bun run dev
```

### Environment variables

Create `.env.local`:

```bash
# Supabase (required — stores sessions, users, queue)
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...

# Provider: "youtube" (default) or "apple"
NEXT_PUBLIC_MUSIC_PROVIDER=youtube

# --- YouTube (if provider = youtube) ---
# Google Cloud → enable "YouTube Data API v3" → create an API key (free, ~10k units/day)
YOUTUBE_API_KEY=...

# --- Apple Music (if provider = apple) ---
# Requires a paid Apple Developer account ($99/yr) and a MusicKit key (.p8)
APPLE_MUSIC_TEAM_ID=...        # 10-char Team ID
APPLE_MUSIC_KEY_ID=...         # Key ID of the MusicKit private key
APPLE_MUSIC_PRIVATE_KEY=...    # contents of the .p8 file (PEM; newlines may be escaped as \n)
APPLE_MUSIC_STOREFRONT=us      # optional, defaults to "us"
```

## Switching providers

Set `NEXT_PUBLIC_MUSIC_PROVIDER` and restart.

- `youtube`: search = YouTube Data API, playback = embedded YouTube IFrame player (video).
- `apple`: search = Apple Music catalog, playback = MusicKit JS (audio). The host must
  authorize with an Apple ID that has an active Apple Music subscription to play full
  songs (otherwise only previews).

## Notes

- Spotify was removed: it required host **Spotify Premium** and remote device control.
  The in-browser player model works for free (YouTube) and removes the OAuth login.
- Playback is tied to the host tab. Closing it stops the music.
