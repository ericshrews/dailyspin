import type { Album, Artist, TrackSummary } from '../types/models';

/**
 * Generates a crisp, deterministic, vinyl-inspired SVG cover artwork data URI
 * so Demo Mode works 100% offline with zero broken external images.
 */
function makeSleeveArt(
  title: string,
  artist: string,
  c1: string,
  c2: string,
  accent: string,
  motif: 'rings' | 'horizon' | 'prism' | 'wave' | 'grid' = 'rings',
): string {
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  let graphic = '';
  if (motif === 'rings') {
    graphic = `
      <circle cx="240" cy="215" r="135" fill="none" stroke="${accent}" stroke-opacity="0.35" stroke-width="2"/>
      <circle cx="240" cy="215" r="102" fill="none" stroke="${accent}" stroke-opacity="0.55" stroke-width="2.5"/>
      <circle cx="240" cy="215" r="68" fill="${accent}" fill-opacity="0.22"/>
      <circle cx="240" cy="215" r="26" fill="${accent}"/>
    `;
  } else if (motif === 'horizon') {
    graphic = `
      <rect x="0" y="245" width="480" height="235" fill="#000" fill-opacity="0.28"/>
      <circle cx="240" cy="245" r="96" fill="${accent}" fill-opacity="0.88"/>
      <line x1="48" y1="268" x2="432" y2="268" stroke="#fff" stroke-opacity="0.25" stroke-width="2"/>
      <line x1="96" y1="292" x2="384" y2="292" stroke="#fff" stroke-opacity="0.16" stroke-width="2"/>
    `;
  } else if (motif === 'prism') {
    graphic = `
      <polygon points="240,86 370,310 110,310" fill="none" stroke="${accent}" stroke-width="4" stroke-opacity="0.85"/>
      <polygon points="240,130 330,285 150,285" fill="${accent}" fill-opacity="0.2"/>
    `;
  } else if (motif === 'wave') {
    graphic = `
      <path d="M0 220 Q 120 130 240 220 T 480 220" fill="none" stroke="${accent}" stroke-width="6" stroke-opacity="0.8"/>
      <path d="M0 255 Q 120 165 240 255 T 480 255" fill="none" stroke="#fff" stroke-width="2.5" stroke-opacity="0.35"/>
      <path d="M0 290 Q 120 200 240 290 T 480 290" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.4"/>
    `;
  } else {
    graphic = `
      <rect x="96" y="88" width="128" height="128" rx="18" fill="${accent}" fill-opacity="0.75"/>
      <rect x="256" y="88" width="128" height="128" rx="64" fill="#fff" fill-opacity="0.16"/>
      <rect x="96" y="244" width="288" height="72" rx="14" fill="#000" fill-opacity="0.25"/>
    `;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">
    <defs>
      <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="100%" stop-color="${c2}"/>
      </linearGradient>
    </defs>
    <rect width="480" height="480" fill="url(#g)"/>
    ${graphic}
    <rect x="0" y="340" width="480" height="140" fill="#09090d" fill-opacity="0.62"/>
    <text x="32" y="398" fill="#ffffff" font-family="Georgia, serif" font-size="30" font-weight="600">${esc(title.slice(0, 24))}</text>
    <text x="32" y="434" fill="#e4e4e7" fill-opacity="0.82" font-family="system-ui, sans-serif" font-size="18" letter-spacing="1.5">${esc(artist.toUpperCase())}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function makeTracks(prefix: string, items: Array<[string, number]>): TrackSummary[] {
  return items.map(([name, seconds], idx) => ({
    id: `${prefix}_t${idx + 1}`,
    trackNumber: idx + 1,
    name,
    durationMs: seconds * 1000,
  }));
}

interface DemoSeed {
  artist: Omit<Artist, 'addedAt' | 'lastSyncedAt'>;
  albums: Array<
    Omit<Album, 'artistId' | 'artistName' | 'genres' | 'status' | 'source' | 'totalTracks' | 'durationMs'>
  >;
}

const DEMO_SEEDS: DemoSeed[] = [
  {
    artist: {
      id: 'demo_radiohead',
      name: 'Radiohead',
      genres: ['alternative rock', 'art rock'],
      imageUrl: makeSleeveArt('Radiohead', 'Alternative Rock', '#1e293b', '#0f172a', '#38bdf8', 'wave'),
      spotifyUrl: 'https://open.spotify.com/artist/4Z8W4fKeB5YxbusRsdQVPb',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_rh_in_rainbows',
        name: 'In Rainbows',
        releaseDate: '2007-10-10',
        imageUrl: makeSleeveArt('In Rainbows', 'Radiohead', '#7c2d12', '#1c1917', '#fb923c', 'prism'),
        accentColor: '234, 88, 12',
        spotifyUrl: 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK',
        popularityScore: 95,
        tracks: makeTracks('rh_ir', [
          ['15 Step', 237],
          ['Bodysnatchers', 242],
          ['Nude', 255],
          ['Weird Fishes / Arpeggi', 318],
          ['All I Need', 228],
          ['Faust Arp', 129],
          ['Reckoner', 290],
          ['House of Cards', 328],
          ['Jigsaw Falling Into Place', 249],
          ['Videotape', 279],
        ]),
      },
      {
        id: 'demo_rh_ok_computer',
        name: 'OK Computer',
        releaseDate: '1997-05-21',
        imageUrl: makeSleeveArt('OK Computer', 'Radiohead', '#0f172a', '#1e3a5f', '#7dd3fc', 'grid'),
        accentColor: '56, 189, 248',
        spotifyUrl: 'https://open.spotify.com/album/6dVIqQ8qmQ5GBnJ9shOYGE',
        popularityScore: 97,
        tracks: makeTracks('rh_ok', [
          ['Airbag', 284],
          ['Paranoid Android', 383],
          ['Subterranean Homesick Alien', 267],
          ['Exit Music (For a Film)', 264],
          ['Let Down', 299],
          ['Karma Police', 261],
          ['No Surprises', 229],
          ['Lucky', 259],
          ['The Tourist', 324],
        ]),
      },
      {
        id: 'demo_rh_kid_a',
        name: 'Kid A',
        releaseDate: '2000-10-02',
        imageUrl: makeSleeveArt('Kid A', 'Radiohead', '#18181b', '#450a0a', '#ef4444', 'horizon'),
        accentColor: '220, 38, 38',
        spotifyUrl: 'https://open.spotify.com/album/6GjwtEZcfenmOf6l18N7T7',
        popularityScore: 89,
        tracks: makeTracks('rh_ka', [
          ['Everything In Its Right Place', 251],
          ['Kid A', 284],
          ['The National Anthem', 351],
          ['How to Disappear Completely', 356],
          ['Optimistic', 315],
          ['Idioteque', 309],
          ['Morning Bell', 275],
          ['Motion Picture Soundtrack', 200],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_kendrick',
      name: 'Kendrick Lamar',
      genres: ['hip hop', 'west coast rap'],
      imageUrl: makeSleeveArt('Kendrick Lamar', 'Hip Hop', '#27272a', '#09090b', '#f59e0b', 'rings'),
      spotifyUrl: 'https://open.spotify.com/artist/2YZyLoL8N0Wb9xBt1NhZWg',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_kl_gkmc',
        name: 'good kid, m.A.A.d city',
        releaseDate: '2012-10-22',
        imageUrl: makeSleeveArt('good kid, m.A.A.d city', 'Kendrick Lamar', '#14532d', '#09090b', '#86efac', 'grid'),
        accentColor: '34, 197, 94',
        spotifyUrl: 'https://open.spotify.com/album/3DGQ1iZ9XKUQxAUWjfC34w',
        popularityScore: 98,
        tracks: makeTracks('kl_gk', [
          ['Sherane a.k.a Master Splinter’s Daughter', 273],
          ['Bitch, Don’t Kill My Vibe', 310],
          ['Backseat Freestyle', 212],
          ['The Art of Peer Pressure', 324],
          ['Money Trees', 386],
          ['Poetic Justice', 300],
          ['m.A.A.d city', 350],
          ['Swimming Pools (Drank)', 313],
          ['Sing About Me, I’m Dying of Thirst', 723],
        ]),
      },
      {
        id: 'demo_kl_tpab',
        name: 'To Pimp a Butterfly',
        releaseDate: '2015-03-15',
        imageUrl: makeSleeveArt('To Pimp a Butterfly', 'Kendrick Lamar', '#27272a', '#18181b', '#e4e4e7', 'prism'),
        accentColor: '161, 161, 170',
        spotifyUrl: 'https://open.spotify.com/album/7ycBtnsMtyVbbwTfJwRjSP',
        popularityScore: 94,
        tracks: makeTracks('kl_tp', [
          ['Wesley’s Theory', 287],
          ['King Kunta', 234],
          ['Institutionalized', 271],
          ['These Walls', 300],
          ['u', 268],
          ['Alright', 219],
          ['How Much a Dollar Cost', 261],
          ['The Blacker the Berry', 328],
          ['i', 336],
        ]),
      },
      {
        id: 'demo_kl_damn',
        name: 'DAMN.',
        releaseDate: '2017-04-14',
        imageUrl: makeSleeveArt('DAMN.', 'Kendrick Lamar', '#7f1d1d', '#18181b', '#f87171', 'horizon'),
        accentColor: '239, 68, 68',
        spotifyUrl: 'https://open.spotify.com/album/4eLPsYPBmXUWThSJ826z0',
        popularityScore: 96,
        tracks: makeTracks('kl_dm', [
          ['DNA.', 185],
          ['ELEMENT.', 208],
          ['FEEL.', 214],
          ['LOYALTY.', 227],
          ['PRIDE.', 275],
          ['HUMBLE.', 177],
          ['LOVE.', 213],
          ['XXX.', 254],
          ['DUCKWORTH.', 248],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_miles',
      name: 'Miles Davis',
      genres: ['jazz', 'modal jazz'],
      imageUrl: makeSleeveArt('Miles Davis', 'Jazz', '#1e1b4b', '#09090b', '#818cf8', 'rings'),
      spotifyUrl: 'https://open.spotify.com/artist/0kbYTNQb4Pb1rPbbaF0pT4',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_md_kind_of_blue',
        name: 'Kind of Blue',
        releaseDate: '1959-08-17',
        imageUrl: makeSleeveArt('Kind of Blue', 'Miles Davis', '#1e3a8a', '#09090b', '#60a5fa', 'wave'),
        accentColor: '59, 130, 246',
        spotifyUrl: 'https://open.spotify.com/album/1weenld61qoidwYuZ1GESA',
        popularityScore: 93,
        tracks: makeTracks('md_kb', [
          ['So What', 562],
          ['Freddie Freeloader', 586],
          ['Blue in Green', 337],
          ['All Blues', 693],
          ['Flamenco Sketches', 566],
        ]),
      },
      {
        id: 'demo_md_in_a_silent_way',
        name: 'In a Silent Way',
        releaseDate: '1969-07-30',
        imageUrl: makeSleeveArt('In a Silent Way', 'Miles Davis', '#422006', '#0c0a09', '#fbbf24', 'horizon'),
        accentColor: '245, 158, 11',
        spotifyUrl: 'https://open.spotify.com/album/0Hs3dftIehaVBzjCbUM8G6',
        popularityScore: 78,
        tracks: makeTracks('md_sw', [
          ['Shhh / Peaceful', 1096],
          ['In a Silent Way / It’s About That Time', 1192],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_daft_punk',
      name: 'Daft Punk',
      genres: ['electronic', 'french house'],
      imageUrl: makeSleeveArt('Daft Punk', 'Electronic', '#312e81', '#09090b', '#f472b6', 'prism'),
      spotifyUrl: 'https://open.spotify.com/artist/4tZwfgrHOc3mvqYlEYSvVi',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_dp_discovery',
        name: 'Discovery',
        releaseDate: '2001-03-12',
        imageUrl: makeSleeveArt('Discovery', 'Daft Punk', '#4c1d95', '#0f172a', '#c084fc', 'rings'),
        accentColor: '168, 85, 247',
        spotifyUrl: 'https://open.spotify.com/album/2noRn2Aes5aoNVsU6iWThc',
        popularityScore: 96,
        tracks: makeTracks('dp_di', [
          ['One More Time', 320],
          ['Aerodynamic', 212],
          ['Digital Love', 301],
          ['Harder, Better, Faster, Stronger', 224],
          ['Crescendolls', 211],
          ['Superheroes', 237],
          ['Something About Us', 232],
          ['Voyager', 227],
          ['Veridis Quo', 345],
          ['Face to Face', 240],
        ]),
      },
      {
        id: 'demo_dp_ram',
        name: 'Random Access Memories',
        releaseDate: '2013-05-17',
        imageUrl: makeSleeveArt('Random Access Memories', 'Daft Punk', '#292524', '#09090b', '#facc15', 'prism'),
        accentColor: '234, 179, 8',
        spotifyUrl: 'https://open.spotify.com/album/4m2880jivSbbyEGAKfITCa',
        popularityScore: 95,
        tracks: makeTracks('dp_rm', [
          ['Give Life Back to Music', 274],
          ['Giorgio by Moroder', 544],
          ['Instant Crush', 337],
          ['Lose Yourself to Dance', 353],
          ['Touch', 498],
          ['Get Lucky', 369],
          ['Doin’ It Right', 251],
          ['Contact', 381],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_frank_ocean',
      name: 'Frank Ocean',
      genres: ['r&b', 'neo soul'],
      imageUrl: makeSleeveArt('Frank Ocean', 'R&B', '#064e3b', '#09090b', '#34d399', 'horizon'),
      spotifyUrl: 'https://open.spotify.com/artist/2h93pZq0e7k5yf4dywlkpM',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_fo_blonde',
        name: 'Blonde',
        releaseDate: '2016-08-20',
        imageUrl: makeSleeveArt('Blonde', 'Frank Ocean', '#065f46', '#18181b', '#6ee7b7', 'grid'),
        accentColor: '16, 185, 129',
        spotifyUrl: 'https://open.spotify.com/album/3mH6qwIy9crq0I9YQbOuDf',
        popularityScore: 98,
        tracks: makeTracks('fo_bl', [
          ['Nikes', 314],
          ['Ivy', 249],
          ['Pink + White', 184],
          ['Solo', 257],
          ['Self Control', 249],
          ['Nights', 307],
          ['White Ferrari', 248],
          ['Seigfried', 334],
          ['Godspeed', 177],
        ]),
      },
      {
        id: 'demo_fo_channel_orange',
        name: 'channel ORANGE',
        releaseDate: '2012-07-10',
        imageUrl: makeSleeveArt('channel ORANGE', 'Frank Ocean', '#c2410c', '#431407', '#fdba74', 'horizon'),
        accentColor: '249, 115, 22',
        spotifyUrl: 'https://open.spotify.com/album/392p3shh2jkxUxY2VHvlH8',
        popularityScore: 93,
        tracks: makeTracks('fo_co', [
          ['Thinkin Bout You', 200],
          ['Sierra Leone', 148],
          ['Sweet Life', 262],
          ['Super Rich Kids', 304],
          ['Pilot Jones', 184],
          ['Crack Rock', 224],
          ['Pyramids', 592],
          ['Lost', 234],
          ['Bad Religion', 175],
          ['Forrest Gump', 194],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_tame_impala',
      name: 'Tame Impala',
      genres: ['psychedelic pop', 'indie rock'],
      imageUrl: makeSleeveArt('Tame Impala', 'Psychedelic Pop', '#581c87', '#09090b', '#e879f9', 'wave'),
      spotifyUrl: 'https://open.spotify.com/artist/5INjqkS1o8h1imAzPqGZBb',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_ti_currents',
        name: 'Currents',
        releaseDate: '2015-07-17',
        imageUrl: makeSleeveArt('Currents', 'Tame Impala', '#701a75', '#1e1b4b', '#f0abfc', 'wave'),
        accentColor: '217, 70, 239',
        spotifyUrl: 'https://open.spotify.com/album/79dL7FLiJFOO0EoehUHQBv',
        popularityScore: 97,
        tracks: makeTracks('ti_cu', [
          ['Let It Happen', 467],
          ['Nangs', 107],
          ['The Moment', 255],
          ['Yes I’m Changing', 270],
          ['Eventually', 318],
          ['The Less I Know The Better', 216],
          ['Disciples', 108],
          ['New Person, Same Old Mistakes', 363],
        ]),
      },
      {
        id: 'demo_ti_lonerism',
        name: 'Lonerism',
        releaseDate: '2012-10-05',
        imageUrl: makeSleeveArt('Lonerism', 'Tame Impala', '#0e7490', '#1e293b', '#67e8f9', 'rings'),
        accentColor: '6, 182, 212',
        spotifyUrl: 'https://open.spotify.com/album/3C2MFZ2iHotUQOSBzdSvM7',
        popularityScore: 88,
        tracks: makeTracks('ti_lo', [
          ['Be Above It', 201],
          ['Endors Toi', 186],
          ['Apocalypse Dreams', 356],
          ['Mind Mischief', 271],
          ['Why Won’t They Talk to Me?', 286],
          ['Feels Like We Only Go Backwards', 192],
          ['Elephant', 211],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_fleetwood_mac',
      name: 'Fleetwood Mac',
      genres: ['classic rock', 'soft rock'],
      imageUrl: makeSleeveArt('Fleetwood Mac', 'Classic Rock', '#44403c', '#1c1917', '#fde68a', 'rings'),
      spotifyUrl: 'https://open.spotify.com/artist/08GQAI4eElDnROBrJRGE0X',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_fm_rumours',
        name: 'Rumours',
        releaseDate: '1977-02-04',
        imageUrl: makeSleeveArt('Rumours', 'Fleetwood Mac', '#57534e', '#1c1917', '#fcd34d', 'rings'),
        accentColor: '245, 158, 11',
        spotifyUrl: 'https://open.spotify.com/album/1bt6q2SruMsBtcerNVtpZB',
        popularityScore: 99,
        tracks: makeTracks('fm_ru', [
          ['Second Hand News', 176],
          ['Dreams', 257],
          ['Never Going Back Again', 134],
          ['Don’t Stop', 193],
          ['Go Your Own Way', 218],
          ['Songbird', 200],
          ['The Chain', 270],
          ['You Make Loving Fun', 211],
          ['Gold Dust Woman', 295],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_portishead',
      name: 'Portishead',
      genres: ['trip hop', 'downtempo'],
      imageUrl: makeSleeveArt('Portishead', 'Trip Hop', '#1e3a8a', '#09090b', '#93c5fd', 'prism'),
      spotifyUrl: 'https://open.spotify.com/artist/6liAMWkcl5lo7XXPBqGoCM',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_ph_dummy',
        name: 'Dummy',
        releaseDate: '1994-08-22',
        imageUrl: makeSleeveArt('Dummy', 'Portishead', '#172554', '#09090b', '#60a5fa', 'prism'),
        accentColor: '59, 130, 246',
        spotifyUrl: 'https://open.spotify.com/album/3539EbNgIdEDGBKkUf4wno',
        popularityScore: 90,
        tracks: makeTracks('ph_du', [
          ['Mysterons', 302],
          ['Sour Times', 251],
          ['Strangers', 235],
          ['It Could Be Sweet', 256],
          ['Wandering Star', 291],
          ['Numb', 234],
          ['Roads', 302],
          ['Glory Box', 306],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_stevie_wonder',
      name: 'Stevie Wonder',
      genres: ['soul', 'funk'],
      imageUrl: makeSleeveArt('Stevie Wonder', 'Soul', '#9a3412', '#1c1917', '#fbbf24', 'horizon'),
      spotifyUrl: 'https://open.spotify.com/artist/7guDJrEfX3qb6FEbdPA5qi',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_sw_songs',
        name: 'Songs in the Key of Life',
        releaseDate: '1976-09-28',
        imageUrl: makeSleeveArt('Songs in the Key of Life', 'Stevie Wonder', '#b45309', '#451a03', '#fde047', 'horizon'),
        accentColor: '234, 179, 8',
        spotifyUrl: 'https://open.spotify.com/album/6YUCc2RiXcEKS9ibuZxjt0',
        popularityScore: 94,
        tracks: makeTracks('sw_sk', [
          ['Love’s in Need of Love Today', 425],
          ['Sir Duke', 232],
          ['I Wish', 252],
          ['Knocks Me Off My Feet', 216],
          ['Pastime Paradise', 207],
          ['Isn’t She Lovely', 394],
          ['As', 428],
          ['Another Star', 508],
        ]),
      },
    ],
  },
  {
    artist: {
      id: 'demo_bjork',
      name: 'Björk',
      genres: ['art pop', 'electronic'],
      imageUrl: makeSleeveArt('Björk', 'Art Pop', '#115e59', '#09090b', '#2dd4bf', 'wave'),
      spotifyUrl: 'https://open.spotify.com/artist/7w29UYBi0qsHi5RTcv3lmA',
      source: 'demo',
    },
    albums: [
      {
        id: 'demo_bj_homogenic',
        name: 'Homogenic',
        releaseDate: '1997-09-22',
        imageUrl: makeSleeveArt('Homogenic', 'Björk', '#0f766e', '#18181b', '#5eead4', 'wave'),
        accentColor: '20, 184, 166',
        spotifyUrl: 'https://open.spotify.com/album/0HMsmYvoT1h2x1C4di5faf',
        popularityScore: 87,
        tracks: makeTracks('bj_ho', [
          ['Hunter', 255],
          ['Jóga', 305],
          ['Unravel', 201],
          ['Bachelorette', 312],
          ['All Neon Like', 353],
          ['5 Years', 269],
          ['Pluto', 200],
          ['All Is Full of Love', 272],
        ]),
      },
    ],
  },
];

export function getDemoCatalog(): { artists: Artist[]; albums: Album[] } {
  const now = new Date().toISOString();
  const artists: Artist[] = [];
  const albums: Album[] = [];

  for (const seed of DEMO_SEEDS) {
    artists.push({
      ...seed.artist,
      addedAt: now,
      lastSyncedAt: now,
    });
    for (const alb of seed.albums) {
      const durationMs = alb.tracks.reduce((sum, t) => sum + t.durationMs, 0);
      albums.push({
        ...alb,
        artistId: seed.artist.id,
        artistName: seed.artist.name,
        genres: seed.artist.genres,
        totalTracks: alb.tracks.length,
        durationMs,
        status: 'unheard',
        source: 'demo',
      });
    }
  }

  return { artists, albums };
}

/**
 * Returns the initial starter subset (6 diverse artists) so the user can also
 * test adding more artists from the Demo catalog on the Artists tab.
 */
export function getStarterDemoData(): { artists: Artist[]; albums: Album[] } {
  const full = getDemoCatalog();
  const starterIds = new Set([
    'demo_radiohead',
    'demo_kendrick',
    'demo_miles',
    'demo_daft_punk',
    'demo_frank_ocean',
    'demo_tame_impala',
  ]);
  return {
    artists: full.artists.filter((a) => starterIds.has(a.id)),
    albums: full.albums.filter((a) => starterIds.has(a.artistId)),
  };
}
