import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Disc3,
  ExternalLink,
  FastForward,
  Pause,
  Play,
  RefreshCw,
  Snowflake,
  Sparkles,
  Star,
} from 'lucide-react';
import { extractAlbumPalette, type AlbumPalette } from '../lib/colorExtractor';
import {
  addDays,
  extractYear,
  formatDurationMs,
  formatTrackDuration,
  parseLocalDateKey,
} from '../lib/dates';
import {
  fetchAlbumPreviews,
  fetchLinerNotes,
  type AlbumPreviews,
  type LinerNotes,
} from '../lib/enrichmentApi';
import { capitalizeGenre, normalizeAlbumTitle } from '../lib/recommender';
import type {
  Album,
  AppSettings,
  DailyPick,
  LengthFilter,
  ListenLog,
  StreakState,
  UnfinishedSpin,
} from '../types/models';

const EMPTY_PREVIEWS: AlbumPreviews = { byTitle: {}, byId: {} };

function normalizePreviewKey(title: string): string {
  return normalizeAlbumTitle(title.replace(/[’‘`]/g, "'").replace(/[“”]/g, '"'));
}

interface TodayPageProps {
  todayKey: string;
  pick: DailyPick | null;
  album: Album | null;
  todayLogs: ListenLog[];
  yesterdayUnfinished?: UnfinishedSpin | null;
  settings: AppSettings;
  streak: StreakState;
  artistCount: number;
  loadingTracks: boolean;
  onReveal: () => void;
  onReroll: () => void;
  onAlreadyHeard: () => void;
  onSkip: () => void;
  onOpenLogModal: () => void;
  onReviewUnfinished?: (spin: UnfinishedSpin) => void;
  onToggleTrackCheck: (trackId: string) => void;
  onBonusSpin: () => void;
  onChangeLengthFilter: (filter: LengthFilter) => void;
  onResumeVacation: () => void;
  onGoToArtists: () => void;
  onOpenStreaks: () => void;
}

const DEFAULT_PALETTE: AlbumPalette = {
  primary: '235, 107, 71',
  secondary: '232, 168, 56',
  accentHex: '#eb6b47',
};

export function TodayPage({
  todayKey,
  pick,
  album,
  todayLogs,
  yesterdayUnfinished,
  settings,
  streak,
  artistCount,
  loadingTracks,
  onReveal,
  onReroll,
  onAlreadyHeard,
  onSkip,
  onOpenLogModal,
  onReviewUnfinished,
  onToggleTrackCheck,
  onBonusSpin,
  onChangeLengthFilter,
  onResumeVacation,
  onGoToArtists,
  onOpenStreaks,
}: TodayPageProps) {
  const [isSpinning, setIsSpinning] = useState(false);
  const [subTab, setSubTab] = useState<'tracklist' | 'notes'>('tracklist');
  const [palette, setPalette] = useState<AlbumPalette>(DEFAULT_PALETTE);
  const [linerNotes, setLinerNotes] = useState<LinerNotes | null>(null);
  const [previews, setPreviews] = useState<AlbumPreviews>(EMPTY_PREVIEWS);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewReqIdRef = useRef(0);

  useEffect(() => {
    if (!album) return;
    let cancelled = false;
    extractAlbumPalette(album.imageUrl, album.accentColor ?? '235, 107, 71').then((res) => {
      if (!cancelled) setPalette(res);
    });
    return () => {
      cancelled = true;
    };
  }, [album]);

  // Reset sub-tab to Tracklist and stop preview audio cleanly when switching albums or unmounting
  useEffect(() => {
    setSubTab('tracklist');
    return () => {
      previewReqIdRef.current += 1;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      setPlayingTrackId(null);
    };
  }, [album?.id]);

  // Lazy-fetch Wikipedia Liner Notes & fresh Deezer 30-second track previews once revealed
  useEffect(() => {
    if (!album || !pick?.revealed) {
      setLinerNotes(null);
      setPreviews(EMPTY_PREVIEWS);
      return;
    }
    let cancelled = false;
    setLinerNotes(null);
    setPreviews(EMPTY_PREVIEWS);

    fetchLinerNotes(album.name, album.artistName).then((notes) => {
      if (!cancelled) setLinerNotes(notes);
    });
    fetchAlbumPreviews(album.name, album.artistName, album.id).then((fresh) => {
      if (!cancelled) setPreviews(fresh);
    });

    return () => {
      cancelled = true;
    };
  }, [album?.id, album?.name, album?.artistName, pick?.revealed]);

  const playPreviewUrl = (
    trackId: string,
    trackName: string,
    previewUrl: string,
    allowRefresh: boolean,
    reqId: number,
  ) => {
    if (previewReqIdRef.current !== reqId) return;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(previewUrl);
    const handleFailure = () => {
      if (previewReqIdRef.current !== reqId) return;
      if (allowRefresh && album) {
        // Deezer signed preview URLs expire after ~15m; fetch fresh URLs once and retry
        void fetchAlbumPreviews(album.name, album.artistName, album.id).then((fresh) => {
          if (previewReqIdRef.current !== reqId) return;
          setPreviews(fresh);
          const refreshedUrl =
            fresh.byId[trackId] ?? fresh.byTitle[normalizePreviewKey(trackName)];
          if (refreshedUrl && refreshedUrl !== previewUrl) {
            playPreviewUrl(trackId, trackName, refreshedUrl, false, reqId);
          } else {
            setPlayingTrackId(null);
          }
        });
      } else {
        setPlayingTrackId(null);
      }
    };

    audio.onended = () => {
      if (previewReqIdRef.current === reqId) setPlayingTrackId(null);
    };
    audio.onerror = handleFailure;
    audioRef.current = audio;
    setPlayingTrackId(trackId);
    void audio.play().catch(handleFailure);
  };

  const handleTogglePreview = (trackId: string, trackName: string, previewUrl: string) => {
    previewReqIdRef.current += 1;
    const reqId = previewReqIdRef.current;
    if (playingTrackId === trackId && audioRef.current) {
      audioRef.current.pause();
      setPlayingTrackId(null);
      return;
    }
    playPreviewUrl(trackId, trackName, previewUrl, true, reqId);
  };

  // 7-day pattern-completion rhythm strip
  const weekStrip = useMemo(() => {
    const listenedSet = new Set(streak.listenedDates);
    const frozenSet = new Set(streak.frozenDates);
    const pausedSet = new Set(streak.pausedDates ?? []);
    return Array.from({ length: 7 }, (_, idx) => {
      const dateKey = addDays(todayKey, idx - 6);
      const d = parseLocalDateKey(dateKey);
      return {
        dateKey,
        dayLetter: d.toLocaleDateString(undefined, { weekday: 'narrow' }),
        isToday: dateKey === todayKey,
        listened: listenedSet.has(dateKey),
        frozen: frozenSet.has(dateKey),
        paused: pausedSet.has(dateKey),
      };
    });
  }, [streak.listenedDates, streak.frozenDates, streak.pausedDates, todayKey]);

  const handleSpinReveal = () => {
    if (isSpinning) return;
    setIsSpinning(true);
    window.setTimeout(() => {
      setIsSpinning(false);
      onReveal();
    }, 680);
  };

  if (artistCount === 0) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-6 pt-20 text-center">
        <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03]">
          <Disc3 className="h-9 w-9 text-[#eb6b47]" />
        </div>
        <h1 className="font-display text-3xl italic text-[#f5f2eb]">Build your crate</h1>
        <p className="mt-2 max-w-xs text-sm text-[#7c766e]">
          Add artists you want to explore and DailySpin will press a fresh album onto your turntable every day.
        </p>
        <button
          type="button"
          onClick={onGoToArtists}
          className="mt-7 rounded-full bg-[#f5f2eb] px-7 py-3 text-sm font-semibold text-[#09080c] transition hover:bg-white active:scale-[0.98]"
        >
          Add Artists
        </button>
      </div>
    );
  }

  if (!pick || !album) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-6 pt-20 text-center">
        <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full border border-[#4ade80]/30 bg-[#4ade80]/10">
          <CheckCircle2 className="h-9 w-9 text-[#4ade80]" />
        </div>
        <h1 className="font-display text-3xl italic text-[#f5f2eb]">You cleared the crate!</h1>
        <p className="mt-2 max-w-xs text-sm text-[#7c766e]">
          You&apos;ve listened to or skipped every studio album from your current roster. Add more artists to keep discovering.
        </p>
        <button
          type="button"
          onClick={onGoToArtists}
          className="mt-7 rounded-full border border-white/[0.14] bg-white/[0.05] px-7 py-3 text-sm font-semibold text-[#f5f2eb] transition hover:bg-white/[0.10]"
        >
          Add More Artists
        </button>
      </div>
    );
  }

  const rerollsRemaining = Math.max(0, settings.maxDailyRerolls - pick.rerollsUsed);
  const currentLog = todayLogs.find((l) => l.albumId === album.id);
  const checkedSet = new Set(album.checkedTrackIds ?? []);
  const primaryGenre = album.genres[0] ? capitalizeGenre(album.genres[0]) : 'Studio Album';
  const catalogCode = `DS-${todayKey.slice(5).replace('-', '')}`;
  const isShortOnly = settings.lengthFilter === 'short';
  const hasNotes = Boolean(linerNotes?.extract || linerNotes?.themes);
  const safeSpotifyUrl = album.spotifyUrl.replace(/(\/search\/[^/]+)\/albums$/, '$1');

  const toggleShortFilter = () => {
    onChangeLengthFilter(isShortOnly ? 'any' : 'short');
  };

  const weekStripSection = (
    <section className="mt-8 border-t border-white/[0.08] pt-5">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <p className="font-meta text-[11px] font-medium uppercase tracking-[0.14em] text-[#7c766e]">
            7-Day Rhythm
          </p>
          <p className="mt-0.5 text-xs text-[#c7c0b6]">
            {streak.listenedToday
              ? `${streak.currentStreak}-day ritual intact`
              : streak.atRiskToday
                ? `Spin today to keep ${streak.currentStreak}-day streak`
                : 'Start your listening streak'}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenStreaks}
          className="text-xs font-medium text-[#e8a838] transition hover:opacity-80"
        >
          Journal →
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {weekStrip.map((day) => (
          <div key={day.dateKey} className="flex flex-col items-center gap-1.5">
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold transition ${
                day.listened
                  ? 'bg-[#eb6b47] text-[#fcfbf7]'
                  : day.frozen
                    ? 'border border-[#5eead4]/35 bg-[#5eead4]/15 text-[#5eead4]'
                    : day.paused
                      ? 'border border-[#818cf8]/35 bg-[#818cf8]/20 text-[#c7d2fe]'
                      : day.isToday
                        ? 'border border-[#eb6b47] bg-white/[0.05] text-[#f5f2eb]'
                        : 'bg-white/[0.04] text-[#7c766e]'
              }`}
            >
              {day.listened ? (
                <Check className="h-3.5 w-3.5 stroke-[2.8]" />
              ) : day.frozen ? (
                <Snowflake className="h-3 w-3" />
              ) : day.paused ? (
                <span className="font-meta text-[9px] font-bold">II</span>
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-current opacity-55" />
              )}
            </span>
            <span
              className={`font-meta text-[11px] ${
                day.isToday ? 'font-semibold text-[#f5f2eb]' : 'text-[#7c766e]'
              }`}
            >
              {day.dayLetter}
            </span>
          </div>
        ))}
      </div>

      {yesterdayUnfinished && onReviewUnfinished && (
        <div className="mt-5 flex items-center gap-3 border-t border-white/[0.08] pt-4">
          {yesterdayUnfinished.album.imageUrl ? (
            <img
              src={yesterdayUnfinished.album.imageUrl}
              alt={yesterdayUnfinished.album.name}
              className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-white/[0.10]"
            />
          ) : (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.05]">
              <Disc3 className="h-5 w-5 text-[#7c766e]" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="font-meta text-[10px] font-medium uppercase tracking-[0.14em] text-[#e8a838]">
                Unfinished from Yesterday
              </p>
              {yesterdayUnfinished.isBonus && (
                <span className="font-meta rounded-full bg-[#e8a838]/15 px-1.5 py-0.5 text-[9px] font-medium text-[#e8a838]">
                  Bonus
                </span>
              )}
            </div>
            <p className="font-display mt-0.5 truncate text-base leading-tight text-[#f5f2eb]">
              {yesterdayUnfinished.album.name}
            </p>
            <p className="truncate text-xs text-[#7c766e]">
              {yesterdayUnfinished.album.artistName}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onReviewUnfinished(yesterdayUnfinished)}
            className="shrink-0 rounded-full border border-[#eb6b47]/50 bg-[#eb6b47]/15 px-3.5 py-1.5 text-xs font-semibold text-[#f5a68e] transition hover:bg-[#eb6b47]/25 active:scale-[0.98]"
          >
            Review
          </button>
        </div>
      )}
    </section>
  );

  return (
    <div className="relative mx-auto max-w-md overflow-x-clip px-5 pt-3">
      {/* Multi-Stop 3-Color Atmospheric Ambient Wash */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 z-0 mx-auto h-[540px] max-w-md transition-all duration-1000 animate-ambient-glow"
        style={{
          background: pick.revealed
            ? `radial-gradient(ellipse 88% 64% at 24% 16%, rgba(${palette.primary}, 0.34) 0%, transparent 68%), radial-gradient(ellipse 76% 58% at 82% 24%, rgba(${palette.secondary}, 0.24) 0%, transparent 66%), linear-gradient(180deg, rgba(${palette.primary}, 0.12) 0%, rgba(9, 8, 12, 0) 92%)`
            : 'radial-gradient(ellipse 85% 65% at 50% 18%, rgba(235, 107, 71, 0.20) 0%, transparent 72%)',
        }}
      />

      <div className="relative z-10">
        {/* Vacation Mode Banner */}
        {settings.vacationActive && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[#818cf8]/30 bg-[#818cf8]/15 px-3.5 py-2.5 text-xs text-[#e0e7ff]">
            <span>Vacation Mode is on — your streak is paused safely.</span>
            <button
              type="button"
              onClick={onResumeVacation}
              className="shrink-0 rounded-full bg-[#818cf8] px-3 py-1 text-[11px] font-semibold text-[#09080c]"
            >
              Resume
            </button>
          </div>
        )}

        {/* SPOILER-FREE FRAMELESS MYSTERY JACKET */}
        {!pick.revealed ? (
          <div className="animate-sleeve-pop flex flex-col items-center pt-1">
            {/* Catalog Stamp + Inline <40m Toggle */}
            <div className="mb-5 flex w-full items-center justify-between gap-2">
              <span className="font-meta text-[11px] font-medium uppercase tracking-[0.15em] text-[#7c766e]">
                {catalogCode} · 33⅓ RPM
              </span>
              <button
                type="button"
                onClick={toggleShortFilter}
                className={`font-meta rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  isShortOnly
                    ? 'border-[#eb6b47]/60 bg-[#eb6b47]/15 text-[#f5a68e]'
                    : 'border-white/[0.12] bg-white/[0.03] text-[#c7c0b6] hover:text-[#f5f2eb]'
                }`}
              >
                {isShortOnly ? '✓ Short <40m' : '<40m only'}
              </button>
            </div>

            {/* Tactile Mystery Jacket + Peeking Vinyl */}
            <div className="relative flex w-full items-center justify-center overflow-x-clip py-2">
              <div
                className={`vinyl-grooves absolute right-2 h-[212px] w-[212px] rounded-full border border-white/[0.08] shadow-2xl transition-all duration-700 ${
                  isSpinning
                    ? 'translate-x-8 scale-105 animate-vinyl-fast'
                    : 'animate-vinyl-slow'
                }`}
              >
                <div className="absolute inset-0 m-auto h-[66px] w-[66px] rounded-full bg-[#eb6b47]" />
                <div className="absolute inset-0 m-auto h-3 w-3 rounded-full bg-[#09080c]" />
              </div>

              <button
                type="button"
                onClick={handleSpinReveal}
                className={`sleeve-shadow group relative z-10 mr-9 flex h-[238px] w-[238px] flex-col justify-between rounded-2xl bg-gradient-to-br from-[#25211e] via-[#171513] to-[#111014] p-5 text-left transition duration-300 hover:scale-[1.01] active:scale-[0.98] ${
                  isSpinning ? 'scale-95 opacity-85' : ''
                }`}
              >
                <div className="font-meta flex items-center justify-between text-[11px] uppercase tracking-[0.16em] text-[#9a9288]">
                  <span>Side A</span>
                  <span>Stereo</span>
                </div>
                <div className="my-auto flex flex-col items-center text-center">
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-[#eb6b47] transition group-hover:scale-105">
                    <Disc3 className={`h-5 w-5 ${isSpinning ? 'animate-spin' : ''}`} />
                  </div>
                  <span className="font-display text-2xl italic text-[#f5f2eb]">
                    Today&apos;s Pressing
                  </span>
                </div>
                <div className="font-meta text-center text-[11px] uppercase tracking-[0.14em] text-[#8a8277]">
                  Tap jacket to reveal
                </div>
              </button>
            </div>

            {/* Single Deduplicated Hairline Clue Ledger */}
            <div className="mt-6 grid w-full grid-cols-3 border-y border-white/[0.08] py-3 text-center">
              <div className="px-2">
                <p className="font-meta text-[11px] uppercase tracking-[0.12em] text-[#7c766e]">
                  Genre
                </p>
                <p className="mt-1 truncate text-xs font-semibold text-[#eb6b47]">
                  {primaryGenre}
                </p>
              </div>
              <div className="border-x border-white/[0.08] px-2">
                <p className="font-meta text-[11px] uppercase tracking-[0.12em] text-[#7c766e]">
                  Pressed
                </p>
                <p className="font-meta mt-1 text-xs font-semibold text-[#f5f2eb]">
                  {extractYear(album.releaseDate)}
                </p>
              </div>
              <div className="px-2">
                <p className="font-meta text-[11px] uppercase tracking-[0.12em] text-[#7c766e]">
                  Runtime
                </p>
                <p className="font-meta mt-1 text-xs font-semibold text-[#f5f2eb]">
                  {album.durationMs > 0
                    ? formatDurationMs(album.durationMs)
                    : `${album.totalTracks} ${album.totalTracks === 1 ? 'track' : 'tracks'}`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSpinReveal}
              disabled={isSpinning}
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-[#eb6b47] py-3.5 text-sm font-semibold text-[#fcfbf7] shadow-lg shadow-[#eb6b47]/20 transition hover:brightness-105 active:scale-[0.98] disabled:opacity-70"
            >
              <Disc3 className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
              {isSpinning ? 'Dropping the needle…' : 'Drop the Needle'}
            </button>

            <div className="w-full">{weekStripSection}</div>
          </div>
        ) : (
          /* REVEALED FRAMELESS ATMOSPHERIC ALBUM STAGE */
          <div className="animate-sleeve-pop pt-1">
            {/* Top Tag Row: Pick Reason Pill + Inline <40m Toggle */}
            <div className="mb-4 flex items-center justify-between gap-2">
              <span
                className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.05] px-3 py-1 text-[11px] font-medium backdrop-blur-md"
                style={{ color: palette.accentHex }}
              >
                <Sparkles className="h-3 w-3 shrink-0" />
                <span className="truncate">{pick.reason}</span>
              </span>
              {!currentLog ? (
                <button
                  type="button"
                  onClick={toggleShortFilter}
                  className="font-meta shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition"
                  style={{
                    borderColor: isShortOnly ? palette.accentHex : 'rgba(255,255,255,0.14)',
                    color: isShortOnly ? palette.accentHex : '#7c766e',
                    backgroundColor: isShortOnly ? `rgba(${palette.primary}, 0.14)` : 'transparent',
                  }}
                >
                  {isShortOnly ? '✓ <40m' : '<40m'}
                </button>
              ) : (
                <span className="font-meta shrink-0 text-[11px] font-semibold text-[#4ade80]">
                  Logged ✓
                </span>
              )}
            </div>

            {/* Frameless Cover Art + Peeking Spinning Vinyl */}
            <div className="relative flex items-center justify-center overflow-x-clip py-1">
              <div className="vinyl-grooves animate-vinyl-slow absolute right-2 h-[212px] w-[212px] rounded-full border border-white/[0.08] shadow-2xl">
                <div
                  className="absolute inset-0 m-auto h-[68px] w-[68px] rounded-full transition-colors duration-700"
                  style={{ backgroundColor: palette.accentHex }}
                />
                <div className="absolute inset-0 m-auto h-3 w-3 rounded-full bg-[#09080c]" />
              </div>

              <div className="sleeve-shadow relative z-10 mr-9 aspect-square w-[240px] max-w-[78%] overflow-hidden rounded-2xl bg-[#131218]">
                {album.imageUrl ? (
                  <img
                    src={album.imageUrl}
                    alt={`${album.name} by ${album.artistName}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="vinyl-grooves flex h-full w-full items-center justify-center">
                    <Disc3 className="h-14 w-14 text-[#7c766e]" />
                  </div>
                )}
              </div>
            </div>

            {/* Editorial Title, Artist, Genre Tags & Metadata */}
            <div className="mt-6">
              <h1 className="font-display text-[32px] leading-[1.06] font-normal text-[#f5f2eb]">
                {album.name}
              </h1>
              <div className="mt-1.5 flex items-baseline justify-between gap-3">
                <p className="truncate text-[15px] font-medium text-[#c7c0b6]">
                  {album.artistName}
                </p>
                <span className="font-meta shrink-0 text-xs text-[#7c766e]">
                  {extractYear(album.releaseDate)} ·{' '}
                  {album.tracks.length || album.totalTracks}{' '}
                  {(album.tracks.length || album.totalTracks) === 1 ? 'track' : 'tracks'}
                  {album.durationMs > 0 ? ` · ${formatDurationMs(album.durationMs)}` : ''}
                </span>
              </div>
            </div>

            {/* Completed State OR Primary CTA Pair + Quiet Hairline Utility Bar */}
            {currentLog ? (
              <div className="mt-5 rounded-2xl border border-white/[0.10] bg-[#131218]/90 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-meta text-[11px] font-semibold uppercase tracking-[0.12em] text-[#4ade80]">
                    Ritual Complete
                  </span>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${
                          s <= currentLog.rating
                            ? 'fill-[#e8a838] text-[#e8a838]'
                            : 'text-white/15'
                        }`}
                      />
                    ))}
                  </div>
                </div>
                {currentLog.favoriteTrack && (
                  <p className="mt-2 text-xs text-[#f5f2eb]">
                    <span className="text-[#7c766e]">Standout:</span> {currentLog.favoriteTrack}
                  </p>
                )}
                {currentLog.notes && (
                  <p className="mt-1 text-xs italic text-[#c7c0b6]">
                    &ldquo;{currentLog.notes}&rdquo;
                  </p>
                )}

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <a
                    href={safeSpotifyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-1.5 rounded-full border border-white/[0.14] py-2.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/[0.06]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open in Spotify
                  </a>
                  <button
                    type="button"
                    onClick={onBonusSpin}
                    className="flex items-center justify-center gap-1.5 rounded-full bg-[#f5f2eb] py-2.5 text-xs font-semibold text-[#09080c] transition hover:bg-white"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Bonus Spin
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-5 grid grid-cols-2 gap-2.5">
                  <a
                    href={safeSpotifyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-center gap-2 rounded-full bg-[#1DB954] py-3 text-sm font-semibold text-[#09080c] shadow-lg shadow-[#1DB954]/20 transition hover:brightness-105 active:scale-[0.98]"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0" />
                    Listen Now
                  </a>
                  <button
                    type="button"
                    onClick={onOpenLogModal}
                    className="flex items-center justify-center gap-2 rounded-full border py-3 text-sm font-medium text-[#f5f2eb] transition hover:brightness-110 active:scale-[0.98]"
                    style={{
                      backgroundColor: `rgba(${palette.primary}, 0.24)`,
                      borderColor: `rgba(${palette.primary}, 0.55)`,
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Complete Spin
                  </button>
                </div>

                {/* Larger Stacked Secondary Bar with Pronounced Colored Icons */}
                <div className="mt-4 grid grid-cols-3 border-y border-white/[0.08] text-center">
                  <button
                    type="button"
                    onClick={onReroll}
                    disabled={rerollsRemaining <= 0}
                    className="flex flex-col items-center justify-center gap-1.5 py-3 text-xs font-medium text-[#c7c0b6] transition hover:bg-white/[0.03] hover:text-[#f5f2eb] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <RefreshCw className="h-[18px] w-[18px] text-[#e8a838]" />
                    <span>Reroll ({rerollsRemaining})</span>
                  </button>
                  <button
                    type="button"
                    onClick={onAlreadyHeard}
                    className="flex flex-col items-center justify-center gap-1.5 border-x border-white/[0.08] py-3 text-xs font-medium text-[#c7c0b6] transition hover:bg-white/[0.03] hover:text-[#f5f2eb]"
                  >
                    <Check className="h-[18px] w-[18px] stroke-[2.3] text-[#4ade80]" />
                    <span>Heard</span>
                  </button>
                  <button
                    type="button"
                    onClick={onSkip}
                    className="flex flex-col items-center justify-center gap-1.5 py-3 text-xs font-medium text-[#c7c0b6] transition hover:bg-white/[0.03] hover:text-[#f5f2eb]"
                  >
                    <FastForward className="h-[18px] w-[18px] text-[#6a97ff]" />
                    <span>Skip</span>
                  </button>
                </div>
              </>
            )}

            {/* Below-the-Fold Underline Tabs: Tracklist | Liner Notes */}
            <section className="mt-6">
              <div className="flex items-center gap-6 border-b border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setSubTab('tracklist')}
                  className={`relative pb-2.5 text-xs font-medium tracking-wide transition ${
                    subTab === 'tracklist'
                      ? 'text-[#f5f2eb]'
                      : 'text-[#7c766e] hover:text-[#c7c0b6]'
                  }`}
                >
                  Tracklist
                  <span className="font-meta ml-1.5 text-[11px] text-[#7c766e]">
                    {checkedSet.size}/{album.tracks.length || album.totalTracks}
                  </span>
                  {subTab === 'tracklist' && (
                    <span
                      className="absolute inset-x-0 bottom-0 h-[2px] rounded-full"
                      style={{ backgroundColor: palette.accentHex }}
                    />
                  )}
                </button>

                {hasNotes && (
                  <button
                    type="button"
                    onClick={() => setSubTab('notes')}
                    className={`relative pb-2.5 text-xs font-medium tracking-wide transition ${
                      subTab === 'notes'
                        ? 'text-[#f5f2eb]'
                        : 'text-[#7c766e] hover:text-[#c7c0b6]'
                    }`}
                  >
                    Liner Notes
                    {subTab === 'notes' && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-[2px] rounded-full"
                        style={{ backgroundColor: palette.accentHex }}
                      />
                    )}
                  </button>
                )}
              </div>

              {subTab === 'tracklist' || !hasNotes ? (
                <div className="mt-1">
                  {loadingTracks ? (
                    <p className="py-6 text-center text-xs text-[#7c766e]">
                      Loading tracks…
                    </p>
                  ) : album.tracks.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#7c766e]">
                      Tracklist unavailable offline. Open in Spotify to listen.
                    </p>
                  ) : (
                    <ul className="divide-y divide-white/[0.07]">
                      {album.tracks.map((track) => {
                        const checked = checkedSet.has(track.id);
                        const previewUrl =
                          previews.byId[track.id] ??
                          previews.byTitle[normalizePreviewKey(track.name)];
                        const isPlaying = playingTrackId === track.id;
                        return (
                          <li key={track.id} className="flex items-center gap-2.5 py-2.5">
                            <button
                              type="button"
                              onClick={() => onToggleTrackCheck(track.id)}
                              className="group flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <span
                                className="font-meta flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold transition"
                                style={{
                                  borderColor: checked
                                    ? palette.accentHex
                                    : 'rgba(255,255,255,0.16)',
                                  backgroundColor: checked ? palette.accentHex : 'transparent',
                                  color: checked ? '#09080c' : '#7c766e',
                                }}
                              >
                                {checked ? (
                                  <Check className="h-3 w-3 stroke-[3]" />
                                ) : (
                                  track.trackNumber
                                )}
                              </span>
                              <span
                                className={`flex-1 truncate text-sm transition ${
                                  checked ? 'text-[#7c766e] line-through' : 'text-[#f5f2eb]'
                                }`}
                              >
                                {track.name}
                              </span>
                              <span className="font-meta text-xs text-[#7c766e]">
                                {formatTrackDuration(track.durationMs)}
                              </span>
                            </button>

                            {previewUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleTogglePreview(track.id, track.name, previewUrl)
                                }
                                aria-label={
                                  isPlaying ? `Pause ${track.name}` : `Preview ${track.name}`
                                }
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition"
                                style={{
                                  borderColor: isPlaying
                                    ? palette.accentHex
                                    : 'rgba(255,255,255,0.14)',
                                  backgroundColor: isPlaying ? palette.accentHex : 'transparent',
                                  color: isPlaying ? '#09080c' : '#c7c0b6',
                                }}
                              >
                                {isPlaying ? (
                                  <Pause className="h-3 w-3 fill-current" />
                                ) : (
                                  <Play className="h-3 w-3 translate-x-[1px] fill-current" />
                                )}
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : (
                <div className="mt-4 min-w-0 space-y-5 break-words text-sm leading-relaxed text-[#c7c0b6]">
                  {linerNotes?.extract && (
                    <div className="min-w-0 border-l-2 border-[#eb6b47] pl-3.5">
                      <p className="font-meta mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#eb6b47]">
                        <BookOpen className="h-3.5 w-3.5 shrink-0" />
                        <span>Liner Notes</span>
                      </p>
                      <p className="break-words">{linerNotes.extract}</p>
                    </div>
                  )}
                  {linerNotes?.themes && (
                    <div className="min-w-0 border-l-2 border-[#6a97ff] pl-3.5">
                      <p className="font-meta mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6a97ff]">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" />
                        <span>Themes &amp; Meaning</span>
                      </p>
                      <p className="break-words">{linerNotes.themes}</p>
                    </div>
                  )}
                  {linerNotes?.pageUrl && (
                    <a
                      href={linerNotes.pageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium underline underline-offset-4 transition hover:opacity-80"
                      style={{ color: palette.accentHex }}
                    >
                      Read more on Wikipedia <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </section>

            {weekStripSection}
          </div>
        )}
      </div>
    </div>
  );
}
