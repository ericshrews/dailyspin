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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api/sync') {
      return handleSync(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
