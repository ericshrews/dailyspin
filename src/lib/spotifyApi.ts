import type { Album, Artist, TrackSummary } from '../types/models';
import { deduplicateAlbums, normalizeAlbumTitle } from './recommender';
import { getValidSpotifyToken } from './spotifyAuth';

const API_BASE = 'https://api.spotify.com/v1';

interface SpotifyImage {
  url: string;
  width: number;
  height: number;
}

interface SpotifyArtistRaw {
  id: string;
  name: string;
  genres?: string[];
  images?: SpotifyImage[];
  external_urls?: { spotify?: string };
}

interface SpotifyAlbumRaw {
  id: string;
  name: string;
  album_type?: string;
  release_date: string;
  total_tracks: number;
  images?: SpotifyImage[];
  external_urls?: { spotify?: string };
  popularity?: number;
  artists?: Array<{ id: string; name: string }>;
  tracks?: {
    items: Array<{
      id: string;
      track_number: number;
      name: string;
      duration_ms: number;
    }>;
  };
}

async function spotifyFetch<T>(clientId: string, path: string): Promise<T> {
  const token = await getValidSpotifyToken(clientId);
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 401) {
    throw new Error('Spotify authorization expired. Please reconnect in Settings.');
  }
  if (res.status === 403) {
    throw new Error(
      'Spotify API returned 403 Forbidden. Note that Spotify Development Mode apps require an active Spotify Premium account.',
    );
  }
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as { error?: { message?: string } };
      if (errJson.error?.message) {
        detail = `: ${errJson.error.message}`;
      }
    } catch {
      // ignore parse error
    }
    throw new Error(`Spotify API error (${res.status})${detail}`);
  }
  return (await res.json()) as T;
}

function mapRawArtist(raw: SpotifyArtistRaw): Artist {
  const now = new Date().toISOString();
  return {
    id: `sp_${raw.id}`,
    name: raw.name,
    genres: raw.genres?.length ? raw.genres.slice(0, 3) : ['music'],
    imageUrl: raw.images?.[0]?.url,
    spotifyUrl: raw.external_urls?.spotify ?? `https://open.spotify.com/artist/${raw.id}`,
    source: 'spotify',
    addedAt: now,
    lastSyncedAt: now,
  };
}

export async function searchSpotifyArtists(clientId: string, query: string): Promise<Artist[]> {
  const q = query.trim();
  if (!q) return [];

  // Spotify 2026 Personal/Dev Mode caps limit at 10
  const data = await spotifyFetch<{ artists?: { items: SpotifyArtistRaw[] } }>(
    clientId,
    `/search?type=artist&limit=10&q=${encodeURIComponent(q)}`,
  );

  return (data.artists?.items ?? []).map(mapRawArtist);
}

export async function fetchUserSpotifyArtists(clientId: string): Promise<Artist[]> {
  const seen = new Map<string, Artist>();

  // Paginate top artists with limit=10 (2026 Dev Mode max)
  try {
    for (let offset = 0; offset < 20; offset += 10) {
      const top = await spotifyFetch<{ items: SpotifyArtistRaw[]; next?: string | null }>(
        clientId,
        `/me/top/artists?limit=10&offset=${offset}&time_range=medium_term`,
      );
      for (const item of top.items ?? []) {
        const mapped = mapRawArtist(item);
        seen.set(mapped.id, mapped);
      }
      if (!top.next || (top.items?.length ?? 0) < 10) break;
    }
  } catch {
    // Non-fatal if top artists unavailable
  }

  // Paginate followed artists with limit=10
  try {
    let after: string | undefined;
    for (let page = 0; page < 3; page++) {
      const cursorParam = after ? `&after=${encodeURIComponent(after)}` : '';
      const followed = await spotifyFetch<{
        artists?: {
          items: SpotifyArtistRaw[];
          cursors?: { after?: string | null };
          next?: string | null;
        };
      }>(clientId, `/me/following?type=artist&limit=10${cursorParam}`);

      const items = followed.artists?.items ?? [];
      for (const item of items) {
        const mapped = mapRawArtist(item);
        if (!seen.has(mapped.id)) {
          seen.set(mapped.id, mapped);
        }
      }
      after = followed.artists?.cursors?.after ?? undefined;
      if (!after || !followed.artists?.next || items.length < 10) break;
    }
  } catch {
    // Non-fatal if followed artists unavailable
  }

  return Array.from(seen.values());
}

/**
 * Fetches an artist's studio albums (paginated at limit=10 for 2026 Spotify Dev Mode)
 * and derives a popularity + recency score even when `album.popularity` is omitted.
 */
