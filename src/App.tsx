import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BottomNav, type TabId } from './components/BottomNav';
import { CompleteListenModal } from './components/CompleteListenModal';
import { TopBar } from './components/TopBar';
import { getDemoCatalog, getStarterDemoData } from './data/demoCatalog';
import {
  getLocalUpdatedAt,
  pullCloudState,
  pushCloudState,
  setLocalUpdatedAt,
  type CloudSyncStatus,
} from './lib/cloudSync';
import { diffDays, toLocalDateKey } from './lib/dates';
import { isDeluxeEdition, normalizeAlbumTitle, pickDailyAlbum } from './lib/recommender';
import {
  fetchCatalogAlbumTracks,
  fetchCatalogArtistAlbums,
} from './lib/catalogApi';
import {
  addTrackToDailySpinGems,
  ensureDailySpinGemsPlaylist,
  fetchSpotifyAlbumTracks,
  fetchSpotifyArtistAlbums,
  getDailySpinGemsTrackUris,
  resolveSpotifyAlbumUrl,
} from './lib/spotifyApi';
import {
  disconnectSpotify,
  handleSpotifyCallback,
  isSpotifyConnected,
} from './lib/spotifyAuth';
import {
  clearAllData,
  clearArtistsAndAlbums,
  deleteArtistAndAlbums,
  deleteListenLog,
  loadAllState,
  markInitialized,
  parseBackup,
  putAlbum,
  putAlbums,
  putArtist,
  putDailyPick,
  putListenLog,
  replaceArtistAlbums,
  restoreBackup,
  saveSettings,
  serializeBackup,
} from './lib/storage';
import { calculateStreaks } from './lib/streaks';
import { ArtistsPage } from './pages/ArtistsPage';
import { HistoryPage } from './pages/HistoryPage';
import { SettingsPage } from './pages/SettingsPage';
import { TodayPage } from './pages/TodayPage';
import {
  DEFAULT_SETTINGS,
  type Album,
  type AppSettings,
  type Artist,
  type DailyPick,
  type LengthFilter,
  type ListenLog,
  type UnfinishedSpin,
} from './types/models';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [booting, setBooting] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [dailyPicks, setDailyPicks] = useState<DailyPick[]>([]);
  const [listenLogs, setListenLogs] = useState<ListenLog[]>([]);
  const [spotifyConnected, setSpotifyConnected] = useState(() => isSpotifyConnected());
  const [reviewTarget, setReviewTarget] = useState<{ albumId: string; pickDate: string } | null>(
    null,
  );
  const [loadingTracks, setLoadingTracks] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [todayKey, setTodayKey] = useState<string>(() => toLocalDateKey());
  const [cloudStatus, setCloudStatus] = useState<CloudSyncStatus>('idle');
  const [cloudMessage, setCloudMessage] = useState<string | null>(null);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const cloudHydratedRef = useRef(false);
  const skipNextPushRef = useRef(false);

  // Keep todayKey accurate when the mobile PWA stays open overnight or resumes from background
  useEffect(() => {
    const syncDate = () => {
      const current = toLocalDateKey();
      setTodayKey((prev) => (prev === current ? prev : current));
    };
    const intervalId = window.setInterval(syncDate, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncDate();
    };
    window.addEventListener('focus', syncDate);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncDate);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3200);
  }, []);

  const hydrateFromDb = useCallback(async (dateKey: string = toLocalDateKey()) => {
    const state = await loadAllState();
    const loadedSettings = state.settings;
    let loadedArtists = state.artists;
    let loadedAlbums = state.albums;
    let loadedPicks = state.dailyPicks;
    const loadedLogs = state.listenLogs;

    if (!state.initialized) {
      const starter = getStarterDemoData();
      for (const artist of starter.artists) {
        await putArtist(artist);
      }
      await putAlbums(starter.albums);
      await saveSettings(loadedSettings);
      await markInitialized();
      loadedArtists = starter.artists;
      loadedAlbums = starter.albums;
    }

    // Ensure a daily pick exists for today if we have unheard albums
    const existingTodayPick = loadedPicks.find((p) => p.date === dateKey);
    const albumsById = new Map(loadedAlbums.map((a) => [a.id, a]));

    const hasValidTodayAlbum =
      Boolean(existingTodayPick) && albumsById.has(existingTodayPick!.albumId);

    if (!hasValidTodayAlbum && loadedAlbums.length > 0) {
      const picked = pickDailyAlbum({
        albums: loadedAlbums,
        recentPicks: loadedPicks.filter((p) => p.date !== dateKey),
        allAlbumsById: albumsById,
        settings: loadedSettings,
      });
      if (picked) {
        const newPick: DailyPick = {
          date: dateKey,
          albumId: picked.album.id,
          reason: picked.reason,
          revealed: false,
          rerollsUsed: existingTodayPick?.rerollsUsed ?? 0,
          rerolledIds: existingTodayPick?.rerolledIds ?? [],
          bonusAlbumIds: existingTodayPick?.bonusAlbumIds ?? [],
          completedAt: existingTodayPick?.completedAt,
        };
        await putDailyPick(newPick);
        loadedPicks = [...loadedPicks.filter((p) => p.date !== dateKey), newPick];
      }
    }

    setSettings(loadedSettings);
    setArtists(loadedArtists);
    setAlbums(loadedAlbums);
    setDailyPicks(loadedPicks);
    setListenLogs(loadedLogs);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const cb = await handleSpotifyCallback();
      if (!active) return;
      if (cb.handled) {
        if (cb.error) {
          showToast(cb.error);
        } else {
          setSpotifyConnected(true);
          showToast('Connected to Spotify! Head to Artists to import your roster.');
          setActiveTab('artists');
        }
      }
      await hydrateFromDb(toLocalDateKey());
      if (active) setBooting(false);
    })();
    return () => {
      active = false;
    };
  }, [hydrateFromDb, showToast]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  const albumsById = useMemo(() => new Map(albums.map((a) => [a.id, a])), [albums]);
  const todayPick = useMemo(
    () => dailyPicks.find((p) => p.date === todayKey) ?? null,
    [dailyPicks, todayKey],
  );
  const todayAlbum = useMemo(
    () => (todayPick ? albumsById.get(todayPick.albumId) ?? null : null),
    [todayPick, albumsById],
  );
  const todayLogs = useMemo(
    () => listenLogs.filter((l) => l.date === todayKey),
    [listenLogs, todayKey],
  );
  const streak = useMemo(
    () => calculateStreaks(listenLogs, todayKey, settings.vacationDates),
    [listenLogs, todayKey, settings.vacationDates],
  );

  const reviewAlbum = useMemo(
    () => (reviewTarget ? albumsById.get(reviewTarget.albumId) ?? null : null),
    [reviewTarget, albumsById],
  );

  // Past revealed Bonus Spins (past 7 days) from days where the primary spin was already completed
  // Primary spins must be reviewed before midnight to preserve streak integrity.
  const unfinishedSpins = useMemo<UnfinishedSpin[]>(() => {
    const loggedAlbumIds = new Set(listenLogs.map((l) => l.albumId));
    const loggedDates = new Set(listenLogs.map((l) => l.date));
    const seenAlbumIds = new Set<string>();
    const results: UnfinishedSpin[] = [];

    const recentPastPicks = dailyPicks
      .filter((p) => {
        if (!p.revealed || p.date >= todayKey) return false;
        if (!loggedDates.has(p.date)) return false;
        const age = diffDays(p.date, todayKey);
        return age >= 1 && age <= 7;
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    for (const p of recentPastPicks) {
      const candidateIds = [p.albumId, ...(p.bonusAlbumIds ?? [])];
      for (const id of candidateIds) {
        if (!id || id === todayPick?.albumId || seenAlbumIds.has(id) || loggedAlbumIds.has(id)) {
          continue;
        }
        const alb = albumsById.get(id);
        if (!alb || alb.status !== 'unheard') continue;
        seenAlbumIds.add(id);
        results.push({
          date: p.date,
          album: alb,
          isBonus: true,
        });
      }
    }

    return results;
  }, [dailyPicks, listenLogs, todayKey, todayPick?.albumId, albumsById]);

  const yesterdayUnfinished = useMemo(
    () => unfinishedSpins.find((s) => diffDays(s.date, todayKey) === 1) ?? null,
    [unfinishedSpins, todayKey],
  );

  // Automatically record todayKey as a paused vacation day while Vacation Mode is active
  useEffect(() => {
    if (booting || !settings.vacationActive) return;
    if (settings.vacationDates.includes(todayKey)) return;
    const nextSettings: AppSettings = {
      ...settings,
      vacationDates: Array.from(new Set([...settings.vacationDates, todayKey])).sort(),
    };
    setSettings(nextSettings);
    void saveSettings(nextSettings);
  }, [booting, settings, todayKey]);

  // Self-heal: if today's pick is missing or points to a removed/re-synced album
  // while unheard albums exist in the crate, immediately pick a fresh album.
  useEffect(() => {
    if (booting) return;
    if (todayPick && todayAlbum) return;
    const hasUnheard = albums.some((a) => a.status === 'unheard');
    if (!hasUnheard) return;

    const picked = pickDailyAlbum({
      albums,
      recentPicks: dailyPicks.filter((p) => p.date !== todayKey),
      allAlbumsById: albumsById,
      settings,
    });
    if (!picked) return;

    const repaired: DailyPick = {
      date: todayKey,
      albumId: picked.album.id,
      reason: picked.reason,
      revealed: false,
      rerollsUsed: todayPick?.rerollsUsed ?? 0,
      rerolledIds: todayPick?.rerolledIds ?? [],
      bonusAlbumIds: todayPick?.bonusAlbumIds ?? [],
      completedAt: todayPick?.completedAt,
    };
    void putDailyPick(repaired).then(() => {
      setDailyPicks((prev) => [...prev.filter((p) => p.date !== todayKey), repaired]);
    });
  }, [booting, todayPick, todayAlbum, albums, dailyPicks, albumsById, settings, todayKey]);

  // Lazy-load tracks for today's album if missing (Deezer catalog first -> 0 Spotify quota)
  useEffect(() => {
    if (!todayAlbum || todayAlbum.source === 'demo' || todayAlbum.tracks.length > 0) {
      return;
    }
    let cancelled = false;
    setLoadingTracks(true);
    (async () => {
      try {
        const cat = await fetchCatalogAlbumTracks(todayAlbum);
        if (cancelled) return;
        if (cat && cat.tracks.length > 0) {
          const updated: Album = {
            ...todayAlbum,
            tracks: cat.tracks,
            durationMs: cat.durationMs || todayAlbum.durationMs,
            totalTracks: cat.totalTracks || cat.tracks.length,
            genres:
              todayAlbum.genres.length === 0 ||
              (todayAlbum.genres.length === 1 && todayAlbum.genres[0].toLowerCase() === 'music')
                ? cat.genres.length > 0
                  ? cat.genres
                  : todayAlbum.genres
                : todayAlbum.genres,
          };
          await putAlbum(updated);
          if (!cancelled) {
            setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
          }
          return;
        }

        // Static-host fallback to Spotify API if connected and album has a Spotify ID
        if (spotifyConnected && todayAlbum.id.startsWith('sp_')) {
          const { tracks, durationMs, popularityScore } = await fetchSpotifyAlbumTracks(
            settings.spotifyClientId,
            todayAlbum,
          );
          if (cancelled) return;
          const updated: Album = { ...todayAlbum, tracks, durationMs, popularityScore };
          await putAlbum(updated);
          if (!cancelled) {
            setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
          }
        }
      } catch {
        // Non-fatal; tracklist shows offline fallback
      } finally {
        if (!cancelled) setLoadingTracks(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [todayAlbum, spotifyConnected, settings.spotifyClientId]);

  // Resolve exact Spotify album URL (/album/{id}) for today's pick so "Listen Now" opens
  // directly to the right edition (including Deluxe) instead of a search screen.
  useEffect(() => {
    if (!todayAlbum || todayAlbum.source === 'demo' || !spotifyConnected) {
      return;
    }
    const needsUpgrade =
      !todayAlbum.spotifyUrl.includes('/album/') ||
      (isDeluxeEdition(todayAlbum.name) && (todayAlbum.spotifyUrlVersion ?? 0) < 2);
    if (!needsUpgrade) {
      return;
    }
    let cancelled = false;
    resolveSpotifyAlbumUrl(
      settings.spotifyClientId,
      todayAlbum.name,
      todayAlbum.artistName,
      settings.excludeDeluxeLive,
    ).then(async (exactUrl) => {
      if (cancelled || !exactUrl) return;
      const updated: Album = {
        ...todayAlbum,
        spotifyUrl: exactUrl,
        spotifyUrlVersion: 2,
      };
      await putAlbum(updated);
      if (!cancelled) {
        setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [todayAlbum, spotifyConnected, settings.spotifyClientId, settings.excludeDeluxeLive]);

  const runBidirectionalSync = useCallback(
    async (opts?: { forcePull?: boolean; showFeedback?: boolean }) => {
      if (!spotifyConnected) return;
      setCloudStatus('syncing');
      setCloudMessage(null);

      try {
        const res = await pullCloudState(settings.spotifyClientId);
        if (!res.available) {
          setCloudStatus('unavailable');
          setCloudMessage(res.reason ?? null);
          if (opts?.showFeedback && res.reason) showToast(res.reason);
          return;
        }

        cloudHydratedRef.current = true;
        const localUpdatedAt = getLocalUpdatedAt();
        const localSpotifyCount = artists.filter((a) => a.source === 'spotify').length;

        if (res.exists && res.payload) {
          const cloudSpotifyCount = res.payload.artists.filter((a) => a.source === 'spotify').length;
          const cloudIsNewer = Boolean(
            res.updatedAt && (!localUpdatedAt || res.updatedAt > localUpdatedAt),
          );
          const shouldPull =
            opts?.forcePull ||
            cloudIsNewer ||
            (localSpotifyCount === 0 && cloudSpotifyCount > 0);

          if (shouldPull) {
            skipNextPushRef.current = true;
            await restoreBackup({
              ...res.payload,
              settings: {
                ...res.payload.settings,
                spotifyClientId: settings.spotifyClientId,
                mode: 'spotify',
              },
            });
            const syncedAt = res.updatedAt ?? new Date().toISOString();
            setLocalUpdatedAt(syncedAt);
            await hydrateFromDb(todayKey);
            setLastCloudSyncAt(syncedAt);
            setCloudStatus('synced');
            showToast('Synced latest crate & streaks from Cloudflare!');
            return;
          }
        }

        // Otherwise push local state up to Cloudflare D1
        const json = serializeBackup({ settings, artists, albums, dailyPicks, listenLogs });
        const pushRes = await pushCloudState(settings.spotifyClientId, json);
        if (!pushRes.available) {
          setCloudStatus('unavailable');
          setCloudMessage(pushRes.reason ?? null);
          return;
        }
        const syncedAt = pushRes.updatedAt ?? new Date().toISOString();
        setLocalUpdatedAt(syncedAt);
        setLastCloudSyncAt(syncedAt);
        setCloudStatus('synced');
        if (opts?.showFeedback) showToast('Synced to Cloudflare D1!');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud sync failed.';
        setCloudStatus('error');
        setCloudMessage(msg);
        if (opts?.showFeedback) showToast(msg);
      }
    },
    [
      spotifyConnected,
      settings,
      artists,
      albums,
      dailyPicks,
      listenLogs,
      hydrateFromDb,
      todayKey,
      showToast,
    ],
  );

  // Initial Cloudflare D1 sync once booted & Spotify is connected
  useEffect(() => {
    if (booting || !spotifyConnected || cloudHydratedRef.current) return;
    void runBidirectionalSync();
  }, [booting, spotifyConnected, runBidirectionalSync]);

  // Also check for newer cloud data when returning to the app on another device
  useEffect(() => {
    if (booting || !spotifyConnected || cloudStatus === 'unavailable') return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && cloudHydratedRef.current) {
        void runBidirectionalSync();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [booting, spotifyConnected, cloudStatus, runBidirectionalSync]);

  // Debounced auto-push to Cloudflare D1 when local state changes
  useEffect(() => {
    if (booting || !spotifyConnected || !cloudHydratedRef.current || cloudStatus === 'unavailable') {
      return;
    }
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false;
      return;
    }

    setLocalUpdatedAt();
    const timer = window.setTimeout(() => {
      setCloudStatus('syncing');
      const json = serializeBackup({ settings, artists, albums, dailyPicks, listenLogs });
      pushCloudState(settings.spotifyClientId, json)
        .then((res) => {
          if (!res.available) {
            setCloudStatus('unavailable');
            setCloudMessage(res.reason ?? null);
            return;
          }
          const syncedAt = res.updatedAt ?? new Date().toISOString();
          setLocalUpdatedAt(syncedAt);
          setLastCloudSyncAt(syncedAt);
          setCloudStatus('synced');
        })
        .catch((err) => {
          setCloudStatus('error');
          setCloudMessage(err instanceof Error ? err.message : 'Cloud sync failed.');
        });
    }, 1500);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artists, albums, dailyPicks, listenLogs, settings]);

  const ensureTodayPickFromPool = async (
    poolAlbums: Album[],
    currentPicks: DailyPick[],
    overrides?: Partial<DailyPick>,
    excludeIds: string[] = [],
  ): Promise<DailyPick | null> => {
    const map = new Map(poolAlbums.map((a) => [a.id, a]));
    const picked = pickDailyAlbum({
      albums: poolAlbums,
      recentPicks: currentPicks.filter((p) => p.date !== todayKey),
      allAlbumsById: map,
      settings,
      excludeAlbumIds: excludeIds,
    });
    if (!picked) return null;

    const existing = currentPicks.find((p) => p.date === todayKey);
    const nextPick: DailyPick = {
      date: todayKey,
      albumId: picked.album.id,
      reason: picked.reason,
      revealed: overrides?.revealed ?? existing?.revealed ?? true,
      rerollsUsed: overrides?.rerollsUsed ?? existing?.rerollsUsed ?? 0,
      rerolledIds: overrides?.rerolledIds ?? existing?.rerolledIds ?? [],
      bonusAlbumIds: overrides?.bonusAlbumIds ?? existing?.bonusAlbumIds ?? [],
      completedAt:
        overrides && 'completedAt' in overrides ? overrides.completedAt : existing?.completedAt,
    };
    await putDailyPick(nextPick);
    setDailyPicks((prev) => [...prev.filter((p) => p.date !== todayKey), nextPick]);
    return nextPick;
  };

  const handleReveal = async () => {
    if (!todayPick) return;
    const updated: DailyPick = { ...todayPick, revealed: true };
    await putDailyPick(updated);
    setDailyPicks((prev) => prev.map((p) => (p.date === todayKey ? updated : p)));
  };

  const handleReroll = async () => {
    if (!todayPick || !todayAlbum) return;
    if (todayPick.rerollsUsed >= settings.maxDailyRerolls) {
      showToast('No rerolls left today — commit to this spin or mark Already Heard!');
      return;
    }
    const nextExcluded = Array.from(new Set([...todayPick.rerolledIds, todayAlbum.id]));
    const next = await ensureTodayPickFromPool(
      albums,
      dailyPicks,
      {
        revealed: true,
        rerollsUsed: todayPick.rerollsUsed + 1,
        rerolledIds: nextExcluded,
      },
      nextExcluded,
    );
    if (!next) {
      showToast('No other unheard albums available to reroll into.');
    }
  };

  const handleAlreadyHeard = async () => {
    if (!todayPick || !todayAlbum) return;
    const updatedAlbum: Album = { ...todayAlbum, status: 'already_heard' };
    await putAlbum(updatedAlbum);
    const nextAlbums = albums.map((a) => (a.id === updatedAlbum.id ? updatedAlbum : a));
    setAlbums(nextAlbums);

    const next = await ensureTodayPickFromPool(
      nextAlbums,
      dailyPicks,
      { revealed: true },
      [...todayPick.rerolledIds, updatedAlbum.id],
    );
    showToast(
      next
        ? `Marked "${todayAlbum.name}" as heard. Fresh spin ready!`
        : `Marked "${todayAlbum.name}" as heard.`,
    );
  };

  const handleSkip = async () => {
    if (!todayPick || !todayAlbum) return;
    const updatedAlbum: Album = { ...todayAlbum, status: 'skipped' };
    await putAlbum(updatedAlbum);
    const nextAlbums = albums.map((a) => (a.id === updatedAlbum.id ? updatedAlbum : a));
    setAlbums(nextAlbums);

    const next = await ensureTodayPickFromPool(
      nextAlbums,
      dailyPicks,
      { revealed: true },
      [...todayPick.rerolledIds, updatedAlbum.id],
    );
    if (!next) {
      showToast('No more unheard albums left in your crate.');
    }
  };

  const handleChangeLengthFilter = async (lengthFilter: LengthFilter) => {
    const nextSettings: AppSettings = { ...settings, lengthFilter };
    setSettings(nextSettings);
    await saveSettings(nextSettings);

    // If today's album hasn't been logged yet and we switched to Short (<40m),
    // immediately pick a short album if the current one is longer than 42 minutes.
    if (
      lengthFilter === 'short' &&
      todayPick &&
      todayAlbum &&
      !todayPick.completedAt &&
      (todayAlbum.durationMs > 42 * 60_000 ||
        (todayAlbum.durationMs === 0 && todayAlbum.totalTracks > 9))
    ) {
      const picked = pickDailyAlbum({
        albums,
        recentPicks: dailyPicks.filter((p) => p.date !== todayKey),
        allAlbumsById: albumsById,
        settings: nextSettings,
      });
      if (picked && picked.album.id !== todayAlbum.id) {
        const nextPick: DailyPick = {
          ...todayPick,
          albumId: picked.album.id,
          reason: picked.reason,
        };
        await putDailyPick(nextPick);
        setDailyPicks((prev) => prev.map((p) => (p.date === todayKey ? nextPick : p)));
        showToast('Switched to a shorter album (<40m) for today!');
      }
    }
  };

  const handleOpenRetroReview = (spin: UnfinishedSpin) => {
    setReviewTarget({ albumId: spin.album.id, pickDate: spin.date });

    // Lazy-fetch tracklist if missing so the Standout Track dropdown populates automatically
    if (spin.album.tracks.length === 0 && spin.album.source !== 'demo') {
      void (async () => {
        try {
          const cat = await fetchCatalogAlbumTracks(spin.album);
          if (cat && cat.tracks.length > 0) {
            const updated: Album = {
              ...spin.album,
              tracks: cat.tracks,
              durationMs: cat.durationMs || spin.album.durationMs,
              totalTracks: cat.totalTracks || cat.tracks.length,
              genres:
                spin.album.genres.length === 0 ||
                (spin.album.genres.length === 1 &&
                  spin.album.genres[0].toLowerCase() === 'music')
                  ? cat.genres.length > 0
                    ? cat.genres
                    : spin.album.genres
                  : spin.album.genres,
            };
            await putAlbum(updated);
            setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
            return;
          }

          if (spotifyConnected && spin.album.id.startsWith('sp_')) {
            const { tracks, durationMs, popularityScore } = await fetchSpotifyAlbumTracks(
              settings.spotifyClientId,
              spin.album,
            );
            const updated: Album = { ...spin.album, tracks, durationMs, popularityScore };
            await putAlbum(updated);
            setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
          }
        } catch {
          // Non-fatal; user can still type standout track manually
        }
      })();
    }
  };

  const handleSaveListen = async (payload: {
    rating: number;
    favoriteTrack?: string;
    favoriteTrackId?: string;
    saveToGems: boolean;
    notes: string;
  }) => {
    const targetAlbum = reviewTarget ? albumsById.get(reviewTarget.albumId) ?? null : todayAlbum;
    if (!targetAlbum) return;

    const nowIso = new Date().toISOString();
    const effectiveDate = reviewTarget?.pickDate ?? todayKey;
    const isRetroactiveBonus = effectiveDate !== todayKey;
    const isBonus = isRetroactiveBonus || listenLogs.some((l) => l.date === effectiveDate);

    const updatedAlbum: Album = { ...targetAlbum, status: 'listened' };
    await putAlbum(updatedAlbum);
    setAlbums((prev) => prev.map((a) => (a.id === updatedAlbum.id ? updatedAlbum : a)));

    const newLog: ListenLog = {
      id: `log_${Date.now()}`,
      date: effectiveDate,
      albumId: targetAlbum.id,
      artistId: targetAlbum.artistId,
      albumName: targetAlbum.name,
      artistName: targetAlbum.artistName,
      albumImageUrl: targetAlbum.imageUrl,
      genres: targetAlbum.genres,
      rating: payload.rating,
      favoriteTrack: payload.favoriteTrack,
      notes: payload.notes,
      isBonus,
      createdAt: nowIso,
    };
    await putListenLog(newLog);
    const nextLogs = [newLog, ...listenLogs].sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
    );
    setListenLogs(nextLogs);

    if (!isRetroactiveBonus) {
      const matchingPick = dailyPicks.find((p) => p.date === effectiveDate);
      if (matchingPick && !matchingPick.completedAt) {
        const updatedPick: DailyPick = {
          ...matchingPick,
          completedAt: nowIso,
        };
        await putDailyPick(updatedPick);
        setDailyPicks((prev) => prev.map((p) => (p.date === effectiveDate ? updatedPick : p)));
      }
    }

    setReviewTarget(null);
    const updatedStreak = calculateStreaks(nextLogs, todayKey, settings.vacationDates);
    const loggedPrefix = isRetroactiveBonus
      ? 'Bonus spin logged'
      : `Logged (${updatedStreak.currentStreak}d streak)`;

    if (
      payload.saveToGems &&
      (payload.favoriteTrackId || payload.favoriteTrack) &&
      spotifyConnected
    ) {
      try {
        const { playlistId } = await addTrackToDailySpinGems(
          settings.spotifyClientId,
          settings.gemsPlaylistId,
          {
            id: payload.favoriteTrackId,
            name: payload.favoriteTrack,
            artistName: targetAlbum.artistName,
          },
        );
        if (playlistId !== settings.gemsPlaylistId) {
          const nextSettings: AppSettings = { ...settings, gemsPlaylistId: playlistId };
          setSettings(nextSettings);
          await saveSettings(nextSettings);
        }
        showToast(
          `${loggedPrefix} & added "${payload.favoriteTrack}" to DailySpin Gems!`,
        );
        return;
      } catch (err) {
        if (err instanceof Error && err.message === 'NEEDS_PLAYLIST_SCOPE') {
          showToast(
            `${loggedPrefix}! Reconnect Spotify in Settings once to enable DailySpin Gems.`,
          );
          return;
        }
        const detail = err instanceof Error ? err.message : 'Could not update playlist.';
        showToast(`${loggedPrefix}, but Gems sync failed: ${detail}`);
        return;
      }
    }

    showToast(
      isRetroactiveBonus
        ? 'Bonus spin logged to your journal!'
        : `Logged! ${updatedStreak.currentStreak}-day listening streak active.`,
    );
  };

  const handleBonusSpin = async () => {
    if (!todayPick || !todayAlbum) return;
    const nextBonusIds = Array.from(new Set([...todayPick.bonusAlbumIds, todayAlbum.id]));
    const next = await ensureTodayPickFromPool(
      albums,
      dailyPicks,
      {
        revealed: true,
        bonusAlbumIds: nextBonusIds,
        completedAt: todayPick.completedAt,
      },
      [...todayPick.rerolledIds, ...nextBonusIds],
    );
    if (next) {
      showToast('Bonus spin queued!');
    } else {
      showToast('No more unheard albums left for a bonus spin.');
    }
  };

  const handleToggleTrackCheck = async (trackId: string) => {
    if (!todayAlbum) return;
    const current = new Set(todayAlbum.checkedTrackIds ?? []);
    if (current.has(trackId)) {
      current.delete(trackId);
    } else {
      current.add(trackId);
    }
    const updated: Album = { ...todayAlbum, checkedTrackIds: Array.from(current) };
    await putAlbum(updated);
    setAlbums((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  };

  const fetchLiveArtistDiscography = async (
    artist: Artist,
  ): Promise<{ albums: Album[]; genres: string[] }> => {
    // Primary: Deezer public catalog via Cloudflare Worker (0 Spotify quota!)
    const catalog = await fetchCatalogArtistAlbums(artist, settings.excludeDeluxeLive);
    if (catalog && catalog.albums.length > 0) {
      return catalog;
    }

    // Fallback: Spotify API (used on static hosts without Worker or if artist not on Deezer)
    if (spotifyConnected && artist.id.startsWith('sp_')) {
      const spAlbums = await fetchSpotifyArtistAlbums(
        settings.spotifyClientId,
        artist,
        settings.excludeDeluxeLive,
      );
      return { albums: spAlbums, genres: spAlbums[0]?.genres ?? artist.genres };
    }

    if (catalog) {
      return catalog;
    }

    throw new Error(`Could not load discography for ${artist.name}.`);
  };

  const handleAddArtist = async (artist: Artist) => {
    let fetchedAlbums: Album[] = [];
    let discoveredGenres: string[] = artist.genres;

    if (artist.source === 'demo') {
      const fullDemo = getDemoCatalog();
      fetchedAlbums = fullDemo.albums.filter((a) => a.artistId === artist.id);
    } else {
      const res = await fetchLiveArtistDiscography(artist);
      fetchedAlbums = res.albums;
      discoveredGenres = res.genres;
    }

    const enrichedArtist: Artist =
      discoveredGenres.length > 0 &&
      discoveredGenres[0].toLowerCase() !== 'music' &&
      (artist.genres.length === 0 ||
        (artist.genres.length === 1 && artist.genres[0].toLowerCase() === 'music'))
        ? { ...artist, genres: discoveredGenres }
        : artist;

    // Only persist artist & albums after fetch succeeds (prevents ghost 0-album artists)
    await putArtist(enrichedArtist);
    await replaceArtistAlbums(enrichedArtist.id, fetchedAlbums);
    setArtists((prev) => [...prev.filter((a) => a.id !== enrichedArtist.id), enrichedArtist]);
    setAlbums((prev) => [
      ...prev.filter((a) => a.artistId !== enrichedArtist.id),
      ...fetchedAlbums,
    ]);

    showToast(
      `Added ${enrichedArtist.name} (${fetchedAlbums.length} ${fetchedAlbums.length === 1 ? 'release' : 'releases'}).`,
    );
  };

  const handleSyncArtist = async (artist: Artist) => {
    if (artist.source !== 'spotify') return;
    const { albums: synced, genres: discoveredGenres } = await fetchLiveArtistDiscography(artist);

    if (
      discoveredGenres.length > 0 &&
      discoveredGenres[0].toLowerCase() !== 'music' &&
      (artist.genres.length === 0 ||
        (artist.genres.length === 1 && artist.genres[0].toLowerCase() === 'music'))
    ) {
      const enrichedArtist: Artist = { ...artist, genres: discoveredGenres };
      await putArtist(enrichedArtist);
      setArtists((prev) => prev.map((a) => (a.id === enrichedArtist.id ? enrichedArtist : a)));
    }

    // Preserve status & checked tracks by ID OR normalized canonical title
    // (so upgrading Standard -> Deluxe or sp_ -> dz_ never loses your listened/heard status)
    const existingForArtist = albums.filter((a) => a.artistId === artist.id);
    const existingByNormTitle = new Map<string, Album>();
    for (const old of existingForArtist) {
      const norm = normalizeAlbumTitle(old.name);
      const prev = existingByNormTitle.get(norm);
      if (!prev || prev.status === 'unheard') {
        existingByNormTitle.set(norm, old);
      }
    }

    const merged = synced.map((alb) => {
      const existing =
        albumsById.get(alb.id) ?? existingByNormTitle.get(normalizeAlbumTitle(alb.name));
      return existing
        ? {
            ...alb,
            status: existing.status,
            checkedTrackIds: existing.checkedTrackIds,
            tracks: existing.id === alb.id && existing.tracks.length ? existing.tracks : alb.tracks,
          }
        : alb;
    });

    await replaceArtistAlbums(artist.id, merged);
    setAlbums((prev) => [...prev.filter((a) => a.artistId !== artist.id), ...merged]);

    // If today's pick belonged to this artist and its ID changed (e.g. sp_ -> dz_ or Standard -> Deluxe),
    // re-link todayPick to the matching canonical album instead of losing today's spin.
    if (todayPick && todayAlbum && todayAlbum.artistId === artist.id) {
      const stillExact = merged.some((a) => a.id === todayPick.albumId);
      if (!stillExact) {
        const matched = merged.find(
          (a) => normalizeAlbumTitle(a.name) === normalizeAlbumTitle(todayAlbum.name),
        );
        if (matched) {
          const relinked: DailyPick = { ...todayPick, albumId: matched.id };
          await putDailyPick(relinked);
          setDailyPicks((prev) => prev.map((p) => (p.date === todayKey ? relinked : p)));
        }
      }
    }

    showToast(`Synced ${merged.length} ${merged.length === 1 ? 'release' : 'releases'} for ${artist.name}.`);
  };

  const handleRemoveArtist = async (artistId: string) => {
    await deleteArtistAndAlbums(artistId);
    const remainingAlbums = albums.filter((a) => a.artistId !== artistId);
    setArtists((prev) => prev.filter((a) => a.id !== artistId));
    setAlbums((prev) => prev.filter((a) => a.artistId !== artistId));

    if (todayPick && todayAlbum?.artistId === artistId) {
      await ensureTodayPickFromPool(remainingAlbums, dailyPicks, { revealed: true });
    }
    showToast('Artist removed from crate.');
  };

  const handleClearDemoArtists = async () => {
    const demoIds = artists.filter((a) => a.source === 'demo').map((a) => a.id);
    if (demoIds.length === 0) return;
    for (const id of demoIds) {
      await deleteArtistAndAlbums(id);
    }
    const demoSet = new Set(demoIds);
    setArtists((prev) => prev.filter((a) => !demoSet.has(a.id)));
    setAlbums((prev) => prev.filter((a) => !demoSet.has(a.artistId)));
    showToast(`Removed ${demoIds.length} demo artist${demoIds.length === 1 ? '' : 's'}.`);
  };

  const handleClearAllArtists = async () => {
    await clearArtistsAndAlbums();
    setArtists([]);
    setAlbums([]);
    setDailyPicks([]);
    showToast('Crate cleared — your Spotify login and streaks are intact.');
  };

  const handleDeleteLog = async (logId: string) => {
    const target = listenLogs.find((l) => l.id === logId);
    await deleteListenLog(logId);
    const nextLogs = listenLogs.filter((l) => l.id !== logId);
    setListenLogs(nextLogs);

    // If no other log references this album, restore its status to 'unheard'
    if (target) {
      const stillLogged = nextLogs.some((l) => l.albumId === target.albumId);
      const targetAlbum = albumsById.get(target.albumId);
      if (!stillLogged && targetAlbum && targetAlbum.status === 'listened') {
        const restored: Album = { ...targetAlbum, status: 'unheard' };
        await putAlbum(restored);
        setAlbums((prev) => prev.map((a) => (a.id === restored.id ? restored : a)));
      }
    }

    if (target) {
      const matchingPick = dailyPicks.find((p) => p.date === target.date);
      const stillHasDateLog = nextLogs.some((l) => l.date === target.date);
      if (matchingPick && !stillHasDateLog && matchingPick.completedAt) {
        const updatedPick: DailyPick = { ...matchingPick, completedAt: undefined };
        await putDailyPick(updatedPick);
        setDailyPicks((prev) => prev.map((p) => (p.date === target.date ? updatedPick : p)));
      }
    }
    showToast('Journal entry deleted.');
  };

  const handleUpdateSettings = async (next: AppSettings) => {
    setSettings(next);
    await saveSettings(next);
  };

  const handleDisconnectSpotify = () => {
    disconnectSpotify();
    setSpotifyConnected(false);
    handleUpdateSettings({ ...settings, mode: 'demo' });
    showToast('Disconnected from Spotify.');
  };

  const handleSyncGemsPlaylist = async (): Promise<string> => {
    if (!spotifyConnected) {
      throw new Error('Connect Spotify first to create DailySpin Gems.');
    }

    let playlistId = settings.gemsPlaylistId?.trim() || '';
    let existingUris: Set<string> = new Set();

    if (playlistId) {
      const fetched = await getDailySpinGemsTrackUris(settings.spotifyClientId, playlistId);
      if (fetched === null) {
        // Playlist was deleted on Spotify — recreate cleanly
        playlistId = '';
      } else {
        existingUris = fetched;
      }
    }

    if (!playlistId) {
      const created = await ensureDailySpinGemsPlaylist(settings.spotifyClientId, undefined);
      playlistId = created.playlistId;
    }

    if (playlistId !== settings.gemsPlaylistId) {
      const nextSettings: AppSettings = { ...settings, gemsPlaylistId: playlistId };
      setSettings(nextSettings);
      await saveSettings(nextSettings);
    }

    // Backfill any standout tracks already logged in the journal (deduped against playlist)
    const seen = new Set<string>();
    const gemsToAdd: Array<{ name: string; artistName: string }> = [];
    for (const log of listenLogs) {
      const track = log.favoriteTrack?.trim();
      if (!track) continue;
      const key = `${track.toLowerCase()}::${log.artistName.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      gemsToAdd.push({ name: track, artistName: log.artistName });
    }

    let added = 0;
    for (const gem of gemsToAdd) {
      try {
        const res = await addTrackToDailySpinGems(
          settings.spotifyClientId,
          playlistId,
          gem,
          existingUris,
        );
        if (res.playlistId !== playlistId) {
          playlistId = res.playlistId;
          const nextSettings: AppSettings = { ...settings, gemsPlaylistId: playlistId };
          setSettings(nextSettings);
          await saveSettings(nextSettings);
        }
        if (res.added) added += 1;
      } catch {
        // skip unmatched track and keep going
      }
    }

    const msg =
      added > 0
        ? `DailySpin Gems synced (${added} new ${added === 1 ? 'track' : 'tracks'} added)!`
        : existingUris.size > 0
          ? 'DailySpin Gems is already up to date!'
          : 'DailySpin Gems playlist created in your Spotify library!';
    showToast(msg);
    return msg;
  };

  const handleExportBackup = () => {
    const json = serializeBackup({ settings, artists, albums, dailyPicks, listenLogs });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dailyspin-backup-${todayKey}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported!');
  };

  const handleImportBackup = async (jsonText: string) => {
    const payload = parseBackup(jsonText);
    await restoreBackup(payload);
    await hydrateFromDb();
  };

  const handleResetAll = async () => {
    await clearAllData();
    await hydrateFromDb();
  };

  if (booting) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#09080c] text-[#7c766e]">
        <span className="font-brand text-2xl font-extrabold">
          <span className="text-[#f5f2eb]">Daily</span>
          <span className="bg-gradient-to-r from-[#f49a7c] via-[#eb6b47] to-[#e8a838] bg-clip-text text-transparent">
            Spin
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className="analog-grain min-h-dvh overflow-x-clip bg-[#09080c] text-[#f5f2eb]">
      <TopBar
        todayKey={todayKey}
        streak={streak}
        mode={settings.mode}
        spotifyConnected={spotifyConnected}
        onOpenStreaks={() => setActiveTab('history')}
      />

      <main className="safe-pb">
        {activeTab === 'today' && (
          <TodayPage
            todayKey={todayKey}
            pick={todayPick}
            album={todayAlbum}
            todayLogs={todayLogs}
            yesterdayUnfinished={yesterdayUnfinished}
            settings={settings}
            streak={streak}
            artistCount={artists.length}
            loadingTracks={loadingTracks}
            onReveal={handleReveal}
            onReroll={handleReroll}
            onAlreadyHeard={handleAlreadyHeard}
            onSkip={handleSkip}
            onOpenLogModal={() => {
              if (todayAlbum) {
                setReviewTarget({ albumId: todayAlbum.id, pickDate: todayKey });
              }
            }}
            onReviewUnfinished={handleOpenRetroReview}
            onToggleTrackCheck={handleToggleTrackCheck}
            onBonusSpin={handleBonusSpin}
            onChangeLengthFilter={handleChangeLengthFilter}
            onResumeVacation={() =>
              handleUpdateSettings({ ...settings, vacationActive: false })
            }
            onGoToArtists={() => setActiveTab('artists')}
            onOpenStreaks={() => setActiveTab('history')}
          />
        )}

        {activeTab === 'artists' && (
          <ArtistsPage
            artists={artists}
            albums={albums}
            settings={settings}
            spotifyConnected={spotifyConnected}
            onAddArtist={handleAddArtist}
            onRemoveArtist={handleRemoveArtist}
            onSyncArtist={handleSyncArtist}
            onClearDemoArtists={handleClearDemoArtists}
            onClearAllArtists={handleClearAllArtists}
            onGoToSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'history' && (
          <HistoryPage
            streak={streak}
            logs={listenLogs}
            unfinishedSpins={unfinishedSpins}
            todayKey={todayKey}
            onDeleteLog={handleDeleteLog}
            onReviewUnfinished={handleOpenRetroReview}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsPage
            settings={settings}
            spotifyConnected={spotifyConnected}
            cloudStatus={cloudStatus}
            cloudMessage={cloudMessage}
            lastCloudSyncAt={lastCloudSyncAt}
            onCloudSyncNow={() => runBidirectionalSync({ showFeedback: true })}
            onSyncGemsPlaylist={handleSyncGemsPlaylist}
            onUpdateSettings={handleUpdateSettings}
            onDisconnectSpotify={handleDisconnectSpotify}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onResetAll={handleResetAll}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onSelect={setActiveTab}
        artistCount={artists.length}
      />

      {reviewTarget && reviewAlbum && (
        <CompleteListenModal
          key={`${reviewTarget.albumId}-${reviewTarget.pickDate}`}
          album={reviewAlbum}
          pickDate={reviewTarget.pickDate}
          todayKey={todayKey}
          spotifyConnected={spotifyConnected}
          defaultSaveToGems={settings.autoSaveGems}
          onClose={() => setReviewTarget(null)}
          onSave={handleSaveListen}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-24 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 rounded-full border border-white/[0.12] bg-[#181720]/95 px-4 py-2.5 text-center text-xs font-medium text-[#f5f2eb] shadow-2xl backdrop-blur-xl"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
