// YouTube Data API v3 helpers (server-side only; uses YOUTUBE_API_KEY).

const BASE = 'https://www.googleapis.com/youtube/v3';

export type YouTubeTrack = {
  id: string; // videoId (used as both id and uri)
  uri: string;
  name: string;
  artists: string; // channel title
  album: string;
  albumArt: string;
  duration: number; // ms
};

// Parse ISO 8601 duration (e.g. PT3M20S) to milliseconds.
function parseISODuration(iso: string): number {
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  const h = parseInt(m[1] || '0', 10);
  const min = parseInt(m[2] || '0', 10);
  const s = parseInt(m[3] || '0', 10);
  return (h * 3600 + min * 60 + s) * 1000;
}

// Popular music videos, used for autoplay when the queue runs out.
export async function getRandomTracks(): Promise<YouTubeTrack[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error('YOUTUBE_API_KEY not configured');

  const url = `${BASE}/videos?part=snippet,contentDetails&chart=mostPopular&videoCategoryId=10&maxResults=25&regionCode=US&key=${key}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`YouTube API error: ${res.status}`);
  const data = await res.json();

  return (data.items || [])
    .filter((it: any) => it.id)
    .map((it: any): YouTubeTrack => {
      const sn = it.snippet || {};
      const thumb = sn.thumbnails?.high?.url || sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url || '';
      return {
        id: it.id,
        uri: it.id,
        name: sn.title || 'Unknown',
        artists: sn.channelTitle || 'Unknown',
        album: '',
        albumArt: thumb,
        duration: parseISODuration(it.contentDetails?.duration || ''),
      };
    });
}

export async function searchTracks(query: string): Promise<YouTubeTrack[]> {
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) throw new Error('YOUTUBE_API_KEY not configured');
  if (!query) return [];

  // 1. Search for videos.
  const searchUrl = `${BASE}/search?part=snippet&type=video&videoCategoryId=10&maxResults=10&q=${encodeURIComponent(query)}&key=${key}`;
  const searchRes = await fetch(searchUrl);
  if (!searchRes.ok) throw new Error(`YouTube search error: ${searchRes.status}`);
  const searchData = await searchRes.json();

  const ids: string[] = (searchData.items || []).map((it: any) => it.id?.videoId).filter(Boolean);
  if (ids.length === 0) return [];

  // 2. Fetch durations in one batch call.
  const detailsUrl = `${BASE}/videos?part=contentDetails&id=${ids.join(',')}&key=${key}`;
  const detailsRes = await fetch(detailsUrl);
  const durations: Record<string, number> = {};
  if (detailsRes.ok) {
    const detailsData = await detailsRes.json();
    for (const it of detailsData.items || []) {
      durations[it.id] = parseISODuration(it.contentDetails?.duration || '');
    }
  }

  return (searchData.items || [])
    .filter((it: any) => it.id?.videoId)
    .map((it: any): YouTubeTrack => {
      const videoId = it.id.videoId;
      const sn = it.snippet || {};
      const thumb = sn.thumbnails?.high?.url || sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url || '';
      return {
        id: videoId,
        uri: videoId,
        name: sn.title || 'Unknown',
        artists: sn.channelTitle || 'Unknown',
        album: '',
        albumArt: thumb,
        duration: durations[videoId] || 0,
      };
    });
}
