import type { Album, Artist, TrackSummary } from '../types/models';
import { fetchMusicBrainzGenres } from './enrichmentApi';
import { deduplicateAlbums, isDeluxeEdition, normalizeAlbumTitle } from './recommender';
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Gentle client-side pacing (250ms between Spotify calls) to stay well under
// Spotify 2026 Development Mode burst rate limits.
let lastRequestAt = 0;
async function paceRequest(): Promise<void> {
  const now = Date.now();
  const elapsed = now - lastRequestAt;
  if (elapsed < 250) {
    await sleep(250 - elapsed);
  }
  lastRequestAt = Date.now();
}

async function spotifyFetch<T>(clientId: string, path: string, attempt = 0): Promise<T> {
  await paceRequest();
  const token = await getValidSpotifyToken(clientId);
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 429) {
    const retryAfterSec = Number(res.headers.get('Retry-After') || '2');
    if (attempt < 3 && retryAfterSec <= 10) {
      const waitMs = Math.max(1500, (retryAfterSec + 1) * 1000);
      await sleep(waitMs);
      return spotifyFetch<T>(clientId, path, attempt + 1);
    }
    throw new Error(
      `Spotify rate limit reached — please wait ${Math.max(3, retryAfterSec)}s and try again.`,
    );
  }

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

const IMPORT_CACHE_KEY = 'dailyspin_spotify_import_cache';
const IMPORT_CACHE_TTL_MS = 10 * 60_000;

export async function fetchUserSpotifyArtists(clientId: string): Promise<Artist[]> {
  try {
    const cachedRaw = sessionStorage.getItem(IMPORT_CACHE_KEY);
    if (cachedRaw) {
      const cached = JSON.parse(cachedRaw) as { fetchedAt: number; artists: Artist[] };
      if (Date.now() - cached.fetchedAt < IMPORT_CACHE_TTL_MS && Array.isArray(cached.artists)) {
        return cached.artists;
      }
    }
  } catch {
    // ignore storage errors
  }

  const seen = new Map<string, Artist>();
  let firstError: Error | null = null;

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
  } catch (err) {
    if (err instanceof Error && !firstError) firstError = err;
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
  } catch (err) {
    if (err instanceof Error && !firstError) firstError = err;
  }

  const results = Array.from(seen.values());
  if (results.length === 0 && firstError) {
    throw firstError;
  }

  if (results.length > 0) {
    try {
      sessionStorage.setItem(
        IMPORT_CACHE_KEY,
        JSON.stringify({ fetchedAt: Date.now(), artists: results }),
      );
    } catch {
      // ignore quota errors
    }
  }

  return results;
}

function isEpRelease(raw: SpotifyAlbumRaw): boolean {
  return raw.total_tracks >= 4 || /\bep\b/i.test(raw.name);
}

/**
 * Fetches an artist's studio albums + EPs (paginated at limit=10 for 2026 Spotify Dev Mode).
 * If an artist has fewer than 4 deduplicated albums/EPs, also includes their singles.
 */
