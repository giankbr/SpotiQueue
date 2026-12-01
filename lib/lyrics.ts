// Fetch plain lyrics. Primary source is LRCLIB (free, broad coverage, no key),
// with lyrics.ovh as a fallback. Note: Apple Music's own lyrics API requires a
// per-user Music-User-Token and an active subscription, so we use open sources.

function clean(s: string): string {
  // Drop "(feat. ...)", " - Remaster", etc. to improve match rates.
  return s
    .replace(/\s*[\(\[](feat|ft|with)\.?[^)\]]*[\)\]]/gi, '')
    .replace(/\s*-\s*(\d{4}\s*)?(remaster(ed)?|remix|live|mono|stereo|version|edit).*$/i, '')
    .trim();
}

export type SyncedLine = { time: number; text: string };

// Parse LRC format ("[mm:ss.xx] text", possibly several timestamps per line).
export function parseLRC(lrc: string): SyncedLine[] {
  const out: SyncedLine[] = [];
  for (const line of lrc.split('\n')) {
    const text = line.replace(/\[[^\]]*\]/g, '').trim();
    const stamps = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    for (const m of stamps) {
      const min = parseInt(m[1], 10);
      const sec = parseInt(m[2], 10);
      const frac = m[3] ? parseInt(m[3].padEnd(3, '0'), 10) / 1000 : 0;
      out.push({ time: min * 60 + sec + frac, text });
    }
  }
  return out.sort((a, b) => a.time - b.time);
}

async function fromLrclib(trackName: string, artistName: string): Promise<{ plain: string | null; synced: string | null } | null> {
  const url = `https://lrclib.net/api/search?track_name=${encodeURIComponent(trackName)}&artist_name=${encodeURIComponent(artistName)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'Setlist (collaborative music queue)' } });
  if (!res.ok) return null;
  const arr = await res.json();
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const hit = arr.find((x: any) => x.syncedLyrics) || arr.find((x: any) => x.plainLyrics) || arr[0];
  if (!hit) return null;
  return { plain: hit.plainLyrics || null, synced: hit.syncedLyrics || null };
}

// lyrics.ovh occasionally returns scraped page navigation instead of lyrics.
function stripJunk(text: string): string {
  const junkLine = /^(resumen|letras|videos|escuchar|otras grabaciones|resultados principales|lyrics|summary)\s*$/i;
  const lines = text.split('\n');
  let start = 0;
  while (start < lines.length && (junkLine.test(lines[start].trim()) || lines[start].trim() === '')) start++;
  return lines.slice(start).join('\n').trim();
}

async function fromLyricsOvh(trackName: string, artistName: string): Promise<string | null> {
  const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artistName)}/${encodeURIComponent(trackName)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = await res.json();
  const lyrics = data?.lyrics ? stripJunk(data.lyrics) : null;
  return lyrics || null;
}

export type LyricsResult = { lyrics: string; synced: SyncedLine[] | null };

export async function fetchLyricsData(trackName: string, artistName: string): Promise<LyricsResult> {
  const track = clean(trackName);
  const artist = clean(artistName);

  // Prefer LRCLIB (gives synced lyrics); fall back to lyrics.ovh (plain only).
  const lrcAttempts = [
    () => fromLrclib(track, artist),
    () => fromLrclib(trackName, artistName),
  ];

  for (const attempt of lrcAttempts) {
    try {
      const hit = await attempt();
      if (!hit) continue;
      const plain = hit.plain ? stripJunk(hit.plain) : '';
      const synced = hit.synced ? parseLRC(hit.synced) : null;
      if ((synced && synced.length) || (plain && plain.trim())) {
        return { lyrics: plain || (synced ? synced.map((l) => l.text).join('\n') : ''), synced: synced && synced.length ? synced : null };
      }
    } catch {
      // try next
    }
  }

  const ovhAttempts = [() => fromLyricsOvh(track, artist), () => fromLyricsOvh(trackName, artistName)];
  for (const attempt of ovhAttempts) {
    try {
      const raw = await attempt();
      const plain = raw ? stripJunk(raw) : '';
      if (plain && plain.trim()) return { lyrics: plain, synced: null };
    } catch {
      // try next
    }
  }

  return { lyrics: 'Lyrics not found', synced: null };
}

export async function fetchLyrics(trackName: string, artistName: string): Promise<string> {
  const { lyrics } = await fetchLyricsData(trackName, artistName);
  return lyrics;
}
