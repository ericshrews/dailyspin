import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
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
import { extractAmbientColor } from '../lib/colorExtractor';
import {
  addDays,
  extractYear,
  formatDurationMs,
  formatReadableDate,
  formatTrackDuration,
  parseLocalDateKey,
} from '../lib/dates';
import {
  fetchAlbumPreviews,
  fetchLinerNotes,
  type LinerNotes,
} from '../lib/enrichmentApi';
import { capitalizeGenre, normalizeAlbumTitle } from '../lib/recommender';
import type { Album, AppSettings, DailyPick, LengthFilter, ListenLog, StreakState } from '../types/models';

interface TodayPageProps {
  todayKey: string;
  pick: DailyPick | null;
  album: Album | null;
  todayLogs: ListenLog[];
  settings: AppSettings;
  streak: StreakState;
  artistCount: number;
  loadingTracks: boolean;
  onReveal: () => void;
  onReroll: () => void;
  onAlreadyHeard: () => void;
  onSkip: () => void;
  onOpenLogModal: () => void;
  onToggleTrackCheck: (trackId: string) => void;
  onBonusSpin: () => void;
  onChangeLengthFilter: (filter: LengthFilter) => void;
  onResumeVacation: () => void;
  onGoToArtists: () => void;
}

export function TodayPage({
  todayKey,
  pick,
  album,
  todayLogs,
  settings,
  streak,
  artistCount,
  loadingTracks,
  onReveal,
  onReroll,
  onAlreadyHeard,
  onSkip,
  onOpenLogModal,
  onToggleTrackCheck,
  onBonusSpin,
  onChangeLengthFilter,
  onResumeVacation,
  onGoToArtists,
}: TodayPageProps) {
  const [isSpinning, setIsSpinning] = useState(false);
  const [tracksExpanded, setTracksExpanded] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(true);
  const [themesExpanded, setThemesExpanded] = useState(true);
  const [ambientRgb, setAmbientRgb] = useState('217, 119, 6');
  const [linerNotes, setLinerNotes] = useState<LinerNotes | null>(null);
  const [previewsByTitle, setPreviewsByTitle] = useState<Record<string, string>>({});
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!album) return;
    let cancelled = false;
    extractAmbientColor(album.imageUrl, album.accentColor ?? '217, 119, 6').then((rgb) => {
      if (!cancelled) setAmbientRgb(rgb);
    });
    return () => {
      cancelled = true;
    };
  }, [album]);

  // Stop preview audio cleanly when switching albums or unmounting
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      setPlayingTrackId(null);
    };
  }, [album?.id]);

  // Lazy-fetch Wikipedia Liner Notes & Deezer 30-second track previews once revealed
  useEffect(() => {
    if (!album || !pick?.revealed) {
      setLinerNotes(null);
      setPreviewsByTitle({});
      return;
    }
    let cancelled = false;
    setLinerNotes(null);
    setPreviewsByTitle({});

    fetchLinerNotes(album.name, album.artistName).then((notes) => {
      if (!cancelled) setLinerNotes(notes);
    });
    fetchAlbumPreviews(album.name, album.artistName, album.id).then((previews) => {
      if (!cancelled) setPreviewsByTitle(previews);
    });

    return () => {
      cancelled = true;
    };
  }, [album?.id, album?.name, album?.artistName, pick?.revealed]);

  const handleTogglePreview = (trackId: string, previewUrl: string) => {
    if (playingTrackId === trackId && audioRef.current) {
      audioRef.current.pause();
      setPlayingTrackId(null);
      return;
    }
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(previewUrl);
    audio.onended = () => setPlayingTrackId(null);
    audio.onerror = () => setPlayingTrackId(null);
    audioRef.current = audio;
    setPlayingTrackId(trackId);
    void audio.play().catch(() => setPlayingTrackId(null));
  };

  // 7-day pattern-completion ribbon (Mobbin streak UX pattern)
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
    }, 760);
  };

  if (artistCount === 0) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-5 pt-16 text-center">
        <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-white/[0.04] ring-1 ring-white/10">
          <Disc3 className="h-10 w-10 text-amber-400" />
        </div>
        <h1 className="font-display text-3xl italic text-zinc-100">Build your crate</h1>
        <p className="mt-2 max-w-xs text-sm text-zinc-400">
          Add artists you want to explore and DailySpin will press a fresh album onto your turntable every day.
        </p>
        <button
          type="button"
          onClick={onGoToArtists}
          className="mt-6 rounded-2xl bg-gradient-to-r from-amber-300 to-orange-500 px-6 py-3 text-sm font-semibold text-zinc-950 shadow-lg shadow-amber-500/20"
        >
          Add Artists
        </button>
      </div>
    );
  }

  if (!pick || !album) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-5 pt-16 text-center">
        <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/10 ring-1 ring-emerald-500/30">
          <CheckCircle2 className="h-10 w-10 text-emerald-400" />
        </div>
        <h1 className="font-display text-3xl italic text-zinc-100">You cleared the crate!</h1>
        <p className="mt-2 max-w-xs text-sm text-zinc-400">
          You&apos;ve listened to or skipped every studio album from your current roster. Add more artists to keep discovering.
        </p>
        <button
          type="button"
          onClick={onGoToArtists}
          className="mt-6 rounded-2xl bg-white/10 px-6 py-3 text-sm font-semibold text-zinc-100 ring-1 ring-white/15"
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

  return (
    <div className="analog-grain relative mx-auto max-w-md px-4 pt-3">
      {/* Dynamic Ambient Vinyl Glow */}
      <div
        className="pointer-events-none fixed inset-x-0 top-10 z-0 mx-auto h-96 max-w-md rounded-full blur-3xl transition-colors duration-1000 animate-ambient-glow"
        style={{
          background: pick.revealed
            ? `radial-gradient(circle, rgba(${ambientRgb}, 0.36) 0%, rgba(10,9,13,0) 70%)`
            : 'radial-gradient(circle, rgba(245, 158, 11, 0.2) 0%, rgba(10,9,13,0) 70%)',
        }}
      />

      <div className="relative z-10 space-y-4">
        {/* 7-Day Pattern-Completion Weekly Ribbon (Mobbin Streak Pattern) */}
        <div className="flex items-center justify-between rounded-2xl border border-white/[0.07] bg-[#121118]/85 px-3.5 py-2.5 backdrop-blur-md">
          <div className="pr-3">
            <p className="font-mono-num text-[10px] uppercase tracking-[0.18em] text-zinc-500">
              {formatReadableDate(todayKey)}
            </p>
            <p className="text-xs font-semibold text-zinc-200">
              {streak.listenedToday
                ? `${streak.currentStreak}-day ritual intact`
                : streak.atRiskToday
                  ? `Keep ${streak.currentStreak}d streak alive`
                  : 'Start your streak'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {weekStrip.map((day) => (
              <div key={day.dateKey} className="flex flex-col items-center gap-1">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[10px] transition ${
                    day.listened
                      ? 'bg-gradient-to-br from-amber-300 to-orange-500 text-zinc-950 shadow-sm shadow-amber-500/30'
                      : day.frozen
                        ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40'
                        : day.paused
                          ? 'bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-400/40'
                          : day.isToday
                            ? 'bg-white/[0.08] text-amber-300 ring-1 ring-amber-400/60'
                            : 'bg-white/[0.04] text-zinc-600'
                  }`}
                >
                  {day.listened ? (
                    <Check className="h-3 w-3 stroke-[3]" />
                  ) : day.frozen ? (
                    <Snowflake className="h-3 w-3" />
                  ) : day.paused ? (
                    <span className="font-mono-num text-[9px] font-bold">II</span>
                  ) : (
                    <span className="h-1.5 w-1.5 rounded-full bg-current opacity-50" />
                  )}
                </span>
                <span
                  className={`font-mono-num text-[9px] ${
                    day.isToday ? 'font-bold text-amber-300' : 'text-zinc-500'
                  }`}
                >
                  {day.dayLetter}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Vacation Mode Banner */}
        {settings.vacationActive && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-400/30 bg-indigo-500/15 px-3.5 py-2.5 text-xs text-indigo-100">
            <span>Vacation Mode is on — your streak is paused safely.</span>
            <button
              type="button"
              onClick={onResumeVacation}
              className="shrink-0 rounded-full bg-indigo-400 px-3 py-1 text-[11px] font-bold text-zinc-950"
            >
              Resume
            </button>
          </div>
        )}

        {/* Busy-Day Length Filter Pill */}
        {!currentLog && (
          <div className="flex items-center justify-between px-1">
            <span className="font-mono-num text-[10px] uppercase tracking-[0.16em] text-zinc-500">
              Runtime Filter
            </span>
            <div className="flex items-center rounded-full bg-white/[0.05] p-0.5 text-[11px] ring-1 ring-white/10">
              <button
                type="button"
                onClick={() => onChangeLengthFilter('any')}
                className={`rounded-full px-2.5 py-1 font-medium transition ${
                  settings.lengthFilter === 'any'
                    ? 'bg-amber-400 font-semibold text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Any Length
              </button>
              <button
                type="button"
                onClick={() => onChangeLengthFilter('short')}
                className={`rounded-full px-2.5 py-1 font-medium transition ${
                  settings.lengthFilter === 'short'
                    ? 'bg-amber-400 font-semibold text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                Short &lt;40m
              </button>
            </div>
          </div>
        )}

        {/* SPOILER-FREE HINT & TACTILE VINYL REVEAL */}
        {!pick.revealed ? (
          <div className="overflow-hidden rounded-[2rem] border border-white/10 bg-[#13121a]/95 p-5 shadow-2xl">
            {/* Analog Catalog Header Strip */}
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-3 font-mono-num text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              <span>{catalogCode} • 33⅓ RPM</span>
              <span className="text-amber-300/90">Side A</span>
            </div>

            <div className="mt-4 text-center">
              <h1 className="font-display text-3xl italic text-zinc-50">Today&apos;s Pressing</h1>
              <p className="mt-1 text-xs text-zinc-400">
                Spoiler-free liner notes — tap the jacket to reveal
              </p>
            </div>

            {/* Mystery Vinyl Sleeve + Peeking Spinning Record */}
            <div className="relative mx-auto my-6 flex h-56 w-64 items-center justify-center">
              <div
                className={`vinyl-grooves absolute h-48 w-48 rounded-full border border-white/10 shadow-2xl transition-all duration-700 ${
                  isSpinning
                    ? 'translate-x-12 scale-105 animate-vinyl-fast'
                    : 'translate-x-8 animate-vinyl-slow'
                }`}
              >
                <div className="absolute inset-0 m-auto h-16 w-16 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-orange-600 shadow-inner" />
                <div className="absolute inset-0 m-auto h-3.5 w-3.5 rounded-full bg-[#0a090d]" />
              </div>

              <button
                type="button"
                onClick={handleSpinReveal}
                className={`sleeve-shadow group relative z-10 flex h-52 w-52 -translate-x-5 flex-col justify-between rounded-2xl bg-gradient-to-br from-[#211f2c] via-[#16151f] to-[#0f0e15] p-4 text-left transition duration-300 hover:border-amber-400/40 active:scale-95 ${
                  isSpinning ? 'scale-95 opacity-80' : ''
                }`}
              >
                <div className="flex items-center justify-between font-mono-num text-[9px] uppercase tracking-[0.2em] text-zinc-500">
                  <span>DailySpin</span>
                  <span>Stereo</span>
                </div>
                <div className="my-auto flex flex-col items-center text-center">
                  <div className="mb-2.5 flex h-12 w-12 items-center justify-center rounded-full bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/35 transition group-hover:scale-110">
                    <Disc3 className={`h-6 w-6 ${isSpinning ? 'animate-spin' : ''}`} />
                  </div>
                  <span className="font-display text-2xl italic text-zinc-100">Mystery Jacket</span>
                </div>
                <div className="flex items-center justify-between border-t border-white/[0.08] pt-2 font-mono-num text-[10px] text-zinc-400">
                  <span>{extractYear(album.releaseDate)}</span>
                  <span>
                    {album.durationMs > 0 ? formatDurationMs(album.durationMs) : `${album.totalTracks} tracks`}
                  </span>
                </div>
              </button>
            </div>

            {/* Editorial Liner-Notes Clue Bar */}
            <div className="grid grid-cols-3 divide-x divide-white/[0.08] rounded-2xl bg-black/35 py-3 text-center ring-1 ring-white/[0.06]">
              <div className="px-2">
                <p className="font-mono-num text-[9px] uppercase tracking-[0.16em] text-zinc-500">Genre</p>
                <p className="mt-1 truncate text-xs font-semibold text-amber-200">{primaryGenre}</p>
              </div>
              <div className="px-2">
                <p className="font-mono-num text-[9px] uppercase tracking-[0.16em] text-zinc-500">Pressed</p>
                <p className="font-mono-num mt-1 text-xs font-semibold text-zinc-100">
                  {extractYear(album.releaseDate)}
                </p>
              </div>
              <div className="px-2">
                <p className="font-mono-num text-[9px] uppercase tracking-[0.16em] text-zinc-500">Runtime</p>
                <p className="font-mono-num mt-1 text-xs font-semibold text-zinc-100">
                  {album.durationMs > 0 ? formatDurationMs(album.durationMs) : `${album.totalTracks} trk`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSpinReveal}
              disabled={isSpinning}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 py-3.5 text-sm font-bold text-zinc-950 shadow-xl shadow-amber-500/20 transition hover:brightness-105 active:scale-[0.98]"
            >
              <Disc3 className={`h-4 w-4 ${isSpinning ? 'animate-spin' : ''}`} />
              {isSpinning ? 'Dropping the needle…' : 'Drop the Needle & Reveal'}
            </button>
          </div>
        ) : (
          /* REVEALED EDITORIAL ALBUM STAGE */
          <div className="animate-sleeve-pop space-y-4">
            <div className="overflow-hidden rounded-[2rem] border border-white/10 bg-[#13121a]/92 p-4 shadow-2xl backdrop-blur-md">
              {/* Top Catalog & Runtime Strip */}
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 truncate rounded-full bg-white/[0.06] px-3 py-1 text-[11px] font-medium text-amber-200 ring-1 ring-white/10">
                  <Sparkles className="h-3 w-3 shrink-0 text-amber-400" />
                  <span className="truncate">{pick.reason}</span>
                </span>
                <span className="font-mono-num flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-zinc-400">
                  <Clock className="h-3.5 w-3.5" />
                  {album.durationMs > 0 ? formatDurationMs(album.durationMs) : `${album.totalTracks} tracks`}
                </span>
              </div>

              {/* Cover Art with Peeking Spinning Vinyl Disc */}
              <div className="relative mx-auto my-1 flex items-center justify-center py-1">
                <div className="vinyl-grooves animate-vinyl-slow absolute right-1 h-[78%] aspect-square rounded-full border border-white/10 opacity-90 shadow-2xl">
                  <div
                    className="absolute inset-0 m-auto h-[32%] w-[32%] rounded-full"
                    style={{ backgroundColor: `rgba(${ambientRgb}, 0.85)` }}
                  />
                  <div className="absolute inset-0 m-auto h-3 w-3 rounded-full bg-[#0a090d]" />
                </div>

                <div className="sleeve-shadow relative z-10 mr-8 aspect-square w-[84%] overflow-hidden rounded-2xl bg-zinc-900">
                  {album.imageUrl ? (
                    <img
                      src={album.imageUrl}
                      alt={`${album.name} by ${album.artistName}`}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="vinyl-grooves flex h-full w-full items-center justify-center">
                      <Disc3 className="h-16 w-16 text-zinc-600" />
                    </div>
                  )}
                </div>
              </div>

              {/* Expressive Editorial Title & Liner Metadata */}
              <div className="mt-4">
                <h2 className="font-display text-3xl leading-[1.08] font-semibold text-zinc-50">
                  {album.name}
                </h2>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <p className="truncate text-base font-medium text-zinc-300">{album.artistName}</p>
                  <span className="font-mono-num shrink-0 text-xs text-zinc-500">
                    {extractYear(album.releaseDate)} • {album.tracks.length || album.totalTracks} TRK
                  </span>
                </div>

                {album.genres.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {album.genres.slice(0, 3).map((g) => (
                      <span
                        key={g}
                        className="rounded-full bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300 ring-1 ring-white/10"
                      >
                        {capitalizeGenre(g)}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Completed State OR Commitment CTAs */}
              {currentLog ? (
                <div className="mt-5 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-emerald-300">
                      <CheckCircle2 className="h-5 w-5" />
                      <span className="text-sm font-semibold">Ritual complete!</span>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            s <= currentLog.rating
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-zinc-600'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  {currentLog.favoriteTrack && (
                    <p className="mt-2 text-xs text-zinc-200">
                      <span className="text-zinc-400">Standout track:</span> {currentLog.favoriteTrack}
                    </p>
                  )}
                  {currentLog.notes && (
                    <p className="mt-1 text-xs italic text-zinc-300">&ldquo;{currentLog.notes}&rdquo;</p>
                  )}

                  <div className="mt-4 flex gap-2">
                    <a
                      href={album.spotifyUrl.replace(/(\/search\/[^/]+)\/albums$/, '$1')}
                      target="_blank"
                      rel="noreferrer"
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white/[0.08] py-2.5 text-xs font-semibold text-zinc-100 ring-1 ring-white/10"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in Spotify
                    </a>
                    <button
                      type="button"
                      onClick={onBonusSpin}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400/20 py-2.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/35 transition hover:bg-amber-400/30"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Bonus Spin
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-5 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <a
                      href={album.spotifyUrl.replace(/(\/search\/[^/]+)\/albums$/, '$1')}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-center gap-2 rounded-2xl bg-[#1DB954] py-3.5 text-sm font-bold text-zinc-950 shadow-lg shadow-emerald-500/15 transition hover:brightness-105 active:scale-[0.98]"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Listen Now
                    </a>
                    <button
                      type="button"
                      onClick={onOpenLogModal}
                      className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 py-3.5 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:brightness-105 active:scale-[0.98]"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Complete Spin
                    </button>
                  </div>

                  {/* Secondary Controls */}
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onReroll}
                      disabled={rerollsRemaining <= 0}
                      className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-white/[0.04] py-2.5 text-[11px] font-medium text-zinc-300 ring-1 ring-white/[0.08] transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-amber-300" />
                      <span>Reroll ({rerollsRemaining})</span>
                    </button>

                    <button
                      type="button"
                      onClick={onAlreadyHeard}
                      className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-white/[0.04] py-2.5 text-[11px] font-medium text-zinc-300 ring-1 ring-white/[0.08] transition hover:bg-white/[0.08]"
                    >
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Already Heard</span>
                    </button>

                    <button
                      type="button"
                      onClick={onSkip}
                      className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-white/[0.04] py-2.5 text-[11px] font-medium text-zinc-300 ring-1 ring-white/[0.08] transition hover:bg-white/[0.08]"
                    >
                      <FastForward className="h-3.5 w-3.5 text-zinc-400" />
                      <span>Skip</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Wikipedia Editorial Liner Notes */}
            {linerNotes && (
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#13121a]/85">
                <button
                  type="button"
                  onClick={() => setNotesExpanded((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-amber-300/90">
                    <BookOpen className="h-3.5 w-3.5" />
                    Liner Notes
                  </span>
                  {notesExpanded ? (
                    <ChevronUp className="h-4 w-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-400" />
                  )}
                </button>
                {notesExpanded && (
                  <div className="border-t border-white/[0.06] px-4 py-3">
                    <p className="text-xs leading-relaxed text-zinc-300">{linerNotes.extract}</p>
                    {linerNotes.pageUrl && (
                      <a
                        href={linerNotes.pageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-amber-300/80 hover:text-amber-200"
                      >
                        Read more on Wikipedia <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Themes & Meaning */}
            {linerNotes?.themes && (
              <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#13121a]/85">
                <button
                  type="button"
                  onClick={() => setThemesExpanded((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-left"
                >
                  <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-violet-300/90">
                    <Sparkles className="h-3.5 w-3.5" />
                    Themes &amp; Meaning
                  </span>
                  {themesExpanded ? (
                    <ChevronUp className="h-4 w-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-400" />
                  )}
                </button>
                {themesExpanded && (
                  <div className="border-t border-white/[0.06] px-4 py-3">
                    <p className="text-xs leading-relaxed text-zinc-300">{linerNotes.themes}</p>
                  </div>
                )}
              </div>
            )}

            {/* Expandable Tracklist with Bookmark Checklist & 30s Previews */}
            <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#13121a]/85">
              <button
                type="button"
                onClick={() => setTracksExpanded((v) => !v)}
                className="flex w-full items-center justify-between px-4 py-3.5 text-left"
              >
                <div>
                  <span className="text-sm font-semibold text-zinc-200">
                    Side A &amp; B Tracklist ({album.tracks.length || album.totalTracks})
                  </span>
                  {checkedSet.size > 0 && (
                    <span className="font-mono-num ml-2 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] text-amber-300">
                      {checkedSet.size}/{album.tracks.length} heard
                    </span>
                  )}
                </div>
                {tracksExpanded ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>

              {tracksExpanded && (
                <div className="border-t border-white/[0.06] px-2 py-2">
                  {loadingTracks ? (
                    <p className="px-3 py-4 text-center text-xs text-zinc-400">
                      Loading tracks from Spotify…
                    </p>
                  ) : album.tracks.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs text-zinc-500">
                      Tracklist unavailable offline. Open in Spotify to listen.
                    </p>
                  ) : (
                    <>
                      <p className="px-3 pb-2 text-[11px] text-zinc-500">
                        Tap a track to bookmark progress
                        {Object.keys(previewsByTitle).length > 0 ? ', or ▶ to sample 30s.' : '.'}
                      </p>
                      <ul className="space-y-0.5">
                        {album.tracks.map((track) => {
                          const checked = checkedSet.has(track.id);
                          const previewUrl = previewsByTitle[normalizeAlbumTitle(track.name)];
                          const isPlaying = playingTrackId === track.id;
                          return (
                            <li key={track.id} className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onToggleTrackCheck(track.id)}
                                className={`flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 text-left transition ${
                                  checked
                                    ? 'bg-amber-400/10 text-zinc-300'
                                    : 'text-zinc-200 hover:bg-white/[0.04]'
                                }`}
                              >
                                <span
                                  className={`font-mono-num flex h-5 w-5 shrink-0 items-center justify-center rounded-md border text-[10px] transition ${
                                    checked
                                      ? 'border-amber-400 bg-amber-400 text-zinc-950'
                                      : 'border-white/20 text-zinc-500'
                                  }`}
                                >
                                  {checked ? <Check className="h-3.5 w-3.5 stroke-[2.8]" /> : track.trackNumber}
                                </span>
                                <span
                                  className={`flex-1 truncate text-sm ${
                                    checked ? 'line-through opacity-60' : ''
                                  }`}
                                >
                                  {track.name}
                                </span>
                                <span className="font-mono-num text-xs text-zinc-500">
                                  {formatTrackDuration(track.durationMs)}
                                </span>
                              </button>
                              {previewUrl && (
                                <button
                                  type="button"
                                  onClick={() => handleTogglePreview(track.id, previewUrl)}
                                  aria-label={isPlaying ? `Pause ${track.name}` : `Preview ${track.name}`}
                                  className={`mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                                    isPlaying
                                      ? 'bg-amber-400 text-zinc-950'
                                      : 'bg-white/[0.06] text-zinc-300 hover:bg-white/15'
                                  }`}
                                >
                                  {isPlaying ? (
                                    <Pause className="h-3.5 w-3.5 fill-current" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5 translate-x-[1px] fill-current" />
                                  )}
                                </button>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