export async function fetchSpotifyArtistAlbums(
  clientId: string,
  artist: Artist,
  excludeNonStudio = true,
): Promise<Album[]> {
  const rawArtistId = artist.id.replace(/^sp_/, '');

  // 1. Fetch studio albums (up to 20 — keeps API calls lean under Dev Mode limits)
  const fetchedAlbums: SpotifyAlbumRaw[] = [];
  for (let offset = 0; offset < 20; offset += 10) {
    const page = await spotifyFetch<{ items: SpotifyAlbumRaw[]; next?: string | null }>(
      clientId,
      `/artists/${rawArtistId}/albums?include_groups=album&limit=10&offset=${offset}`,
    );
    const items = page.items ?? [];
    fetchedAlbums.push(...items);
    if (!page.next || items.length < 10) break;
  }

  // 2. Fetch latest 10 singles & EPs in a single request
  let fetchedSinglesAndEps: SpotifyAlbumRaw[] = [];
  try {
    const singlePage = await spotifyFetch<{ items: SpotifyAlbumRaw[] }>(
      clientId,
      `/artists/${rawArtistId}/albums?include_groups=single&limit=10&offset=0`,
    );
    fetchedSinglesAndEps = singlePage.items ?? [];
  } catch {
    // Non-fatal if singles/EPs fetch fails; keep studio albums
  }

  const epItems = fetchedSinglesAndEps.filter(isEpRelease);
  const singleItems = fetchedSinglesAndEps.filter((item) => !isEpRelease(item));

  // 3. Enrich sub-genres via MusicBrainz if Spotify returned no genres
  let effectiveGenres = artist.genres;
  if (
    effectiveGenres.length === 0 ||
    (effectiveGenres.length === 1 && effectiveGenres[0].toLowerCase() === 'music')
  ) {
    const mbGenres = await fetchMusicBrainzGenres(artist.name);
    if (mbGenres.length > 0) {
      effectiveGenres = mbGenres;
    }
  }

  // 4. Fetch real album fan counts via Cloudflare Worker /api/popularity (Deezer public API)
  let fansByTitle: Record<string, number> = {};
  try {
    const popRes = await fetch(`/api/popularity?artist=${encodeURIComponent(artist.name)}`);
    if (popRes.ok) {
      const contentType = popRes.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const popJson = (await popRes.json()) as { fansByTitle?: Record<string, number> };
        fansByTitle = popJson.fansByTitle ?? {};
      }
    }
  } catch {
    // Non-fatal fallback to Spotify search rank
  }

  // 4. Fallback: Spotify search-ranked releases for this artist
  const rankByNormalizedTitle = new Map<string, number>();
  if (Object.keys(fansByTitle).length === 0) {
    try {
      const searchRes = await spotifyFetch<{ albums?: { items: SpotifyAlbumRaw[] } }>(
        clientId,
        `/search?type=album&limit=10&q=${encodeURIComponent(`artist:"${artist.name}"`)}`,
      );
      const rankedItems = searchRes.albums?.items ?? [];
      rankedItems.forEach((item, index) => {
        const norm = normalizeAlbumTitle(item.name);
        if (!rankByNormalizedTitle.has(norm)) {
          rankByNormalizedTitle.set(norm, Math.max(55, 95 - index * 4));
        }
      });
    } catch {
      // Fallback to release-date scoring
    }
  }

  const maxFans = Math.max(1, ...Object.values(fansByTitle));

  const mapRawList = (rawList: SpotifyAlbumRaw[], isSingleFallback = false): Album[] => {
    const years = rawList
      .map((a) => parseInt((a.release_date || '').slice(0, 4), 10))
      .filter((y) => !Number.isNaN(y));
    const minYear = years.length ? Math.min(...years) : 2000;
    const maxYear = years.length ? Math.max(...years) : 2025;
    const yearSpan = Math.max(1, maxYear - minYear);

    return rawList.map((raw, idx) => {
      const normTitle = normalizeAlbumTitle(raw.name);
      const releaseYear = parseInt((raw.release_date || '').slice(0, 4), 10);
      const recencyRatio = Number.isNaN(releaseYear)
        ? 0.5
        : (releaseYear - minYear) / yearSpan;
      const recencyBonus = Math.round(recencyRatio * 6);

      let derivedScore: number;
      if (typeof raw.popularity === 'number') {
        derivedScore = raw.popularity;
      } else if (typeof fansByTitle[normTitle] === 'number' && fansByTitle[normTitle] > 0) {
        // Normalize real fan counts relative to this artist's #1 album (50..99)
        const ratio = Math.log10(fansByTitle[normTitle] + 1) / Math.log10(maxFans + 1);
        derivedScore = Math.min(99, Math.round(45 + ratio * 54));
      } else {
        const defaultBase = isSingleFallback
          ? Math.max(25, 50 - idx * 2)
          : Math.max(35, 62 - idx * 2);
        const searchScore = rankByNormalizedTitle.get(normTitle) ?? defaultBase;
        derivedScore = Math.min(98, searchScore + recencyBonus);
      }

      // Slight studio album preference over 1-track singles
      if (isSingleFallback) {
        derivedScore = Math.max(20, derivedScore - 12);
      }

      const releaseType: Album['releaseType'] = isSingleFallback
        ? 'single'
        : raw.album_type === 'single'
          ? 'ep'
          : 'album';

      return {
        id: `sp_${raw.id}`,
        artistId: artist.id,
        artistName: artist.name,
        name: raw.name,
        releaseDate: raw.release_date,
        releaseType,
        totalTracks: raw.total_tracks,
        durationMs: 0,
        imageUrl: raw.images?.[0]?.url,
        spotifyUrl: raw.external_urls?.spotify ?? `https://open.spotify.com/album/${raw.id}`,
        genres: effectiveGenres,
        popularityScore: derivedScore,
        tracks: [],
        status: 'unheard',
        source: 'spotify',
      };
    });
  };

  // Deduplicate Albums + EPs first
  const albumsAndEps = deduplicateAlbums(
    mapRawList([...fetchedAlbums, ...epItems], false),
    excludeNonStudio,
  );

  // If the artist has fewer than 4 albums/EPs, also include their singles
  if (albumsAndEps.length < 4 && singleItems.length > 0) {
    const existingTitles = new Set(albumsAndEps.map((a) => normalizeAlbumTitle(a.name)));
    const dedupedSingles = deduplicateAlbums(
      mapRawList(singleItems, true),
      excludeNonStudio,
    ).filter((s) => !existingTitles.has(normalizeAlbumTitle(s.name)));

    return [...albumsAndEps, ...dedupedSingles];
  }

  return albumsAndEps;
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

