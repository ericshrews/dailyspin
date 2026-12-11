export interface LinerNotes {
  title: string;
  extract: string;
  themes?: string | null;
  pageUrl?: string | null;
}

export async function fetchLinerNotes(
  albumName: string,
  artistName: string,
): Promise<LinerNotes | null> {
  try {
    const res = await fetch(
      `/api/liner-notes?album=${encodeURIComponent(albumName)}&artist=${encodeURIComponent(artistName)}&v=2`,
    );
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return null;
    const data = (await res.json()) as {
      title?: string;
      extract?: string | null;
      themes?: string | null;
      pageUrl?: string | null;
    };
    if (!data.extract) return null;
    return {
      title: data.title ?? albumName,
      extract: data.extract,
      themes: data.themes ?? null,
      pageUrl: data.pageUrl,
    };
  } catch {
    return null;
  }
}

export async function fetchAlbumPreviews(
  albumName: string,
  artistName: string,
  albumId?: string,
): Promise<Record<string, string>> {
  try {
    const params = new URLSearchParams({ album: albumName, artist: artistName });
    if (albumId && albumId.startsWith('dz_')) {
      params.set('id', albumId);
    }
    const res = await fetch(`/api/previews?${params.toString()}`);
    if (!res.ok) return {};
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return {};
    const data = (await res.json()) as { previewsByTitle?: Record<string, string> };
    return data.previewsByTitle ?? {};
  } catch {
    return {};
  }
}

export async function fetchMusicBrainzGenres(artistName: string): Promise<string[]> {
  try {
    const res = await fetch(`/api/genres?artist=${encodeURIComponent(artistName)}`);
    if (!res.ok) return [];
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) return [];
    const data = (await res.json()) as { genres?: string[] };
    return Array.isArray(data.genres) ? data.genres : [];
  } catch {
    return [];
  }
}
