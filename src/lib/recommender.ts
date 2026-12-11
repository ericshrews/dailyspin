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

  const scored = candidates.map((album) => {
    const pop = Math.max(10, Math.min(100, album.popularityScore || 50));

    // 1. Popularity base weight
    let weight: number;
    if (settings.popularityWeight === 'popular') {
      // Strongly favors popular albums (cubic curve)
      weight = Math.pow(pop / 20, 2.6);
    } else if (settings.popularityWeight === 'balanced') {
      weight = Math.pow(pop / 25, 1.3);
    } else {
      // deep_cuts: slightly favors lesser-known albums
      weight = Math.pow((115 - pop) / 25, 1.4);
    }

    // 2. Genre rotation multiplier
    const albumGenres = album.genres.map((g) => g.toLowerCase());
    const matchesYesterdayGenre = albumGenres.some((g) => yesterdayGenres.has(g));
    const matchesRecentGenre = albumGenres.some((g) => recentGenres.has(g));
    const isFreshGenre = albumGenres.length > 0 && !matchesRecentGenre;

    if (settings.mixGenres && recentGenres.size > 0) {
      if (isFreshGenre) {
        weight *= 2.4;
      } else if (matchesYesterdayGenre) {
        weight *= 0.25;
      } else if (matchesRecentGenre) {
        weight *= 0.65;
      }
    }

    // 3. Artist cooldown
    if (hasFreshArtist && recentArtistIds.has(album.artistId)) {
      weight *= 0.12;
    }

    return {
      album,
      weight: Math.max(0.01, weight),
      isFreshGenre,
      isPopular: pop >= 75,
    };
  });

  // Weighted random pick
  const totalWeight = scored.reduce((sum, item) => sum + item.weight, 0);
  let r = randomFn() * totalWeight;
  let chosen = scored[scored.length - 1];

  for (const item of scored) {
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
    reasonParts.push('Essential release');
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
