import { describe, expect, it } from 'vitest';
import {
  deduplicateAlbums,
  formatExploredLabel,
  getAlbumReleaseType,
  normalizeAlbumTitle,
  pickDailyAlbum,
} from '../recommender';
import { DEFAULT_SETTINGS, type Album, type DailyPick } from '../../types/models';

function makeAlbum(overrides: Partial<Album>): Album {
  return {
    id: 'alb_1',
    artistId: 'art_1',
    artistName: 'Artist One',
    name: 'Album One',
    releaseDate: '2015-01-01',
    totalTracks: 10,
    durationMs: 2_400_000,
    spotifyUrl: 'https://open.spotify.com/album/1',
    genres: ['indie rock'],
    popularityScore: 80,
    tracks: [],
    status: 'unheard',
    source: 'demo',
    ...overrides,
  };
}

describe('normalizeAlbumTitle & deduplicateAlbums', () => {
  it('strips deluxe, remastered, and anniversary suffixes', () => {
    expect(normalizeAlbumTitle('OK Computer (Remastered)')).toBe('ok computer');
    expect(normalizeAlbumTitle('In Rainbows (Deluxe Edition)')).toBe('in rainbows');
    expect(normalizeAlbumTitle('Kind of Blue - 50th Anniversary Edition')).toBe('kind of blue');
  });

  it('prioritizes deluxe edition over standard duplicate and excludes live albums', () => {
    const albums = [
      makeAlbum({ id: 'a1', name: 'In Rainbows (Deluxe Edition)', totalTracks: 18, popularityScore: 88 }),
      makeAlbum({ id: 'a2', name: 'In Rainbows', totalTracks: 10, popularityScore: 95 }),
      makeAlbum({ id: 'a3', name: 'Live at Red Rocks', popularityScore: 85 }),
    ];

    const deduped = deduplicateAlbums(albums, true);
    expect(deduped.map((a) => a.id)).toEqual(['a1']);
    expect(deduped[0].popularityScore).toBe(95);
  });
});

