import type { Album, AppSettings, DailyPick } from '../types/models';

const EDITION_SUFFIX_PATTERN =
  /\s*(\(|\[|-)\s*(\d+(st|nd|rd|th)?\s+)?(deluxe|super deluxe|expanded|remaster(ed)?|anniversary|special|collector'?s?|bonus track|live|acoustic|instrumental|commentary|tour edition|complete edition|mono|stereo|reissue|edition|version)[^)\]]*(\)|\])?/gi;

const LIVE_OR_DELUXE_PATTERN =
  /\b(deluxe|super deluxe|expanded edition|remaster(ed)?|anniversary edition|live at|live from|live in|unplugged|commentary|instrumental|karaoke)\b/i;

export function normalizeAlbumTitle(name: string): string {
  return name
    .replace(EDITION_SUFFIX_PATTERN, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function isDeluxeOrLiveEdition(name: string): boolean {
  return LIVE_OR_DELUXE_PATTERN.test(name);
}

/**
 * Deduplicates albums by artist + normalized canonical title, preferring the
 * non-deluxe/non-live edition or the one with higher popularityScore.
 */
export function deduplicateAlbums(albums: Album[], excludeDeluxeLive = true): Album[] {
  const byKey = new Map<string, Album>();

  for (const album of albums) {
    if (excludeDeluxeLive && /\b(live at|live from|live in|unplugged|commentary|karaoke|instrumental)\b/i.test(album.name)) {
      continue;
    }

    const key = `${album.artistId}::${normalizeAlbumTitle(album.name)}`;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, album);
      continue;
    }

    const existingIsSpecial = isDeluxeOrLiveEdition(existing.name);
    const currentIsSpecial = isDeluxeOrLiveEdition(album.name);

    // Prefer canonical studio album over deluxe/remaster, otherwise higher popularity
    if (existingIsSpecial && !currentIsSpecial) {
      byKey.set(key, album);
    } else if (existingIsSpecial === currentIsSpecial && album.popularityScore > existing.popularityScore) {
      byKey.set(key, album);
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
  const candidates = albums.filter(
    (a) => a.status === 'unheard' && !excluded.has(a.id) && a.totalTracks >= 4,
  );

  if (candidates.length === 0) {
    return null;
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

  if (settings.popularityWeight === 'deep_cuts') {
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