function cleanTrackTitle(title: string): string {
  return title
    .replace(/\s*(\(|\[)\s*(feat\.?|ft\.?|with|remaster(ed)?|bonus track|album version|radio edit)[^)\]]*(\)|\])/gi, '')
    .replace(/\s+-\s*(remaster(ed)?|bonus track|single version|radio edit).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function resolveSpotifyTrackUri(
  clientId: string,
  track: { id?: string; name?: string; artistName?: string },
): Promise<string | null> {
  if (track.id && track.id.startsWith('sp_')) {
    return `spotify:track:${track.id.replace(/^sp_/, '')}`;
  }
  if (!track.name || !track.artistName) return null;

  const cleaned = cleanTrackTitle(track.name) || track.name;
  const strictQ = `track:"${cleaned}" artist:"${track.artistName}"`;
  const strict = await spotifyFetch<{ tracks?: { items: Array<{ id: string }> } }>(
    clientId,
    `/search?type=track&limit=3&q=${encodeURIComponent(strictQ)}`,
  );
  if (strict.tracks?.items?.[0]) {
    return `spotify:track:${strict.tracks.items[0].id}`;
  }

  // Broader fallback for tracks with punctuation or feature-credit differences
  const broadQ = `${cleaned} ${track.artistName}`;
  const broad = await spotifyFetch<{ tracks?: { items: Array<{ id: string }> } }>(
    clientId,
    `/search?type=track&limit=3&q=${encodeURIComponent(broadQ)}`,
  );
  if (broad.tracks?.items?.[0]) {
    return `spotify:track:${broad.tracks.items[0].id}`;
  }
  return null;
}

/**
 * Ensures the user's private "DailySpin Gems" playlist exists on Spotify,
 * creating it via POST /me/playlists (with /users/{id}/playlists fallback).
 */
export async function ensureDailySpinGemsPlaylist(
  clientId: string,
  existingPlaylistId?: string,
): Promise<{ playlistId: string; playlistUrl: string }> {
  const existing = existingPlaylistId?.trim();
  if (existing) {
    return {
      playlistId: existing,
      playlistUrl: `https://open.spotify.com/playlist/${existing}`,
    };
  }

  const token = await getValidSpotifyToken(clientId);
  const body = JSON.stringify({
    name: 'DailySpin Gems',
    description: 'Standout tracks discovered via DailySpin.',
    public: false,
  });

  await paceRequest();
  let createRes = await fetch(`${API_BASE}/me/playlists`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body,
  });

  // Fallback for older Spotify API routing if /me/playlists returns 404/405
  if (createRes.status === 404 || createRes.status === 405) {
    const me = await spotifyFetch<{ id: string }>(clientId, '/me');
    await paceRequest();
    createRes = await fetch(`${API_BASE}/users/${encodeURIComponent(me.id)}/playlists`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body,
    });
  }

  if (createRes.status === 403 || createRes.status === 401) {
    throw new Error('NEEDS_PLAYLIST_SCOPE');
  }
  if (!createRes.ok) {
    let detail = '';
    try {
      const errJson = (await createRes.json()) as { error?: { message?: string } };
      if (errJson.error?.message) detail = `: ${errJson.error.message}`;
    } catch {
      // ignore
    }
    throw new Error(`Could not create DailySpin Gems playlist (${createRes.status})${detail}`);
  }

  const created = (await createRes.json()) as { id: string };
  return {
    playlistId: created.id,
    playlistUrl: `https://open.spotify.com/playlist/${created.id}`,
  };
}