describe('pickDailyAlbum', () => {
  it('returns null when no unheard albums remain', () => {
    const albums = [makeAlbum({ id: 'a1', status: 'listened' })];
    const result = pickDailyAlbum({
      albums,
      recentPicks: [],
      allAlbumsById: new Map(albums.map((a) => [a.id, a])),
      settings: DEFAULT_SETTINGS,
    });
    expect(result).toBeNull();
  });

  it('excludes explicitly excluded (rerolled) album IDs', () => {
    const albums = [
      makeAlbum({ id: 'a1', popularityScore: 99 }),
      makeAlbum({ id: 'a2', popularityScore: 50 }),
    ];
    const result = pickDailyAlbum({
      albums,
      recentPicks: [],
      allAlbumsById: new Map(albums.map((a) => [a.id, a])),
      settings: DEFAULT_SETTINGS,
      excludeAlbumIds: ['a1'],
    });
    expect(result?.album.id).toBe('a2');
  });

  it('strongly favors fresh genres and avoids repeating yesterday genre when mixGenres is enabled', () => {
    const rockYesterday = makeAlbum({
      id: 'rock_yday',
      artistId: 'art_rock',
      genres: ['indie rock'],
      popularityScore: 90,
      status: 'listened',
    });
    const rockToday = makeAlbum({
      id: 'rock_today',
      artistId: 'art_rock2',
      genres: ['indie rock'],
      popularityScore: 85,
    });
    const jazzToday = makeAlbum({
      id: 'jazz_today',
      artistId: 'art_jazz',
      genres: ['jazz'],
      popularityScore: 85,
    });

    const recentPicks: DailyPick[] = [
      {
        date: '2026-12-09',
        albumId: 'rock_yday',
        reason: 'Essential release',
        revealed: true,
        rerollsUsed: 0,
        rerolledIds: [],
        bonusAlbumIds: [],
      },
    ];

    const all = [rockYesterday, rockToday, jazzToday];
    const allMap = new Map(all.map((a) => [a.id, a]));

    let jazzCount = 0;
    const samples = 100;
    for (let i = 0; i < samples; i++) {
      const pick = pickDailyAlbum({
        albums: [rockToday, jazzToday],
        recentPicks,
        allAlbumsById: allMap,
        settings: { ...DEFAULT_SETTINGS, mixGenres: true },
        randomFn: () => (i + 0.5) / samples,
      });
      if (pick?.album.id === 'jazz_today') jazzCount += 1;
    }

    expect(jazzCount).toBeGreaterThan(80);
  });

  it('heavily weights popular albums when popularityWeight is "popular"', () => {
    const popular = makeAlbum({ id: 'pop', artistId: 'a1', popularityScore: 98, genres: ['pop'] });
    const obscure = makeAlbum({ id: 'obs', artistId: 'a2', popularityScore: 25, genres: ['pop'] });
    const map = new Map([popular, obscure].map((a) => [a.id, a]));

    let popCount = 0;
    for (let i = 0; i < 100; i++) {
      const pick = pickDailyAlbum({
        albums: [popular, obscure],
        recentPicks: [],
        allAlbumsById: map,
        settings: { ...DEFAULT_SETTINGS, popularityWeight: 'popular' },
        randomFn: () => (i + 0.5) / 100,
      });
      if (pick?.album.id === 'pop') popCount += 1;
    }

    expect(popCount).toBeGreaterThan(90);
  });

  it('prefers short albums (<40m / <=9 tracks) when lengthFilter is "short"', () => {
    const longAlbum = makeAlbum({
      id: 'long',
      artistId: 'a1',
      durationMs: 75 * 60_000,
      totalTracks: 18,
      popularityScore: 99,
    });
    const shortAlbum = makeAlbum({
      id: 'short',
      artistId: 'a2',
      durationMs: 34 * 60_000,
      totalTracks: 8,
      popularityScore: 60,
    });
    const map = new Map([longAlbum, shortAlbum].map((a) => [a.id, a]));

    const pick = pickDailyAlbum({
      albums: [longAlbum, shortAlbum],
      recentPicks: [],
      allAlbumsById: map,
      settings: { ...DEFAULT_SETTINGS, lengthFilter: 'short' },
      randomFn: () => 0.5,
    });

    expect(pick?.album.id).toBe('short');
    expect(pick?.reason).toContain('Quick spin');
  });

  it('strictly picks an artist’s #1 most popular unheard album when popularityWeight is "popular"', () => {
    const innerspeaker = makeAlbum({
      id: 'innerspeaker',
      artistId: 'tame_impala',
      name: 'Innerspeaker',
      releaseDate: '2010-05-21',
      popularityScore: 76,
    });
    const currents = makeAlbum({
      id: 'currents',
      artistId: 'tame_impala',
      name: 'Currents',
      releaseDate: '2015-07-17',
      popularityScore: 99,
    });
    const map = new Map([innerspeaker, currents].map((a) => [a.id, a]));

    for (let i = 0; i < 20; i++) {
      const pick = pickDailyAlbum({
        albums: [innerspeaker, currents],
        recentPicks: [],
        allAlbumsById: map,
        settings: { ...DEFAULT_SETTINGS, popularityWeight: 'popular' },
        randomFn: () => i / 20,
      });
      expect(pick?.album.id).toBe('currents');
    }
  });

  it('formats dynamic Albums/EPs/Singles explored labels based on artist releases', () => {
    const lp = makeAlbum({ id: 'lp', releaseType: 'album', totalTracks: 12 });
    const ep = makeAlbum({ id: 'ep', releaseType: 'ep', totalTracks: 5 });
    const single = makeAlbum({ id: 'sg', releaseType: 'single', totalTracks: 1 });
    const legacyEp = makeAlbum({ id: 'leg_ep', name: 'Midnight EP', totalTracks: 4 });

    expect(getAlbumReleaseType(legacyEp)).toBe('ep');
    expect(formatExploredLabel([lp])).toBe('Albums explored');
    expect(formatExploredLabel([lp, ep])).toBe('Albums/EPs explored');
    expect(formatExploredLabel([lp, ep, single])).toBe('Albums/EPs/Singles explored');
  });
});
