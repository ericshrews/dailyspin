export type DataSource = 'demo' | 'spotify';

export type AlbumStatus = 'unheard' | 'listened' | 'already_heard' | 'skipped';

export type PopularityWeight = 'popular' | 'balanced' | 'deep_cuts';

export interface TrackSummary {
  id: string;
  trackNumber: number;
  name: string;
  durationMs: number;
}

export interface Artist {
  id: string;
  name: string;
  genres: string[];
  imageUrl?: string;
  spotifyUrl: string;
  source: DataSource;
  addedAt: string;
  lastSyncedAt: string;
}

export type ReleaseType = 'album' | 'ep' | 'single';

export interface Album {
  id: string;
  artistId: string;
  artistName: string;
  name: string;
  releaseDate: string; // YYYY or YYYY-MM-DD
  releaseType?: ReleaseType;
  totalTracks: number;
  durationMs: number;
  imageUrl?: string;
  accentColor?: string; // "r, g, b" fallback for ambient glow
  spotifyUrl: string;
  spotifyUrlVersion?: number;
  genres: string[];
  popularityScore: number; // 0-100 normalized
  tracks: TrackSummary[];
  status: AlbumStatus;
  source: DataSource;
  checkedTrackIds?: string[]; // optional listening progress bookmarks
}

export interface DailyPick {
  date: string; // YYYY-MM-DD local date
  albumId: string;
  reason: string;
  revealed: boolean;
  rerollsUsed: number;
  rerolledIds: string[];
  bonusAlbumIds: string[];
  completedAt?: string;
}

export interface UnfinishedSpin {
  date: string; // YYYY-MM-DD of the pick
  album: Album;
  isBonus: boolean;
}

export interface ListenLog {
  id: string;
  date: string; // YYYY-MM-DD local date
  albumId: string;
  artistId: string;
  albumName: string;
  artistName: string;
  albumImageUrl?: string;
  genres: string[];
  rating: number; // 1-5
  favoriteTrack?: string;
  notes: string;
  isBonus?: boolean;
  createdAt: string;
}

export interface Milestone {
  id: string;
  label: string;
  description: string;
  unlocked: boolean;
}

export interface StreakState {
  currentStreak: number;
  longestStreak: number;
  freezesAvailable: number;
  maxFreezes: number;
  daysUntilNextFreeze: number;
  frozenDates: string[];
  pausedDates: string[];
  listenedDates: string[];
  totalListened: number;
  listenedToday: boolean;
  atRiskToday: boolean;
  milestones: Milestone[];
}

export type LengthFilter = 'any' | 'short';

export interface AppSettings {
  mode: DataSource;
  spotifyClientId: string;
  popularityWeight: PopularityWeight;
  mixGenres: boolean;
  excludeDeluxeLive: boolean;
  maxDailyRerolls: number;
  lengthFilter: LengthFilter;
  autoSaveGems: boolean;
  gemsPlaylistId: string;
  vacationActive: boolean;
  vacationDates: string[];
}

export const DEFAULT_SETTINGS: AppSettings = {
  mode: 'demo',
  spotifyClientId: '',
  popularityWeight: 'popular',
  mixGenres: true,
  excludeDeluxeLive: true,
  maxDailyRerolls: 2,
  lengthFilter: 'any',
  autoSaveGems: true,
  gemsPlaylistId: '',
  vacationActive: false,
  vacationDates: [],
};

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  settings: AppSettings;
  artists: Artist[];
  albums: Album[];
  dailyPicks: DailyPick[];
  listenLogs: ListenLog[];
}