async function fetchExistingPlaylistTrackUris(
  clientId: string,
  playlistId: string,
): Promise<Set<string> | null> {
  const token = await getValidSpotifyToken(clientId);
  const uris = new Set<string>();

  for (let offset = 0; offset < 100; offset += 10) {
    await paceRequest();
    let res = await fetch(
      `${API_BASE}/playlists/${playlistId}/items?limit=10&offset=${offset}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (res.status === 404) {
      res = await fetch(
        `${API_BASE}/playlists/${playlistId}/tracks?limit=10&offset=${offset}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
    }
    if (res.status === 404) {
      // Playlist itself no longer exists on Spotify
      return null;
    }
    if (!res.ok) break;

    const json = (await res.json()) as {
      items?: Array<{ item?: { uri?: string }; track?: { uri?: string } }>;
      next?: string | null;
    };
    const items = json.items ?? [];
    for (const entry of items) {
      const uri = entry.item?.uri ?? entry.track?.uri;
      if (uri) uris.add(uri);
    }
    if (!json.next || items.length < 10) break;
  }

  return uris;
}

/**
 * Adds a standout track to the user's private "DailySpin Gems" Spotify playlist,
 * deduplicating against existing tracks and recreating the playlist if deleted.
 */
export async function addTrackToDailySpinGems(
  clientId: string,
  existingPlaylistId: string | undefined,
  track: { id?: string; name?: string; artistName?: string },
  knownUris?: Set<string>,
): Promise<{ playlistId: string; playlistUrl: string; added: boolean }> {
  let { playlistId, playlistUrl } = await ensureDailySpinGemsPlaylist(
    clientId,
    existingPlaylistId,
  );

  const trackUri = await resolveSpotifyTrackUri(clientId, track);
  if (!trackUri) {
    throw new Error(`Could not find "${track.name ?? 'track'}" on Spotify.`);
  }

  if (knownUris && knownUris.has(trackUri)) {
    return { playlistId, playlistUrl, added: false };
  }

  const postUri = async (targetPlaylistId: string): Promise<Response> => {
    const token = await getValidSpotifyToken(clientId);
    await paceRequest();
    // 2026 Spotify Web API uses /playlists/{id}/items (fallback to /tracks for legacy keys)
    let res = await fetch(`${API_BASE}/playlists/${targetPlaylistId}/items`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uris: [trackUri] }),
    });
    if (res.status === 404) {
      res = await fetch(`${API_BASE}/playlists/${targetPlaylistId}/tracks`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ uris: [trackUri] }),
      });
    }
    return res;
  };

  let addRes = await postUri(playlistId);

  // If the stored playlist ID was deleted in Spotify, transparently recreate it once
  if (addRes.status === 404 && existingPlaylistId) {
    const fresh = await ensureDailySpinGemsPlaylist(clientId, undefined);
    playlistId = fresh.playlistId;
    playlistUrl = fresh.playlistUrl;
    addRes = await postUri(playlistId);
  }

  if (addRes.status === 403 || addRes.status === 401) {
    throw new Error('NEEDS_PLAYLIST_SCOPE');
  }
  if (!addRes.ok) {
    throw new Error(`Could not add track to DailySpin Gems (${addRes.status})`);
  }

  knownUris?.add(trackUri);
  return { playlistId, playlistUrl, added: true };
}

/**
 * Loads existing track URIs in DailySpin Gems for deduplicated batch backfill.
 * Returns null if the playlist was deleted on Spotify.
 */
export async function getDailySpinGemsTrackUris(
  clientId: string,
  playlistId: string,
): Promise<Set<string> | null> {
  return fetchExistingPlaylistTrackUris(clientId, playlistId);
}

