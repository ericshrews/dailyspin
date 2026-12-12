interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface AssetsFetcher {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  DB?: D1Database;
  ASSETS: AssetsFetcher;
}

interface SpotifyMe {
  id: string;
  display_name?: string;
}

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
};

const CACHED_JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Cache-Control': 'public, max-age=86400',
};

const WORKER_USER_AGENT = 'DailySpin/1.0 (https://github.com/ericshrews/dailyspin)';

function jsonResponse(body: unknown, status = 200, cached = false): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: cached ? CACHED_JSON_HEADERS : JSON_HEADERS,
  });
}

function normalizeTitle(str: string): string {
  return str
    .replace(/[’‘`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(
      /\s*(\(|\[|-)\s*(\d+(st|nd|rd|th)?\s+)?(deluxe|super deluxe|expanded|remaster(ed)?|anniversary|special|collector'?s?|bonus track|edition|version|feat\.?|ft\.?)[^)\]]*(\)|\])?/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

async function verifySpotifyUser(request: Request): Promise<SpotifyMe | null> {
  const auth = request.headers.get('Authorization');
  if (!auth || !auth.startsWith('Bearer ')) {
    return null;
  }

  const res = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: auth },
  });
  if (!res.ok) {
    return null;
  }
  const data = (await res.json()) as Partial<SpotifyMe>;
  if (!data.id) return null;
  return { id: data.id, display_name: data.display_name };
}

async function handleSync(request: Request, env: Env): Promise<Response> {
  if (!env.DB) {
    return jsonResponse({ error: 'Cloudflare D1 database binding (DB) not configured.' }, 503);
  }

  const user = await verifySpotifyUser(request);
  if (!user) {
    return jsonResponse({ error: 'Unauthorized: invalid or expired Spotify token.' }, 401);
  }

  if (request.method === 'GET') {
    const row = await env.DB.prepare(
      'SELECT payload, updated_at FROM user_state WHERE user_id = ?',
    )
      .bind(user.id)
      .first<{ payload: string; updated_at: string }>();

    if (!row) {
      return jsonResponse({ exists: false, userId: user.id });
    }

    return jsonResponse({
      exists: true,
      userId: user.id,
      updatedAt: row.updated_at,
      payload: JSON.parse(row.payload),
    });
  }

  if (request.method === 'PUT') {
    let bodyText: string;
    try {
      bodyText = await request.text();
      const parsed = JSON.parse(bodyText) as { version?: number; artists?: unknown[] };
      if (parsed.version !== 1 || !Array.isArray(parsed.artists)) {
        return jsonResponse({ error: 'Invalid backup payload.' }, 400);
      }
      if (bodyText.length > 2_000_000) {
        return jsonResponse({ error: 'Payload too large (max 2MB).' }, 413);
      }
    } catch {
      return jsonResponse({ error: 'Malformed JSON body.' }, 400);
    }

    const updatedAt = new Date().toISOString();

    await env.DB.prepare(
      `INSERT INTO user_state (user_id, display_name, payload, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         display_name = excluded.display_name,
         payload = excluded.payload,
         updated_at = excluded.updated_at`,
    )
      .bind(user.id, user.display_name ?? null, bodyText, updatedAt)
      .run();

    return jsonResponse({ ok: true, userId: user.id, updatedAt });
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
}

/**
 * Real album fan counts from Deezer public API (cached 24h on Cloudflare edge).
 */
async function handlePopularity(url: URL): Promise<Response> {
  const artistName = url.searchParams.get('artist')?.trim();
  if (!artistName) {
    return jsonResponse({ fansByTitle: {} }, 200, true);
  }

  try {
    const searchRes = await fetch(
      `https://api.deezer.com/search/artist?q=${encodeURIComponent(artistName)}&limit=5`,
    );
    if (!searchRes.ok) {
      return jsonResponse({ fansByTitle: {} });
    }
    const searchJson = (await searchRes.json()) as {
      data?: Array<{ id: number; name: string }>;
    };
    const candidates = searchJson.data ?? [];
    const exact =
      candidates.find((c) => c.name.toLowerCase() === artistName.toLowerCase()) ?? candidates[0];
    if (!exact) {
      return jsonResponse({ fansByTitle: {} }, 200, true);
    }

    const albumsRes = await fetch(`https://api.deezer.com/artist/${exact.id}/albums?limit=40`);
    if (!albumsRes.ok) {
      return jsonResponse({ fansByTitle: {} });
    }
    const albumsJson = (await albumsRes.json()) as {
      data?: Array<{ title: string; fans?: number }>;
    };

    const fansByTitle: Record<string, number> = {};
    for (const alb of albumsJson.data ?? []) {
      const key = normalizeTitle(alb.title);
      const fans = alb.fans ?? 0;
      if (key && (!fansByTitle[key] || fans > fansByTitle[key])) {
        fansByTitle[key] = fans;
      }
    }

    return jsonResponse({ fansByTitle }, 200, true);
  } catch {
    return jsonResponse({ fansByTitle: {} });
  }
}

/**
 * 30-second MP3 track previews for an album via Deezer public API.
 * NOTE: Deezer signed preview URLs (`hdnea=exp=...`) expire after ~15 minutes,
 * so this endpoint MUST return `Cache-Control: no-store` (cached=false).
 */
async function handlePreviews(url: URL): Promise<Response> {
  const rawId = url.searchParams.get('id')?.trim().replace(/^dz_/, '');
  const albumName = url.searchParams.get('album')?.trim();
  const artistName = url.searchParams.get('artist')?.trim();
  if (!rawId && (!albumName || !artistName)) {
    return jsonResponse({ previewsByTitle: {}, previewsById: {} }, 200, false);
  }

  try {
    let deezerAlbumId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null;

    if (!deezerAlbumId && albumName && artistName) {
      const cleanAlbum = normalizeTitle(albumName);
      const wantDeluxe = /\b(deluxe|expanded|complete|anniversary)\b/i.test(albumName);
      const query = `artist:"${artistName}" album:"${wantDeluxe ? albumName : cleanAlbum}"`;
      let searchJson = await deezerFetchJson<{
        data?: Array<{ id: number; title: string; artist?: { name?: string } }>;
      }>(`https://api.deezer.com/search/album?q=${encodeURIComponent(query)}&limit=8`);

      let matches = searchJson?.data ?? [];

      // Fallback broader search if strict fielded query returned nothing
      if (matches.length === 0) {
        searchJson = await deezerFetchJson<{
          data?: Array<{ id: number; title: string; artist?: { name?: string } }>;
        }>(
          `https://api.deezer.com/search/album?q=${encodeURIComponent(`${cleanAlbum} ${artistName}`)}&limit=8`,
        );
        matches = searchJson?.data ?? [];
      }

      const artistMatches = matches.filter(
        (m) => (m.artist?.name ?? '').toLowerCase() === artistName.toLowerCase(),
      );
      const pool = artistMatches.length > 0 ? artistMatches : matches;
      const best =
        (wantDeluxe
          ? pool.find(
              (m) =>
                normalizeTitle(m.title) === cleanAlbum &&
                /\b(deluxe|expanded|complete|anniversary)\b/i.test(m.title),
            )
          : undefined) ??
        pool.find((m) => normalizeTitle(m.title) === cleanAlbum) ??
        pool[0];
      deezerAlbumId = best?.id ?? null;
    }

    if (!deezerAlbumId) {
      return jsonResponse({ previewsByTitle: {}, previewsById: {} }, 200, false);
    }

    const tracksJson = await deezerFetchJson<{
      data?: Array<{ id: number; title: string; preview?: string }>;
    }>(`https://api.deezer.com/album/${deezerAlbumId}/tracks?limit=100`);
    if (!tracksJson) {
      return jsonResponse({ previewsByTitle: {}, previewsById: {} }, 200, false);
    }

    const previewsByTitle: Record<string, string> = {};
    const previewsById: Record<string, string> = {};
    for (const t of tracksJson.data ?? []) {
      if (!t.preview) continue;
      if (t.id) {
        previewsById[`dz_${t.id}`] = t.preview;
      }
      const key = normalizeTitle(t.title);
      if (key && !previewsByTitle[key]) {
        previewsByTitle[key] = t.preview;
      }
    }

    return jsonResponse({ previewsByTitle, previewsById }, 200, false);
  } catch {
    return jsonResponse({ previewsByTitle: {}, previewsById: {} }, 200, false);
  }
}

/**
 * Editorial "Liner Notes" album backstory via Wikipedia REST API.
 */
async function handleLinerNotes(url: URL): Promise<Response> {
  const albumName = url.searchParams.get('album')?.trim();
  const artistName = url.searchParams.get('artist')?.trim();
  if (!albumName || !artistName) {
    return jsonResponse({ extract: null }, 200, true);
  }

  try {
    const cleanAlbum = normalizeTitle(albumName);
    const searchQuery = `"${cleanAlbum}" "${artistName}" album`;
    const searchRes = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(searchQuery)}&format=json&srlimit=4`,
      { headers: { 'User-Agent': WORKER_USER_AGENT } },
    );
    if (!searchRes.ok) {
      return jsonResponse({ extract: null });
    }
    const searchJson = (await searchRes.json()) as {
      query?: { search?: Array<{ title: string; snippet?: string }> };
    };
    const results = searchJson.query?.search ?? [];
    if (results.length === 0) {
      return jsonResponse({ extract: null }, 200, true);
    }

    const preferred =
      results.find((r) => {
        const t = r.title.toLowerCase();
        return t.includes(cleanAlbum) && (t.includes('album') || t.includes('ep'));
      }) ??
      results.find((r) => r.title.toLowerCase().includes(cleanAlbum)) ??
      results[0];

    const summaryRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(preferred.title)}`,
      { headers: { 'User-Agent': WORKER_USER_AGENT } },
    );
    if (!summaryRes.ok) {
      return jsonResponse({ extract: null });
    }
    const summary = (await summaryRes.json()) as {
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
      type?: string;
    };

    if (!summary.extract || summary.type === 'disambiguation') {
      return jsonResponse({ extract: null }, 200, true);
    }

    const extractLower = summary.extract.toLowerCase();
    const artistToken = artistName.toLowerCase().split(/\s+/).filter((w) => w.length > 2)[0] ?? artistName.toLowerCase();
    const looksRelevant =
      extractLower.includes(artistToken) ||
      /\b(album|studio album|extended play|ep|record|soundtrack|mixtape)\b/.test(extractLower);
    if (!looksRelevant) {
      return jsonResponse({ extract: null }, 200, true);
    }

    // Trim to a crisp 2-3 sentence liner-notes blurb
    const sentences = summary.extract.split(/(?<=[.!?])\s+/).slice(0, 3).join(' ');
    const resolvedTitle = summary.title ?? preferred.title;
    const themes = await fetchAlbumThemes(resolvedTitle, sentences);

    return jsonResponse(
      {
        title: resolvedTitle,
        extract: sentences,
        themes,
        pageUrl: summary.content_urls?.desktop?.page ?? null,
      },
      200,
      true,
    );
  } catch {
    return jsonResponse({ extract: null });
  }
}

