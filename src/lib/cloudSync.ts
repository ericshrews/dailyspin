import type { BackupPayload } from '../types/models';
import { getValidSpotifyToken } from './spotifyAuth';
import { parseBackup } from './storage';

export type CloudSyncStatus = 'unavailable' | 'idle' | 'syncing' | 'synced' | 'error';

export interface CloudPullResult {
  available: boolean;
  reason?: string;
  exists: boolean;
  updatedAt?: string;
  payload?: BackupPayload;
}

const LOCAL_UPDATED_KEY = 'dailyspin_local_updated_at';

export function getLocalUpdatedAt(): string | null {
  return localStorage.getItem(LOCAL_UPDATED_KEY);
}

export function setLocalUpdatedAt(iso: string = new Date().toISOString()): string {
  localStorage.setItem(LOCAL_UPDATED_KEY, iso);
  return iso;
}

/**
 * Pulls the authenticated Spotify user's saved state from Cloudflare Worker + D1.
 */
export async function pullCloudState(clientId: string): Promise<CloudPullResult> {
  const token = await getValidSpotifyToken(clientId);
  const res = await fetch('/api/sync', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 404 || res.status === 405) {
    return { available: false, reason: 'Local-only on this host.', exists: false };
  }
  if (res.status === 503) {
    return {
      available: false,
      reason: 'Cloudflare D1 binding "DB" is not attached yet in Worker Settings → Bindings.',
      exists: false,
    };
  }
  if (!res.ok) {
    let detail = '';
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) detail = `: ${err.error}`;
    } catch {
      // ignore
    }
    throw new Error(`Cloud sync pull failed (${res.status})${detail}`);
  }

  const data = (await res.json()) as {
    exists?: boolean;
    updatedAt?: string;
    payload?: unknown;
  };

  if (!data.exists || !data.payload) {
    return { available: true, exists: false };
  }

  const parsed = parseBackup(JSON.stringify(data.payload));
  return {
    available: true,
    exists: true,
    updatedAt: data.updatedAt,
    payload: parsed,
  };
}

/**
 * Pushes the user's current DailySpin state to Cloudflare D1.
 * Strips per-device `spotifyClientId` so each device keeps its own local Client ID.
 */
export async function pushCloudState(
  clientId: string,
  payloadJson: string,
): Promise<{ available: boolean; reason?: string; updatedAt?: string }> {
  const token = await getValidSpotifyToken(clientId);

  const parsed = parseBackup(payloadJson);
  const sanitized: BackupPayload = {
    ...parsed,
    settings: {
      ...parsed.settings,
      spotifyClientId: '',
    },
  };

  const res = await fetch('/api/sync', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(sanitized),
  });

  if (res.status === 404 || res.status === 405) {
    return { available: false, reason: 'Local-only on this host.' };
  }
  if (res.status === 503) {
    return {
      available: false,
      reason: 'Cloudflare D1 binding "DB" is not attached yet in Worker Settings → Bindings.',
    };
  }
  if (!res.ok) {
    let detail = '';
    try {
      const err = (await res.json()) as { error?: string };
      if (err.error) detail = `: ${err.error}`;
    } catch {
      // ignore
    }
    throw new Error(`Cloud sync save failed (${res.status})${detail}`);
  }

  const data = (await res.json()) as { updatedAt?: string };
  return { available: true, updatedAt: data.updatedAt };
}
