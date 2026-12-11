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
 */
async function handlePreviews(url: URL): Promise<Response> {
  const albumName = url.searchParams.get('album')?.trim();
  const artistName = url.searchParams.get('artist')?.trim();
  if (!albumName || !artistName) {
    return jsonResponse({ previewsByTitle: {} }, 200, true);
  }

  try {
    const cleanAlbum = normalizeTitle(albumName);
    const query = `artist:"${artistName}" album:"${cleanAlbum}"`;
    const searchRes = await fetch(
      `https://api.deezer.com/search/album?q=${encodeURIComponent(query)}&limit=5`,
    );
    if (!searchRes.ok) {
      return jsonResponse({ previewsByTitle: {} });
    }
    const searchJson = (await searchRes.json()) as {
      data?: Array<{ id: number; title: string; artist?: { name?: string } }>;
    };
    let matches = searchJson.data ?? [];

    // Fallback broader search if strict fielded query returned nothing
    if (matches.length === 0) {
      const broadRes = await fetch(
        `https://api.deezer.com/search/album?q=${encodeURIComponent(`${cleanAlbum} ${artistName}`)}&limit=5`,
      );
      if (broadRes.ok) {
        const broadJson = (await broadRes.json()) as {
          data?: Array<{ id: number; title: string; artist?: { name?: string } }>;
        };
        matches = broadJson.data ?? [];
      }
    }

    const best =
      matches.find(
        (m) =>
          normalizeTitle(m.title) === cleanAlbum &&
          (m.artist?.name ?? '').toLowerCase() === artistName.toLowerCase(),
      ) ?? matches[0];

    if (!best) {
      return jsonResponse({ previewsByTitle: {} }, 200, true);
    }

    const tracksRes = await fetch(`https://api.deezer.com/album/${best.id}/tracks?limit=50`);
    if (!tracksRes.ok) {
      return jsonResponse({ previewsByTitle: {} });
    }
    const tracksJson = (await tracksRes.json()) as {
      data?: Array<{ title: string; preview?: string }>;
    };

    const previewsByTitle: Record<string, string> = {};
    for (const t of tracksJson.data ?? []) {
      if (!t.preview) continue;
      const key = normalizeTitle(t.title);
      if (key && !previewsByTitle[key]) {
        previewsByTitle[key] = t.preview;
      }
    }

    return jsonResponse({ previewsByTitle }, 200, true);
  } catch {
    return jsonResponse({ previewsByTitle: {} });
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

    return jsonResponse(
      {
        title: summary.title ?? preferred.title,
        extract: sentences,
        pageUrl: summary.content_urls?.desktop?.page ?? null,
      },
      200,
      true,
    );
  } catch {
    return jsonResponse({ extract: null });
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/sync') {
      return handleSync(request, env);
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