function trimToSentences(text: string, maxSentences = 3, maxChars = 440): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  const parts = cleaned.split(/(?<=[.!?])\s+/);
  const picked: string[] = [];
  let length = 0;
  for (const s of parts) {
    if (picked.length >= maxSentences) break;
    if (picked.length > 0 && length + s.length > maxChars) break;
    picked.push(s);
    length += s.length + 1;
  }
  return picked.join(' ');
}

async function fetchAlbumThemes(pageTitle: string, introExtract: string): Promise<string | null> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(pageTitle)}&prop=extracts&explaintext=1&format=json`,
      { headers: { 'User-Agent': WORKER_USER_AGENT } },
    );
    if (!res.ok) return null;

    const json = (await res.json()) as {
      query?: { pages?: Record<string, { extract?: string }> };
    };
    const pages = json.query?.pages;
    if (!pages) return null;
    const fullText = Object.values(pages)[0]?.extract;
    if (!fullText) return null;

    // Parse == Section == and === Subsection === blocks
    const headerRegex = /^={2,3}\s*([^=\n]+?)\s*={2,3}$/gm;
    const matches: Array<{ title: string; start: number; bodyStart: number }> = [];
    let m: RegExpExecArray | null;
    while ((m = headerRegex.exec(fullText)) !== null) {
      matches.push({
        title: m[1].trim(),
        start: m.index,
        bodyStart: m.index + m[0].length,
      });
    }

    const sections = matches.map((cur, idx) => {
      const end = idx + 1 < matches.length ? matches[idx + 1].start : fullText.length;
      const body = fullText.slice(cur.bodyStart, end).trim();
      return { title: cur.title, body };
    });

    const getParagraphs = (body: string): string[] =>
      body
        .split(/\n+/)
        .map((p) => p.trim())
        .filter((p) => p.length >= 60 && !p.startsWith('='));

    const THEMATIC_RE =
      /\b(theme|themes|lyrical|lyrics|concept|explores|deals with|centers on|centres on|meaning|story|autobiographical|reflects|inspired by|personal|emotion|emotions|love|loss|grief|breakup|heartbreak|identity|nostalgia|isolation|mental health|growing up|society|politics|struggle)\b/i;

    const pickByPattern = (
      headingPattern: RegExp,
      requireThematicWords = false,
    ): string | null => {
      for (const sec of sections) {
        if (!headingPattern.test(sec.title)) continue;
        const paragraphs = getParagraphs(sec.body);
        const match = requireThematicWords
          ? paragraphs.find((p) => THEMATIC_RE.test(p))
          : paragraphs[0];
        if (!match) continue;
        const trimmed = trimToSentences(match, 3, 440);
        if (trimmed && trimmed.toLowerCase() !== introExtract.toLowerCase()) {
          return trimmed;
        }
      }
      return null;
    };

    const directHit =
      pickByPattern(/\b(themes?|lyrics?|lyrical|concept|narrative|storyline|meaning|subject matter)\b/i) ??
      pickByPattern(/\b(composition|musical style|music and lyrics|style and themes|music|songs)\b/i, true) ??
      pickByPattern(/\b(background|writing|development|recording|production|overview)\b/i, true);

    if (directHit) return directHit;

    // Last resort: scan any non-chart/non-tracklist section for an explicit themes/lyrics sentence
    for (const sec of sections) {
      if (/\b(track listing|personnel|charts|certifications|release history|references|external links)\b/i.test(sec.title)) {
        continue;
      }
      const match = getParagraphs(sec.body).find((p) =>
        /\b(lyrical themes|themes of|concept album|lyrics explore|lyrics deal|lyrics focus|explores themes)\b/i.test(
          p,
        ),
      );
      if (match) {
        const trimmed = trimToSentences(match, 3, 440);
        if (trimmed && trimmed.toLowerCase() !== introExtract.toLowerCase()) {
          return trimmed;
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

const IGNORED_MB_TAGS = new Set([
  'seen live',
  'favorites',
  'favourite',
  'favorite',
  'american',
  'british',
  'english',
  'canadian',
  'australian',
  'usa',
  'uk',
  'male vocalists',
  'female vocalists',
  'spotify',
]);

/**
 * Richer sub-genres for niche/indie artists via MusicBrainz community tags.
 */
async function handleGenres(url: URL): Promise<Response> {
  const artistName = url.searchParams.get('artist')?.trim();
  if (!artistName) {
    return jsonResponse({ genres: [] }, 200, true);
  }

  try {
    const mbRes = await fetch(
      `https://musicbrainz.org/ws/2/artist?query=${encodeURIComponent(`artist:"${artistName}"`)}&fmt=json&limit=3`,
      { headers: { 'User-Agent': WORKER_USER_AGENT, Accept: 'application/json' } },
    );
    if (!mbRes.ok) {
      return jsonResponse({ genres: [] });
    }
    const mbJson = (await mbRes.json()) as {
      artists?: Array<{
        name: string;
        tags?: Array<{ name: string; count?: number }>;
      }>;
    };
    const artists = mbJson.artists ?? [];
    const exact =
      artists.find((a) => a.name.toLowerCase() === artistName.toLowerCase()) ?? artists[0];
    if (!exact?.tags?.length) {
      return jsonResponse({ genres: [] }, 200, true);
    }

    const genres = [...exact.tags]
      .filter((t) => {
        const lower = t.name.trim().toLowerCase();
        return lower.length >= 2 && lower.length <= 28 && !IGNORED_MB_TAGS.has(lower);
      })
      .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
      .slice(0, 3)
      .map((t) => t.name.trim().toLowerCase());

    return jsonResponse({ genres }, 200, true);
  } catch {
    return jsonResponse({ genres: [] });
  }
}

