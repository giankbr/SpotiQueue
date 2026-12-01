// Apple Music helpers (server-side). Requires an Apple Developer account:
//   APPLE_MUSIC_TEAM_ID       — your 10-char Team ID
//   APPLE_MUSIC_KEY_ID        — the Key ID of your MusicKit private key
//   APPLE_MUSIC_PRIVATE_KEY   — contents of the .p8 file (PEM, newlines may be escaped as \n)
//   APPLE_MUSIC_STOREFRONT    — optional, defaults to "us"
//
// The developer token is an ES256-signed JWT. We sign it with Node's crypto
// (no external dependency). MusicKit JS on the client fetches it from
// /api/apple-music/token; full-song playback additionally needs the listener's
// Music User Token (via music.authorize()) and an active Apple Music subscription.

import crypto from 'crypto';

function base64url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64url');
}

export function isAppleMusicConfigured(): boolean {
  return Boolean(process.env.APPLE_MUSIC_TEAM_ID && process.env.APPLE_MUSIC_KEY_ID && process.env.APPLE_MUSIC_PRIVATE_KEY);
}

// Cache the signed token (valid 12h) so we don't re-sign on every request.
let cachedToken: { token: string; expiresAt: number } | null = null;

export function generateDeveloperToken(): string {
  // Reuse the cached token while it still has more than 1h of life left.
  if (cachedToken && cachedToken.expiresAt - Date.now() > 60 * 60 * 1000) {
    return cachedToken.token;
  }

  const teamId = process.env.APPLE_MUSIC_TEAM_ID;
  const keyId = process.env.APPLE_MUSIC_KEY_ID;
  let privateKey = process.env.APPLE_MUSIC_PRIVATE_KEY;

  if (!teamId || !keyId || !privateKey) {
    throw new Error('Apple Music credentials not configured');
  }

  // Allow the PEM to be stored with escaped newlines in the env var.
  privateKey = privateKey.replace(/\\n/g, '\n');

  const header = { alg: 'ES256', kid: keyId };
  const now = Math.floor(Date.now() / 1000);
  const expSeconds = now + 60 * 60 * 12; // 12 hours (Apple allows up to 6 months)
  const payload = {
    iss: teamId,
    iat: now,
    exp: expSeconds,
  };

  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(payload))}`;

  const signer = crypto.createSign('SHA256');
  signer.update(unsigned);
  // ES256 (JWS) requires the raw r||s signature, not DER.
  const signature = signer.sign({ key: privateKey, dsaEncoding: 'ieee-p1363' });

  const token = `${unsigned}.${signature.toString('base64url')}`;
  cachedToken = { token, expiresAt: expSeconds * 1000 };
  return token;
}

export type AppleMusicTrack = {
  id: string; // Apple Music catalog song id (used as both id and uri)
  uri: string;
  name: string;
  artists: string;
  album: string;
  albumArt: string;
  duration: number; // ms
};

function mapSong(song: any): AppleMusicTrack {
  const attr = song.attributes || {};
  const artworkTemplate: string = attr.artwork?.url || '';
  const albumArt = artworkTemplate ? artworkTemplate.replace('{w}', '300').replace('{h}', '300') : '';
  return {
    id: song.id,
    uri: song.id,
    name: attr.name || 'Unknown',
    artists: attr.artistName || 'Unknown',
    album: attr.albumName || '',
    albumArt,
    duration: attr.durationInMillis || 0,
  };
}

// Popular chart songs, used for autoplay when the queue runs out.
export async function getRandomTracks(): Promise<AppleMusicTrack[]> {
  const token = generateDeveloperToken();
  const storefront = process.env.APPLE_MUSIC_STOREFRONT || 'us';

  const url = `https://api.music.apple.com/v1/catalog/${storefront}/charts?types=songs&limit=25`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });

  if (!res.ok) throw new Error(`Apple Music API error: ${res.status}`);

  const data = await res.json();
  const songs = data?.results?.songs?.[0]?.data || [];
  return songs.map(mapSong);
}

export async function searchTracks(query: string): Promise<AppleMusicTrack[]> {
  if (!query) return [];

  const token = generateDeveloperToken();
  const storefront = process.env.APPLE_MUSIC_STOREFRONT || 'us';

  const url = `https://api.music.apple.com/v1/catalog/${storefront}/search?term=${encodeURIComponent(query)}&types=songs&limit=10`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!res.ok) {
    throw new Error(`Apple Music API error: ${res.status}`);
  }

  const data = await res.json();
  const songs = data?.results?.songs?.data || [];

  return songs.map(mapSong);
}
