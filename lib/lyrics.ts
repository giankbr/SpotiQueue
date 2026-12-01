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

async function fromLrclib(trackName: string, artistName: string): Promise<string | null> {
  const url = `https://lrclib.net/api/search?track_name=${encodeURIComponent(trackName)}&artist_name=${encodeURIComponent(artistName)}`;
  const res = await fetch(url, { headers: { 'User-Agent': 'TuneQueue (collaborative music queue)' } });
  if (!res.ok) return null;
  const arr = await res.json();
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const hit = arr.find((x: any) => x.plainLyrics) || arr[0];
  return hit?.plainLyrics || null;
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

export async function fetchLyrics(trackName: string, artistName: string): Promise<string> {
  const track = clean(trackName);
  const artist = clean(artistName);

  // Try LRCLIB with the cleaned names, then the raw names, then lyrics.ovh.
  const attempts: Array<() => Promise<string | null>> = [
    () => fromLrclib(track, artist),
    () => fromLrclib(trackName, artistName),
    () => fromLyricsOvh(track, artist),
    () => fromLyricsOvh(trackName, artistName),
  ];

  for (const attempt of attempts) {
    try {
      const raw = await attempt();
      const lyrics = raw ? stripJunk(raw) : '';
      if (lyrics && lyrics.trim()) return lyrics;
    } catch {
      // try the next source
    }
  }

  return 'Lyrics not found';
}