const DEEZER_GENRE_MAP: Record<number, string> = {
  2: 'african',
  16: 'asian',
  65: 'mexican',
  67: 'salsa',
  71: 'cumbia',
  75: 'brazilian',
  81: 'indian',
  84: 'country',
  85: 'alternative',
  95: 'kids',
  98: 'classical',
  106: 'electronic',
  113: 'dance',
  116: 'hip-hop',
  122: 'reggaeton',
  129: 'jazz',
  132: 'pop',
  144: 'reggae',
  152: 'rock',
  153: 'blues',
  165: 'r&b',
  169: 'soul & funk',
  173: 'soundtrack',
  186: 'christian',
  197: 'latin',
  464: 'metal',
  466: 'folk',
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function deezerFetchJson<T>(url: string, attempt = 0): Promise<T | null> {
  const res = await fetch(url, { headers: { 'User-Agent': WORKER_USER_AGENT } });
  if (res.status === 429 && attempt < 2) {
    await sleep(750 * (attempt + 1));
    return deezerFetchJson<T>(url, attempt + 1);
  }
  if (!res.ok) return null;

  const json = (await res.json()) as T & { error?: { code?: number; message?: string } };
  // Deezer returns HTTP 200 with { error: { code: 4 } } when 50 req / 5s quota is hit
  if (json && typeof json === 'object' && json.error?.code === 4 && attempt < 2) {
    await sleep(900 * (attempt + 1));
    return deezerFetchJson<T>(url, attempt + 1);
  }
  if (json && typeof json === 'object' && json.error) {
    return null;
  }
  return json;
}

/**
 * Search artists via Deezer public API (0 Spotify quota, cached 24h on edge).
 */
async function handleCatalogSearch(url: URL): Promise<Response> {
  const q = url.searchParams.get('q')?.trim();
  if (!q) {
    return jsonResponse({ artists: [] }, 200, true);
  }

  try {
    const data = await deezerFetchJson<{
      data?: Array<{
        id: number;
        name: string;
        picture_big?: string;
        picture_medium?: string;
        nb_fan?: number;
      }>;
    }>(`https://api.deezer.com/search/artist?q=${encodeURIComponent(q)}&limit=10`);

    if (!data?.data) {
      return jsonResponse({ artists: [] });
    }

    const artists = data.data.map((a) => ({
      id: `dz_${a.id}`,
      deezerId: a.id,
      name: a.name,
      imageUrl: a.picture_big || a.picture_medium || undefined,
      nbFan: a.nb_fan ?? 0,
    }));

    return jsonResponse({ artists }, 200, true);
  } catch {
    return jsonResponse({ artists: [] });
  }
}

/**
 * Fetch an artist's full discography + real fan counts + genres via Deezer public API.
 * Accepts either ?id=<deezerId> or ?name=<artistName> (works for both dz_* and sp_* artists).
 */
async function handleCatalogArtist(url: URL): Promise<Response> {
  const rawId = url.searchParams.get('id')?.trim().replace(/^dz_/, '');
  const artistName = url.searchParams.get('name')?.trim();
  if (!rawId && !artistName) {
    return jsonResponse({ error: 'Missing id or name' }, 400);
  }

  try {
    let deezerId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null;

    if (!deezerId && artistName) {
      const search = await deezerFetchJson<{
        data?: Array<{ id: number; name: string; nb_fan?: number }>;
      }>(`https://api.deezer.com/search/artist?q=${encodeURIComponent(artistName)}&limit=5`);

      const candidates = search?.data ?? [];
      const exact =
        candidates.find((c) => c.name.toLowerCase() === artistName.toLowerCase()) ?? candidates[0];
      deezerId = exact?.id ?? null;
    }

    if (!deezerId) {
      return jsonResponse({ deezerArtistId: null, genres: [], albums: [] }, 200, true);
    }

    const albumsJson = await deezerFetchJson<{
      data?: Array<{
        id: number;
        title: string;
        release_date?: string;
        record_type?: string;
        fans?: number;
        genre_id?: number;
        cover_xl?: string;
        cover_big?: string;
        cover_medium?: string;
      }>;
    }>(`https://api.deezer.com/artist/${deezerId}/albums?limit=60`);

    if (!albumsJson) {
      return jsonResponse({ error: 'Catalog temporarily unavailable' }, 502);
    }

    const rawAlbums = albumsJson.data ?? [];
    const genreCounts = new Map<string, number>();

    const albums = rawAlbums.map((a) => {
      const mappedGenre = typeof a.genre_id === 'number' ? DEEZER_GENRE_MAP[a.genre_id] : undefined;
      if (mappedGenre) {
        genreCounts.set(mappedGenre, (genreCounts.get(mappedGenre) ?? 0) + 1);
      }
      return {
        id: a.id,
        title: a.title,
        releaseDate: a.release_date || '2000-01-01',
        recordType: (a.record_type || 'album').toLowerCase(),
        fans: a.fans ?? 0,
        genre: mappedGenre ?? null,
        imageUrl: a.cover_xl || a.cover_big || a.cover_medium || undefined,
      };
    });

    const genres = Array.from(genreCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([g]) => g);

    return jsonResponse({ deezerArtistId: deezerId, genres, albums }, 200, true);
  } catch {
    return jsonResponse({ error: 'Catalog lookup failed' }, 502);
  }
}

/**
 * Fetch an album's tracklist, exact duration, track count, genres, and 30s previews via Deezer.
 * Accepts ?id=<deezerAlbumId> or ?album=<name>&artist=<name>.
 */
async function handleCatalogAlbum(url: URL): Promise<Response> {
  const rawId = url.searchParams.get('id')?.trim().replace(/^dz_/, '');
  const albumName = url.searchParams.get('album')?.trim();
  const artistName = url.searchParams.get('artist')?.trim();

  try {
    let deezerAlbumId = rawId && /^\d+$/.test(rawId) ? Number(rawId) : null;

    if (!deezerAlbumId && albumName && artistName) {
      const cleanAlbum = normalizeTitle(albumName);
      const query = `artist:"${artistName}" album:"${cleanAlbum}"`;
      let search = await deezerFetchJson<{
        data?: Array<{ id: number; title: string; artist?: { name?: string } }>;
      }>(`https://api.deezer.com/search/album?q=${encodeURIComponent(query)}&limit=5`);

      let matches = search?.data ?? [];
      if (matches.length === 0) {
        search = await deezerFetchJson<{
          data?: Array<{ id: number; title: string; artist?: { name?: string } }>;
        }>(`https://api.deezer.com/search/album?q=${encodeURIComponent(`${cleanAlbum} ${artistName}`)}&limit=5`);
        matches = search?.data ?? [];
      }

      const best =
        matches.find(
          (m) =>
            normalizeTitle(m.title) === cleanAlbum &&
            (m.artist?.name ?? '').toLowerCase() === artistName.toLowerCase(),
        ) ?? matches[0];
      deezerAlbumId = best?.id ?? null;
    }

    if (!deezerAlbumId) {
      return jsonResponse({ tracks: [], durationMs: 0, totalTracks: 0, genres: [] }, 200, true);
    }

    const albumJson = await deezerFetchJson<{
      nb_tracks?: number;
      duration?: number;
      fans?: number;
      genres?: { data?: Array<{ name: string }> };
      tracks?: {
        data?: Array<{
          id: number;
          title: string;
          duration?: number;
          track_position?: number | null;
          preview?: string;
        }>;
      };
    }>(`https://api.deezer.com/album/${deezerAlbumId}`);

    if (!albumJson) {
      return jsonResponse({ tracks: [], durationMs: 0, totalTracks: 0, genres: [] });
    }

    const tracks = (albumJson.tracks?.data ?? []).map((t, idx) => ({
      id: `dz_${t.id}`,
      trackNumber: t.track_position ?? idx + 1,
      name: t.title,
      durationMs: (t.duration ?? 0) * 1000,
      previewUrl: t.preview || undefined,
    }));

    const durationMs =
      albumJson.duration && albumJson.duration > 0
        ? albumJson.duration * 1000
        : tracks.reduce((sum, t) => sum + t.durationMs, 0);

    const genres = (albumJson.genres?.data ?? [])
      .map((g) => g.name.trim().toLowerCase())
      .filter((g) => g && g !== 'all')
      .slice(0, 3);

    return jsonResponse(
      {
        tracks,
        durationMs,
        totalTracks: albumJson.nb_tracks ?? tracks.length,
        genres,
      },
      200,
      true,
    );
  } catch {
    return jsonResponse({ tracks: [], durationMs: 0, totalTracks: 0, genres: [] });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/sync') {
      return handleSync(request, env);
    }
    if (url.pathname === '/api/catalog/search') {
      return handleCatalogSearch(url);
    }
    if (url.pathname === '/api/catalog/artist') {
      return handleCatalogArtist(url);
    }
    if (url.pathname === '/api/catalog/album') {
      return handleCatalogAlbum(url);
    }
    if (url.pathname === '/api/popularity') {
      return handlePopularity(url);
    }
    if (url.pathname === '/api/previews') {
      return handlePreviews(url);
    }
    if (url.pathname === '/api/liner-notes') {
      return handleLinerNotes(url);
    }
    if (url.pathname === '/api/genres') {
      return handleGenres(url);
    }
    return env.ASSETS.fetch(request);
  },
};