export async function fetchSpotifyArtistAlbums(
  clientId: string,
  artist: Artist,
  excludeDeluxeLive = true,
): Promise<Album[]> {
  const rawArtistId = artist.id.replace(/^sp_/, '');

  // 1. Fetch studio album discography in pages of 10 (Spotify 2026 max limit is 10)
  const allFetched: SpotifyAlbumRaw[] = [];
  for (let offset = 0; offset < 40; offset += 10) {
    const page = await spotifyFetch<{ items: SpotifyAlbumRaw[]; next?: string | null }>(
      clientId,
      `/artists/${rawArtistId}/albums?include_groups=album&limit=10&offset=${offset}`,
    );
    const items = page.items ?? [];
    allFetched.push(...items);
    if (!page.next || items.length < 10) break;
  }

  // 2. Fetch Spotify search-ranked albums for this artist to infer relative popularity
  const rankByNormalizedTitle = new Map<string, number>();
  try {
    const searchRes = await spotifyFetch<{ albums?: { items: SpotifyAlbumRaw[] } }>(
      clientId,
      `/search?type=album&limit=10&q=${encodeURIComponent(`artist:"${artist.name}"`)}`,
    );
    const rankedItems = searchRes.albums?.items ?? [];
    rankedItems.forEach((item, index) => {
      const norm = normalizeAlbumTitle(item.name);
      if (!rankByNormalizedTitle.has(norm)) {
        // Top search result -> 95, descending smoothly to ~59
        rankByNormalizedTitle.set(norm, Math.max(55, 95 - index * 4));
      }
    });
  } catch {
    // Fallback to release-date/default scoring if search fails
  }

  const rawAlbums = allFetched.filter((a) => a.total_tracks >= 4);

  // Compute release-year range for this artist so newer releases get a gentle
  // accessibility boost when popularity is otherwise unknown or tied.
  const years = rawAlbums
    .map((a) => parseInt((a.release_date || '').slice(0, 4), 10))
    .filter((y) => !Number.isNaN(y));
  const minYear = years.length ? Math.min(...years) : 2000;
  const maxYear = years.length ? Math.max(...years) : 2025;
  const yearSpan = Math.max(1, maxYear - minYear);

  const mapped: Album[] = rawAlbums.map((raw, idx) => {
    const normTitle = normalizeAlbumTitle(raw.name);
    const releaseYear = parseInt((raw.release_date || '').slice(0, 4), 10);
    const recencyRatio = Number.isNaN(releaseYear)
      ? 0.5
      : (releaseYear - minYear) / yearSpan;
    const recencyBonus = Math.round(recencyRatio * 10); // +0 to +10 for newer work

    const baseScore =
      typeof raw.popularity === 'number'
        ? raw.popularity
        : rankByNormalizedTitle.get(normTitle) ?? Math.max(35, 62 - idx * 2);

    const derivedScore = Math.min(
      100,
      baseScore + (typeof raw.popularity === 'number' ? 0 : recencyBonus),
    );

    return {
      id: `sp_${raw.id}`,
      artistId: artist.id,
      artistName: artist.name,
      name: raw.name,
      releaseDate: raw.release_date,
      totalTracks: raw.total_tracks,
      durationMs: 0, // Populated lazily when selected
      imageUrl: raw.images?.[0]?.url,
      spotifyUrl: raw.external_urls?.spotify ?? `https://open.spotify.com/album/${raw.id}`,
      genres: artist.genres,
      popularityScore: derivedScore,
      tracks: [],
      status: 'unheard',
      source: 'spotify',
    };
  });

  return deduplicateAlbums(mapped, excludeDeluxeLive);
}

export async function fetchSpotifyAlbumTracks(
  clientId: string,
  album: Album,
): Promise<{ tracks: TrackSummary[]; durationMs: number; popularityScore: number }> {
  const rawAlbumId = album.id.replace(/^sp_/, '');
  const data = await spotifyFetch<SpotifyAlbumRaw>(clientId, `/albums/${rawAlbumId}`);

  const tracks: TrackSummary[] = (data.tracks?.items ?? []).map((t) => ({
    id: `sp_${t.id}`,
    trackNumber: t.track_number,
    name: t.name,
    durationMs: t.duration_ms,
  }));

  const durationMs = tracks.reduce((sum, t) => sum + t.durationMs, 0);
  const popularityScore =
    typeof data.popularity === 'number' ? data.popularity : album.popularityScore;

  return { tracks, durationMs, popularityScore };
}
