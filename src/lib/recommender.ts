import type { Album, AppSettings, DailyPick } from '../types/models';

const EDITION_SUFFIX_PATTERN =
  /\s*(\(|\[|-)\s*(\d+(st|nd|rd|th)?\s+)?(deluxe|super deluxe|expanded|remaster(ed)?|anniversary|special|collector'?s?|bonus track|live|acoustic|instrumental|commentary|tour edition|complete edition|mono|stereo|reissue|edition|version)[^)\]]*(\)|\])?/gi;

const DELUXE_EDITION_PATTERN =
  /\b(super deluxe|deluxe|expanded|complete edition|bonus track|platinum edition|collector'?s?|anniversary)\b/i;

const NON_STUDIO_PATTERN =
  /\b(live at|live from|live in|unplugged|commentary|karaoke|instrumental|acapella|sped up|slowed)\b/i;

export function normalizeAlbumTitle(name: string): string {
  return name
    .replace(EDITION_SUFFIX_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isDeluxeEdition(name: string): boolean {
  return DELUXE_EDITION_PATTERN.test(name);
}

/**
 * Deduplicates albums by artist + normalized canonical title, prioritizing
 * Deluxe / Expanded editions (and higher track count / popularity) while
 * optionally excluding live, karaoke, commentary, and instrumental releases.
 */
export function deduplicateAlbums(albums: Album[], excludeNonStudio = true): Album[] {
  const byKey = new Map<string, Album>();

  for (const album of albums) {
    if (excludeNonStudio && NON_STUDIO_PATTERN.test(album.name)) {
      continue;
    }

    const key = `${album.artistId}::${normalizeAlbumTitle(album.name)}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, album);
      continue;
    }

    const existingIsDeluxe = isDeluxeEdition(existing.name);
    const currentIsDeluxe = isDeluxeEdition(album.name);

    // Prioritize Deluxe / Expanded edition over standard release
    if (!existingIsDeluxe && currentIsDeluxe) {
      byKey.set(key, {
        ...album,
        popularityScore: Math.max(album.popularityScore, existing.popularityScore),
      });
    } else if (existingIsDeluxe && !currentIsDeluxe) {
      // Keep existing deluxe, but inherit higher popularity if standard ranked higher
      byKey.set(key, {
        ...existing,
        popularityScore: Math.max(existing.popularityScore, album.popularityScore),
      });
    } else if (
      album.totalTracks > existing.totalTracks ||
      (album.totalTracks === existing.totalTracks &&
        album.popularityScore > existing.popularityScore)
    ) {
      byKey.set(key, {
        ...album,
        popularityScore: Math.max(album.popularityScore, existing.popularityScore),
      });
    }
  }

  return Array.from(byKey.values());
}

export interface PickResult {
  album: Album;
  reason: string;
}

/**
 * Selects an unheard album weighted by popularity, genre diversity, and artist cooldown.
 */
export function pickDailyAlbum(params: {
  albums: Album[];
  recentPicks: DailyPick[];
  allAlbumsById: Map<string, Album>;
  settings: AppSettings;
  excludeAlbumIds?: string[];
  randomFn?: () => number;
}): PickResult | null {
  const {
    albums,
    recentPicks,
    allAlbumsById,
    settings,
    excludeAlbumIds = [],
    randomFn = Math.random,
  } = params;

  const excluded = new Set(excludeAlbumIds);
  const allEligible = albums.filter(
    (a) => a.status === 'unheard' && !excluded.has(a.id) && a.totalTracks >= 1,
  );

  if (allEligible.length === 0) {
    return null;
  }

  // Busy-day Short (<40m) filter: prefer albums <= 42m (or <= 9 tracks when duration isn't cached yet)
  let candidates = allEligible;
  let usedShortFilter = false;
  if (settings.lengthFilter === 'short') {
    const shortPool = allEligible.filter((a) =>
      a.durationMs > 0 ? a.durationMs <= 42 * 60_000 : a.totalTracks <= 9,
    );
    if (shortPool.length > 0) {
      candidates = shortPool;
      usedShortFilter = true;
    }
  }

  // Inspect recent picks (most recent first)
  const sortedRecent = [...recentPicks]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5);

  const recentArtistIds = new Set<string>();
  const recentGenres = new Set<string>();
  let yesterdayGenres = new Set<string>();

  sortedRecent.forEach((pick, index) => {
    const pickedAlbum = allAlbumsById.get(pick.albumId);
    if (!pickedAlbum) return;
    if (index < 3) {
      recentArtistIds.add(pickedAlbum.artistId);
    }
    for (const g of pickedAlbum.genres) {
      const lower = g.toLowerCase();
      recentGenres.add(lower);
      if (index === 0) {
        yesterdayGenres.add(lower);
      }
    }
  });

  // Check if we have any candidate outside recentArtistIds
  const hasFreshArtist = candidates.some((c) => !recentArtistIds.has(c.artistId));

  // Group candidates by artist so Stage 1 picks an artist (with genre rotation & cooldown)
  // and Stage 2 picks the best album for that artist according to popularityWeight.
  const byArtist = new Map<string, Album[]>();
  for (const album of candidates) {
    const list = byArtist.get(album.artistId) ?? [];
    list.push(album);
    byArtist.set(album.artistId, list);
  }

  const artistEntries = Array.from(byArtist.entries()).map(([artistId, artistAlbums]) => {
    // Sort artist's unheard albums by popularity desc, then newer releaseDate desc
    const sortedAlbums = [...artistAlbums].sort((a, b) => {
      const popDiff = (b.popularityScore || 50) - (a.popularityScore || 50);
      if (popDiff !== 0) return popDiff;
      return (b.releaseDate || '').localeCompare(a.releaseDate || '');
    });

    // Stage 2: Select album for this artist
    let selectedAlbum: Album;
    if (settings.popularityWeight === 'popular') {
      // Strictly pick this artist's #1 most popular unheard album
      selectedAlbum = sortedAlbums[0];
    } else if (settings.popularityWeight === 'balanced') {
      // Weighted pick across top 3 unheard albums
      const topSlice = sortedAlbums.slice(0, 3);
      const weights = topSlice.map((a) => Math.max(1, a.popularityScore || 50));
      const total = weights.reduce((s, w) => s + w, 0);
      let roll = randomFn() * total;
      selectedAlbum = topSlice[topSlice.length - 1];
      for (let i = 0; i < topSlice.length; i++) {
        roll -= weights[i];
        if (roll <= 0) {
          selectedAlbum = topSlice[i];
          break;
        }
      }
    } else {
      // deep_cuts: pick from the lower-popularity half
      const reversed = [...sortedAlbums].reverse();
      selectedAlbum = reversed[0];
    }

    // Stage 1: Score this artist for today's pick (genre rotation + cooldown + popularity)
    const pop = Math.max(10, Math.min(100, selectedAlbum.popularityScore || 50));
    let weight =
      settings.popularityWeight === 'popular'
        ? Math.pow(pop / 20, 2.2)
        : settings.popularityWeight === 'balanced'
          ? Math.pow(pop / 25, 1.2)
          : Math.pow((115 - pop) / 25, 1.2);

    const albumGenres = selectedAlbum.genres.map((g) => g.toLowerCase());
    const matchesYesterdayGenre = albumGenres.some((g) => yesterdayGenres.has(g));
    const matchesRecentGenre = albumGenres.some((g) => recentGenres.has(g));
    const isFreshGenre = albumGenres.length > 0 && !matchesRecentGenre;

    if (settings.mixGenres && recentGenres.size > 0) {
      if (isFreshGenre) {
        weight *= 2.6;
      } else if (matchesYesterdayGenre) {
        weight *= 0.2;
      } else if (matchesRecentGenre) {
        weight *= 0.6;
      }
    }

    if (hasFreshArtist && recentArtistIds.has(artistId)) {
      weight *= 0.1;
    }

    return {
      album: selectedAlbum,
      weight: Math.max(0.01, weight),
      isFreshGenre,
      isPopular: pop >= 75,
    };
  });

  // Weighted random artist selection
  const totalWeight = artistEntries.reduce((sum, item) => sum + item.weight, 0);
  let r = randomFn() * totalWeight;
  let chosen = artistEntries[artistEntries.length - 1];

  for (const item of artistEntries) {
    r -= item.weight;
    if (r <= 0) {
      chosen = item;
      break;
    }
  }

  const primaryGenre = chosen.album.genres[0];
  const reasonParts: string[] = [];

  if (usedShortFilter) {
    reasonParts.push('Quick spin');
  } else if (settings.popularityWeight === 'deep_cuts') {
    reasonParts.push('Deep cut');
  } else if (chosen.isPopular) {
    reasonParts.push('Most popular');
  } else {
    reasonParts.push('Fan favorite');
  }

  if (settings.mixGenres && chosen.isFreshGenre && primaryGenre) {
    reasonParts.push(`Fresh genre: ${capitalizeGenre(primaryGenre)}`);
  } else if (primaryGenre) {
    reasonParts.push(capitalizeGenre(primaryGenre));
  }

  return {
    album: chosen.album,
    reason: reasonParts.join(' • '),
  };
}

export function capitalizeGenre(genre: string): string {
  if (genre.trim().toLowerCase() === 'r&b') return 'R&B';
  return genre
    .split(' ')
    .map((word) => {
      if (word.toLowerCase() === 'r&b') return 'R&B';
      return word.length > 0 ? word[0].toUpperCase() + word.slice(1) : '';
    })
    .join(' ');
}

export function getAlbumReleaseType(album: Album): 'album' | 'ep' | 'single' {
  if (album.releaseType) return album.releaseType;
  if (/\bep\b/i.test(album.name)) return 'ep';
  if (album.totalTracks <= 2) return 'single';
  if (album.totalTracks <= 6) return 'ep';
  return 'album';
}

export function formatExploredLabel(albums: Album[]): string {
  if (albums.length === 0) return 'Albums explored';
  let hasAlbum = false;
  let hasEp = false;
  let hasSingle = false;
  for (const a of albums) {
    const t = getAlbumReleaseType(a);
    if (t === 'album') hasAlbum = true;
    else if (t === 'ep') hasEp = true;
    else hasSingle = true;
  }
  const parts: string[] = [];
  if (hasAlbum) parts.push('Albums');
  if (hasEp) parts.push('EPs');
  if (hasSingle) parts.push('Singles');
  return `${parts.join('/')} explored`;
}