function stripEpSuffix(title: string): string {
  return normalizeAlbumTitle(title)
    .replace(/\s*(\(|\[|-)?\s*\bep\b\s*(\)|\])?\s*$/i, '')
    .trim();
}

/**
 * Resolves a Deezer-catalog album, EP, or single to its exact Spotify /album/{id} URL
 * (1–2 lightweight calls on demand, cached in IndexedDB), preserving Deluxe/Expanded editions.
 */
export async function resolveSpotifyAlbumUrl(
  clientId: string,
  albumName: string,
  artistName: string,
  preferDeluxe = true,
): Promise<string | null> {
  try {
    const cleanTitle = stripEpSuffix(albumName) || normalizeAlbumTitle(albumName);
    const artistLower = artistName.toLowerCase();
    const albumLower = albumName.trim().toLowerCase();
    const explicitlyDeluxe = isDeluxeEdition(albumName);

    const scoreCandidate = (a: SpotifyAlbumRaw): number => {
      const hasArtist = (a.artists ?? []).some((ar) => ar.name.toLowerCase() === artistLower);
      if (!hasArtist) return -1;

      const candTitle = stripEpSuffix(a.name);
      const exactCanonical = candTitle === cleanTitle;
      const partialCanonical =
        !exactCanonical && (candTitle.includes(cleanTitle) || cleanTitle.includes(candTitle));

      let score = exactCanonical ? 1000 : partialCanonical ? 400 : 100;
      const candIsDeluxe = isDeluxeEdition(a.name);

      if (explicitlyDeluxe) {
        if (candIsDeluxe) score += 800;
        if (a.name.trim().toLowerCase() === albumLower) score += 300;
      } else if (preferDeluxe) {
        if (candIsDeluxe) score += 150;
      } else {
        if (!candIsDeluxe) score += 150;
      }

      // Among otherwise equal matches, prefer the fuller release (e.g. Deluxe / more tracks)
      score += Math.min(80, a.total_tracks ?? 0);
      return score;
    };

    const pickBest = (items: SpotifyAlbumRaw[]): SpotifyAlbumRaw | undefined => {
      let best: SpotifyAlbumRaw | undefined;
      let bestScore = -1;
      for (const item of items) {
        const s = scoreCandidate(item);
        if (s > bestScore) {
          bestScore = s;
          best = item;
        }
      }
      return bestScore >= 0 ? best : undefined;
    };

    const collected: SpotifyAlbumRaw[] = [];

    // 1. If the album is explicitly a Deluxe/Expanded edition, search with the full edition title first
    if (explicitlyDeluxe) {
      const deluxeRes = await spotifyFetch<{ albums?: { items: SpotifyAlbumRaw[] } }>(
        clientId,
        `/search?type=album&limit=10&q=${encodeURIComponent(`${albumName} ${artistName}`)}`,
      );
      collected.push(...(deluxeRes.albums?.items ?? []));
      const deluxeHit = pickBest(collected);
      if (deluxeHit && isDeluxeEdition(deluxeHit.name)) {
        return deluxeHit.external_urls?.spotify ?? `https://open.spotify.com/album/${deluxeHit.id}`;
      }
    }

    // 2. Strict fielded search on canonical title + artist (limit=10 catches both standard & deluxe)
    const strictQuery = `album:"${cleanTitle}" artist:"${artistName}"`;
    const strictRes = await spotifyFetch<{ albums?: { items: SpotifyAlbumRaw[] } }>(
      clientId,
      `/search?type=album&limit=10&q=${encodeURIComponent(strictQuery)}`,
    );
    collected.push(...(strictRes.albums?.items ?? []));
    let exact = pickBest(collected);

    // 3. Broader fallback for EPs/singles whose title punctuation differs on Spotify
    if (!exact) {
      const broadQuery = `${cleanTitle} ${artistName}`;
      const broadRes = await spotifyFetch<{ albums?: { items: SpotifyAlbumRaw[] } }>(
        clientId,
        `/search?type=album&limit=10&q=${encodeURIComponent(broadQuery)}`,
      );
      collected.push(...(broadRes.albums?.items ?? []));
      exact = pickBest(collected);
    }

    if (!exact) return null;
    return exact.external_urls?.spotify ?? `https://open.spotify.com/album/${exact.id}`;
  } catch {
    return null;
  }
}
