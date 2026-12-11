import type { Album, Artist, TrackSummary } from '../types/models';
import { deduplicateAlbums, normalizeAlbumTitle } from './recommender';

interface CatalogSearchResponse {
  artists?: Array<{
    id: string;
    deezerId: number;
    name: string;
    imageUrl?: string;
    nbFan?: number;
  }>;
}

interface CatalogArtistAlbumRaw {
  id: number;
  title: string;
  releaseDate: string;
  recordType: string;
  fans: number;
  genre: string | null;
  imageUrl?: string;
}

interface CatalogArtistResponse {
  deezerArtistId?: number | null;
  genres?: string[];
  albums?: CatalogArtistAlbumRaw[];
}

interface CatalogAlbumResponse {
  tracks?: Array<{
    id: string;
    trackNumber: number;
    name: string;
    durationMs: number;
    previewUrl?: string;
  }>;
  durationMs?: number;
  totalTracks?: number;
  genres?: string[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Gentle 110ms spacing keeps bulk 40-100 artist imports comfortably under Deezer's 50 req / 5s limit
let lastCatalogReqAt = 0;
async function paceCatalogRequest(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastCatalogReqAt;
  if (elapsed < 110) {
    await sleep(110 - elapsed);
  }
  lastCatalogReqAt = Date.now();
}

async function fetchWorkerJson<T>(url: string): Promise<T | null> {
  try {
    await paceCatalogRequest();
    const res = await fetch(url);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Searches artists via our Cloudflare Worker Deezer catalog endpoint (0 Spotify API quota).
 * Returns `null` if the Worker endpoint is unavailable (e.g. static GitHub Pages host).
 */
export async function searchCatalogArtists(query: string): Promise<Artist[] | null> {
  const q = query.trim();
  if (!q) return [];

  const data = await fetchWorkerJson<CatalogSearchResponse>(
    `/api/catalog/search?q=${encodeURIComponent(q)}`,
  );
  if (!data || !Array.isArray(data.artists)) return null;

  const now = new Date().toISOString();
  return data.artists.map((a) => ({
    id: a.id,
    name: a.name,
    genres: ['music'],
    imageUrl: a.imageUrl,
    spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(a.name)}`,
    source: 'spotify',
    addedAt: now,
    lastSyncedAt: now,
  }));
}

/**
 * Fetches an artist's studio albums + EPs (and singles fallback if <4 releases)
 * with real Deezer fan popularity scores and genres — using 0 Spotify API quota.
 * Returns `null` if the Worker endpoint is unavailable.
 */
export async function fetchCatalogArtistAlbums(
  artist: Artist,
  excludeNonStudio = true,
): Promise<{ albums: Album[]; genres: string[] } | null> {
  const params = new URLSearchParams();
  if (artist.id.startsWith('dz_')) {
    params.set('id', artist.id.replace(/^dz_/, ''));
  }
  params.set('name', artist.name);

  const data = await fetchWorkerJson<CatalogArtistResponse>(
    `/api/catalog/artist?${params.toString()}`,
  );
  if (!data || !Array.isArray(data.albums)) return null;

  const rawAll = data.albums;
  const effectiveGenres =
    artist.genres.length > 0 && artist.genres[0].toLowerCase() !== 'music'
      ? artist.genres
      : data.genres && data.genres.length > 0
        ? data.genres
        : ['music'];

  // Separate studio albums + EPs from singles and compilations
  const studioAndEps = rawAll.filter(
    (a) => a.recordType === 'album' || a.recordType === 'ep',
  );
  const singles = rawAll.filter((a) => a.recordType === 'single');
  const compiles = rawAll.filter((a) => a.recordType === 'compile');

  const maxFans = Math.max(1, ...rawAll.map((a) => a.fans ?? 0));

  const mapList = (list: CatalogArtistAlbumRaw[], isSingleFallback = false): Album[] => {
    const years = list
      .map((a) => parseInt((a.releaseDate || '').slice(0, 4), 10))
      .filter((y) => !Number.isNaN(y));
    const minYear = years.length ? Math.min(...years) : 2000;
    const maxYear = years.length ? Math.max(...years) : 2025;
    const yearSpan = Math.max(1, maxYear - minYear);

    return list.map((raw, idx) => {
      const releaseYear = parseInt((raw.releaseDate || '').slice(0, 4), 10);
      const recencyRatio = Number.isNaN(releaseYear)
        ? 0.5
        : (releaseYear - minYear) / yearSpan;
      const recencyBonus = Math.round(recencyRatio * 6);

      let score: number;
      if (raw.fans > 0) {
        const ratio = Math.log10(raw.fans + 1) / Math.log10(maxFans + 1);
        score = Math.min(99, Math.round(45 + ratio * 54));
      } else {
        const base = isSingleFallback
          ? Math.max(25, 50 - idx * 2)
          : Math.max(40, 65 - idx * 2);
        score = Math.min(95, base + recencyBonus);
      }

      if (isSingleFallback) {
        score = Math.max(20, score - 12);
      }

      const albumGenres =
        raw.genre && !effectiveGenres.includes(raw.genre)
          ? [raw.genre, ...effectiveGenres.filter((g) => g !== 'music')].slice(0, 3)
          : effectiveGenres;

      const defaultTrackEstimate =
        raw.recordType === 'single' ? 1 : raw.recordType === 'ep' ? 5 : 10;

      const releaseType: Album['releaseType'] =
        raw.recordType === 'single' ? 'single' : raw.recordType === 'ep' ? 'ep' : 'album';

      return {
        id: `dz_${raw.id}`,
        artistId: artist.id,
        artistName: artist.name,
        name: raw.title,
        releaseDate: raw.releaseDate,
        releaseType,
        totalTracks: defaultTrackEstimate,
        durationMs: 0,
        imageUrl: raw.imageUrl,
        spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${raw.title} ${artist.name}`)}/albums`,
        genres: albumGenres.length ? albumGenres : ['music'],
        popularityScore: score,
        tracks: [],
        status: 'unheard',
        source: 'spotify',
      };
    });
  };

  let results = deduplicateAlbums(mapList(studioAndEps, false), excludeNonStudio);

  // If fewer than 4 albums/EPs, include singles
  if (results.length < 4 && singles.length > 0) {
    const existingTitles = new Set(results.map((a) => normalizeAlbumTitle(a.name)));
    const dedupedSingles = deduplicateAlbums(mapList(singles, true), excludeNonStudio).filter(
      (s) => !existingTitles.has(normalizeAlbumTitle(s.name)),
    );
    results = [...results, ...dedupedSingles];
  }

  // Last resort for legacy/compilation-only artists
  if (results.length === 0 && compiles.length > 0) {
    results = deduplicateAlbums(mapList(compiles, false), false);
  }

  return { albums: results, genres: effectiveGenres };
}

/**
 * Hydrates an album's exact tracklist, duration, track count, and genres via Worker Deezer endpoint.
 */
export async function fetchCatalogAlbumTracks(album: Album): Promise<{
  tracks: TrackSummary[];
  durationMs: number;
  totalTracks: number;
  genres: string[];
} | null> {
  const params = new URLSearchParams();
  if (album.id.startsWith('dz_')) {
    params.set('id', album.id.replace(/^dz_/, ''));
  } else {
    params.set('album', album.name);
    params.set('artist', album.artistName);
  }

  const data = await fetchWorkerJson<CatalogAlbumResponse>(
    `/api/catalog/album?${params.toString()}`,
  );
  if (!data || !Array.isArray(data.tracks) || data.tracks.length === 0) return null;

  const tracks: TrackSummary[] = data.tracks.map((t) => ({
    id: t.id,
    trackNumber: t.trackNumber,
    name: t.name,
    durationMs: t.durationMs,
  }));

  return {
    tracks,
    durationMs: data.durationMs ?? tracks.reduce((s, t) => s + t.durationMs, 0),
    totalTracks: data.totalTracks ?? tracks.length,
    genres: data.genres ?? [],
  };
}
