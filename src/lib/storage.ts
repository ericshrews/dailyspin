import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_SETTINGS,
  type Album,
  type AppSettings,
  type Artist,
  type BackupPayload,
  type DailyPick,
  type ListenLog,
} from '../types/models';

interface DailySpinDB extends DBSchema {
  artists: {
    key: string;
    value: Artist;
  };
  albums: {
    key: string;
    value: Album;
    indexes: { 'by-artist': string };
  };
  dailyPicks: {
    key: string; // YYYY-MM-DD
    value: DailyPick;
  };
  listenLogs: {
    key: string;
    value: ListenLog;
    indexes: { 'by-date': string };
  };
  meta: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'dailyspin-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<DailySpinDB>> | null = null;

function getDb(): Promise<IDBPDatabase<DailySpinDB>> {
  if (!dbPromise) {
    dbPromise = openDB<DailySpinDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('artists')) {
          db.createObjectStore('artists', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('albums')) {
          const albumStore = db.createObjectStore('albums', { keyPath: 'id' });
          albumStore.createIndex('by-artist', 'artistId');
        }
        if (!db.objectStoreNames.contains('dailyPicks')) {
          db.createObjectStore('dailyPicks', { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains('listenLogs')) {
          const logStore = db.createObjectStore('listenLogs', { keyPath: 'id' });
          logStore.createIndex('by-date', 'date');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta');
        }
      },
    });
  }
  return dbPromise;
}

export async function loadAllState(): Promise<{
  settings: AppSettings;
  artists: Artist[];
  albums: Album[];
  dailyPicks: DailyPick[];
  listenLogs: ListenLog[];
  initialized: boolean;
}> {
  const db = await getDb();
  const [rawSettings, initialized, artists, albums, dailyPicks, listenLogs] = await Promise.all([
    db.get('meta', 'settings') as Promise<AppSettings | undefined>,
    db.get('meta', 'initialized') as Promise<boolean | undefined>,
    db.getAll('artists'),
    db.getAll('albums'),
    db.getAll('dailyPicks'),
    db.getAll('listenLogs'),
  ]);

  return {
    settings: { ...DEFAULT_SETTINGS, ...(rawSettings ?? {}) },
    artists,
    albums,
    dailyPicks,
    listenLogs: listenLogs.sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    ),
    initialized: Boolean(initialized),
  };
}

export async function markInitialized(): Promise<void> {
  const db = await getDb();
  await db.put('meta', true, 'initialized');
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDb();
  await db.put('meta', settings, 'settings');
}

export async function putArtist(artist: Artist): Promise<void> {
  const db = await getDb();
  await db.put('artists', artist);
}

export async function deleteArtistAndAlbums(artistId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['artists', 'albums'], 'readwrite');
  await tx.objectStore('artists').delete(artistId);
  const albumKeys = await tx.objectStore('albums').index('by-artist').getAllKeys(artistId);
  for (const key of albumKeys) {
    await tx.objectStore('albums').delete(key);
  }
  await tx.done;
}

export async function clearArtistsAndAlbums(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['artists', 'albums', 'dailyPicks'], 'readwrite');
  await Promise.all([
    tx.objectStore('artists').clear(),
    tx.objectStore('albums').clear(),
    tx.objectStore('dailyPicks').clear(),
  ]);
  await tx.done;
}

export async function putAlbums(albums: Album[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('albums', 'readwrite');
  for (const album of albums) {
    await tx.store.put(album);
  }
  await tx.done;
}

export async function replaceArtistAlbums(artistId: string, albums: Album[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('albums', 'readwrite');
  const existingKeys = await tx.store.index('by-artist').getAllKeys(artistId);
  for (const key of existingKeys) {
    await tx.store.delete(key);
  }
  for (const album of albums) {
    await tx.store.put(album);
  }
  await tx.done;
}

export async function putAlbum(album: Album): Promise<void> {
  const db = await getDb();
  await db.put('albums', album);
}

export async function putDailyPick(pick: DailyPick): Promise<void> {
  const db = await getDb();
  await db.put('dailyPicks', pick);
}

export async function putListenLog(log: ListenLog): Promise<void> {
  const db = await getDb();
  await db.put('listenLogs', log);
}

export async function deleteListenLog(logId: string): Promise<void> {
  const db = await getDb();
  await db.delete('listenLogs', logId);
}

export async function clearAllData(): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['artists', 'albums', 'dailyPicks', 'listenLogs', 'meta'], 'readwrite');
  await Promise.all([
    tx.objectStore('artists').clear(),
    tx.objectStore('albums').clear(),
    tx.objectStore('dailyPicks').clear(),
    tx.objectStore('listenLogs').clear(),
    tx.objectStore('meta').clear(),
  ]);
  await tx.done;
}

export function serializeBackup(data: {
  settings: AppSettings;
  artists: Artist[];
  albums: Album[];
  dailyPicks: DailyPick[];
  listenLogs: ListenLog[];
}): string {
  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: data.settings,
    artists: data.artists,
    albums: data.albums,
    dailyPicks: data.dailyPicks,
    listenLogs: data.listenLogs,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackup(jsonString: string): BackupPayload {
  const parsed = JSON.parse(jsonString) as Partial<BackupPayload>;
  if (
    !parsed ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.artists) ||
    !Array.isArray(parsed.albums) ||
    !Array.isArray(parsed.dailyPicks) ||
    !Array.isArray(parsed.listenLogs)
  ) {
    throw new Error('Invalid DailySpin backup file format.');
  }
  return {
    version: 1,
    exportedAt: parsed.exportedAt ?? new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    artists: parsed.artists,
    albums: parsed.albums,
    dailyPicks: parsed.dailyPicks,
    listenLogs: parsed.listenLogs,
  };
}

export async function restoreBackup(payload: BackupPayload): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['artists', 'albums', 'dailyPicks', 'listenLogs', 'meta'], 'readwrite');
  await Promise.all([
    tx.objectStore('artists').clear(),
    tx.objectStore('albums').clear(),
    tx.objectStore('dailyPicks').clear(),
    tx.objectStore('listenLogs').clear(),
  ]);
  for (const artist of payload.artists) {
    await tx.objectStore('artists').put(artist);
  }
  for (const album of payload.albums) {
    await tx.objectStore('albums').put(album);
  }
  for (const pick of payload.dailyPicks) {
    await tx.objectStore('dailyPicks').put(pick);
  }
  for (const log of payload.listenLogs) {
    await tx.objectStore('listenLogs').put(log);
  }
  await tx.objectStore('meta').put(payload.settings, 'settings');
  await tx.objectStore('meta').put(true, 'initialized');
  await tx.done;
}
