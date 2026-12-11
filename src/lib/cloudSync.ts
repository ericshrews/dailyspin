import type { BackupPayload } from '../types/models';
import { getValidSpotifyToken } from './spotifyAuth';
import { parseBackup } from './storage';

export type CloudSyncStatus = 'unavailable' | 'idle' | 'syncing' | 'synced' | 'error';

export interface CloudPullResult {
  available: boolean;
  exists: boolean;
  updatedAt?: string;
  payload?: BackupPayload;
}

/**
 * Pulls the authenticated Spotify user's saved state from Cloudflare Pages Functions + D1.
 * Returns `{ available: false }` gracefully when hosted on static-only hosts (like GitHub Pages).
 */
export async function pullCloudState(clientId: string): Promise<CloudPullResult> {
  const token = await getValidSpotifyToken(clientId);
  const res = await fetch('/api/sync', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (res.status === 404 || res.status === 405 || res.status === 503) {
    return { available: false, exists: false };
  }
  if (!res.ok) {
    throw new Error(`Cloud sync pull failed (${res.status})`);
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
 * Strips per-device `spotifyClientId` so each device keeps its own local Client ID if needed.
 */
export async function pushCloudState(
  clientId: string,
  payloadJson: string,
): Promise<{ available: boolean; updatedAt?: string }> {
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

  if (res.status === 404 || res.status === 405 || res.status === 503) {
    return { available: false };
  }
  if (!res.ok) {
    throw new Error(`Cloud sync save failed (${res.status})`);
  }

  const data = (await res.json()) as { updatedAt?: string };
  return { available: true, updatedAt: data.updatedAt };
}
