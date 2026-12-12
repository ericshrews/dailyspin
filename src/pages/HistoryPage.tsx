import { useMemo, useState } from 'react';
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Compass,
  Disc3,
  Music2,
  Snowflake,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { diffDays, formatReadableDate, toLocalDateKey } from '../lib/dates';
import type { ListenLog, StreakState, UnfinishedSpin } from '../types/models';

interface HistoryPageProps {
  streak: StreakState;
  logs: ListenLog[];
  unfinishedSpins: UnfinishedSpin[];
  todayKey: string;
  onDeleteLog: (logId: string) => void;
  onReviewUnfinished: (spin: UnfinishedSpin) => void;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const GENRE_BAR_COLORS = ['#eb6b47', '#6a97ff', '#e8a838', '#5eead4', '#4ade80', '#c084fc'];

export function HistoryPage({
  streak,
  logs,
  unfinishedSpins,
  todayKey,
  onDeleteLog,
  onReviewUnfinished,
}: HistoryPageProps) {
  const [subTab, setSubTab] = useState<'calendar' | 'journal'>('calendar');
  const [monthCursor, setMonthCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [minRating, setMinRating] = useState<number>(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const listenedSet = useMemo(() => new Set(streak.listenedDates), [streak.listenedDates]);
  const frozenSet = useMemo(() => new Set(streak.frozenDates), [streak.frozenDates]);
  const pausedSet = useMemo(() => new Set(streak.pausedDates ?? []), [streak.pausedDates]);

  // 5-Star Hall of Fame albums (unique by albumId, newest first)
  const hallOfFame = useMemo(() => {
    const seen = new Set<string>();
    return logs.filter((l) => {
      if (l.rating < 5 || seen.has(l.albumId)) return false;
      seen.add(l.albumId);
      return true;
    });
  }, [logs]);

  // Genre Passport breakdown across all logged listens
  const genrePassport = useMemo(() => {
    const counts = new Map<string, number>();
    let totalSpins = 0;
    for (const log of logs) {
      const primary = log.genres[0];
      if (!primary) continue;
      const key = primary.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
      totalSpins += 1;
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const max = sorted[0]?.[1] ?? 1;
    const denom = totalSpins || 1;
    return {
      totalUnique: counts.size,
      totalSpins,
      stamps: sorted.map(([genre, count]) => {
        const label =
          genre === 'r&b' ? 'R&B' : genre.replace(/\b\w/g, (c) => c.toUpperCase());
        return {
          genre: label,
          count,
          pct: Math.round((count / max) * 100),
          sharePct: Math.max(1, Math.round((count / denom) * 100)),
        };
      }),
    };
  }, [logs]);

  const calendarCells = useMemo(() => {
    const year = monthCursor.getFullYear();
    const month = monthCursor.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{ dateKey: string | null; dayNum?: number }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ dateKey: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const dateKey = toLocalDateKey(new Date(year, month, day));
      cells.push({ dateKey, dayNum: day });
    }
    return cells;
  }, [monthCursor]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      if (selectedDate && log.date !== selectedDate) return false;
      if (minRating > 0 && log.rating < minRating) return false;
      return true;
    });
  }, [logs, selectedDate, minRating]);

  const monthLabel = monthCursor.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const handleSelectCalendarDate = (dateKey: string) => {
    const next = selectedDate === dateKey ? null : dateKey;
    setSelectedDate(next);
    if (next && listenedSet.has(next)) {
      setSubTab('journal');
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5 px-5 pt-4">
      {/* Header */}
      <div>
        <p className="font-meta text-[11px] font-medium uppercase tracking-[0.16em] text-[#7c766e]">
          Your Ritual
        </p>
        <h1 className="font-display text-[30px] leading-tight text-[#f5f2eb]">
          Streaks &amp; Journal
        </h1>
      </div>

      {/* Open 3-Column Typographic Stats Ledger */}
      <div>
        <div className="grid grid-cols-3 border-y border-white/[0.08] py-3">
          <div className="pr-3">
            <p className="font-meta text-[11px] uppercase tracking-[0.12em] text-[#7c766e]">
              Current
            </p>
            <p className="font-display mt-0.5 text-3xl text-[#e8a838]">
              {streak.currentStreak}
              <span className="font-meta ml-1.5 text-xs text-[#7c766e]">
                {streak.currentStreak === 1 ? 'day' : 'days'}
              </span>
            </p>
          </div>
          <div className="border-x border-white/[0.08] px-4">
            <p className="font-meta text-[11px] uppercase tracking-[0.12em] text-[#7c766e]">
              Best
            </p>
            <p className="font-display mt-0.5 text-3xl text-[#f5f2eb]">
              {streak.longestStreak}
              <span className="font-meta ml-1.5 text-xs text-[#7c766e]">
                {streak.longestStreak === 1 ? 'day' : 'days'}
              </span>
            </p>
          </div>
          <div className="pl-4">
            <p className="font-meta text-[11px] uppercase tracking-[0.12em] text-[#7c766e]">
              Freezes
            </p>
            <p className="font-display mt-0.5 text-3xl text-[#5eead4]">
              {streak.freezesAvailable}
              <span className="font-meta text-xs text-[#7c766e]">/{streak.maxFreezes}</span>
            </p>
          </div>
        </div>
        <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#5eead4]/25 bg-[#5eead4]/[0.10] px-3.5 py-1.5 text-xs text-[#ccfbf1]">
          <Snowflake className="h-3.5 w-3.5 shrink-0 text-[#5eead4]" />
          <span>
            {streak.freezesAvailable >= streak.maxFreezes
              ? 'Freeze shields full (3/3) — missed days are auto-protected.'
              : `${streak.daysUntilNextFreeze} more listened day${streak.daysUntilNextFreeze === 1 ? '' : 's'} to earn your next Streak Freeze.`}
          </span>
        </div>
      </div>

      {/* Underline Tabs: Calendar & Stats | Journal */}
      <div className="flex items-center gap-6 border-b border-white/[0.08]">
        <button
          type="button"
          onClick={() => setSubTab('calendar')}
          className={`relative pb-2.5 text-xs font-medium tracking-wide transition ${
            subTab === 'calendar'
              ? 'text-[#f5f2eb]'
              : 'text-[#7c766e] hover:text-[#c7c0b6]'
          }`}
        >
          Calendar &amp; Stats
          {subTab === 'calendar' && (
            <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#e8a838]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setSubTab('journal')}
          className={`relative pb-2.5 text-xs font-medium tracking-wide transition ${
            subTab === 'journal'
              ? 'text-[#f5f2eb]'
              : 'text-[#7c766e] hover:text-[#c7c0b6]'
          }`}
        >
          Journal
          <span className="font-meta ml-1.5 text-[11px] text-[#7c766e]">{logs.length}</span>
          {unfinishedSpins.length > 0 && (
            <span
              className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[#eb6b47] align-middle"
              title={`${unfinishedSpins.length} unfinished spin${unfinishedSpins.length === 1 ? '' : 's'} to review`}
            />
          )}
          {subTab === 'journal' && (
            <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#e8a838]" />
          )}
        </button>
      </div>

      {subTab === 'calendar' ? (
        <div className="space-y-6">
          {/* Interactive Monthly Calendar Heatmap */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() =>
                  setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                }
                className="rounded-full p-1.5 text-[#7c766e] transition hover:bg-white/[0.06] hover:text-[#f5f2eb]"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm font-semibold text-[#f5f2eb]">{monthLabel}</span>
              <button
                type="button"
                onClick={() =>
                  setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                }
                className="rounded-full p-1.5 text-[#7c766e] transition hover:bg-white/[0.06] hover:text-[#f5f2eb]"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="font-meta grid grid-cols-7 text-center text-[11px] text-[#7c766e]">
              {WEEKDAYS.map((w, i) => (
                <span key={i}>{w}</span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarCells.map((cell, idx) => {
                if (!cell.dateKey) {
                  return <div key={`empty-${idx}`} className="h-9" />;
                }
                const isListened = listenedSet.has(cell.dateKey);
                const isFrozen = frozenSet.has(cell.dateKey);
                const isPaused = pausedSet.has(cell.dateKey);
                const isToday = cell.dateKey === todayKey;
                const isSelected = cell.dateKey === selectedDate;

                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => handleSelectCalendarDate(cell.dateKey!)}
                    className={`font-meta relative flex h-9 flex-col items-center justify-center rounded-xl text-xs font-medium transition ${
                      isListened
                        ? 'bg-[#eb6b47] font-semibold text-[#fcfbf7]'
                        : isFrozen
                          ? 'border border-[#5eead4]/35 bg-[#5eead4]/15 text-[#5eead4]'
                          : isPaused
                            ? 'border border-[#818cf8]/35 bg-[#818cf8]/20 text-[#c7d2fe]'
                            : 'bg-white/[0.04] text-[#7c766e] hover:bg-white/[0.08]'
                    } ${isToday ? 'ring-1 ring-[#f5f2eb]/80' : ''} ${
                      isSelected ? 'scale-105 ring-2 ring-[#e8a838]' : ''
                    }`}
                  >
                    {isFrozen ? <Snowflake className="h-3.5 w-3.5" /> : <span>{cell.dayNum}</span>}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7c766e]">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#eb6b47]" /> Listened
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#5eead4]" /> Frozen
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#818cf8]" /> Paused
                </span>
              </div>
              <span className="font-meta text-[11px]">Tap a day to view log</span>
            </div>
          </section>

          {/* 5-Star Hall of Fame Bare Record Shelf */}
          {hallOfFame.length > 0 && (
            <section className="space-y-3 border-t border-white/[0.08] pt-5">
              <h2 className="font-meta flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#7c766e]">
                <Star className="h-3.5 w-3.5 fill-[#e8a838] text-[#e8a838]" />
                5-Star Hall of Fame ({hallOfFame.length})
              </h2>
              <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
                {hallOfFame.map((log) => (
                  <div key={log.id} className="w-28 shrink-0">
                    {log.albumImageUrl ? (
                      <img
                        src={log.albumImageUrl}
                        alt={log.albumName}
                        className="aspect-square w-28 rounded-2xl object-cover ring-1 ring-white/[0.10]"
                      />
                    ) : (
                      <div className="flex aspect-square w-28 items-center justify-center rounded-2xl bg-white/[0.05]">
                        <Disc3 className="h-6 w-6 text-[#7c766e]" />
                      </div>
                    )}
                    <p className="font-display mt-2 truncate text-sm text-[#f5f2eb]">
                      {log.albumName}
                    </p>
                    <p className="truncate text-[11px] text-[#7c766e]">{log.artistName}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Tactile Genre Passport Stamp Book */}
          {genrePassport.stamps.length > 0 && (
            <section className="space-y-3.5 border-t border-white/[0.08] pt-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-meta flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#7c766e]">
                  <Compass className="h-3.5 w-3.5 text-[#e8a838]" />
                  <span>Genre Passport</span>
                </h2>
                <span className="font-meta text-[11px] text-[#c7c0b6]">
                  {genrePassport.totalUnique}{' '}
                  {genrePassport.totalUnique === 1 ? 'genre' : 'genres'} stamped
                </span>
              </div>

              {/* Segmented Listening Spectrum Bar */}
              <div className="flex h-2 w-full gap-1 overflow-hidden rounded-full">
                {genrePassport.stamps.map((item, idx) => (
                  <div
                    key={item.genre}
                    title={`${item.genre} (${item.sharePct}%)`}
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${item.sharePct}%`,
                      backgroundColor: GENRE_BAR_COLORS[idx % GENRE_BAR_COLORS.length],
                    }}
                  />
                ))}
              </div>

              {/* 2-Column Genre Passport Cards */}
              <div className="grid grid-cols-2 gap-2.5">
                {genrePassport.stamps.map((item, idx) => {
                  const color = GENRE_BAR_COLORS[idx % GENRE_BAR_COLORS.length];
                  return (
                    <div
                      key={item.genre}
                      className="relative overflow-hidden rounded-2xl border p-3.5"
                      style={{
                        borderColor: `${color}45`,
                        background: `radial-gradient(circle at 92% 10%, ${color}44 0%, transparent 64%), linear-gradient(135deg, ${color}34 0%, ${color}14 52%, #131218 100%)`,
                      }}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-display truncate text-base leading-snug text-[#f5f2eb]">
                          {item.genre}
                        </p>
                        <span
                          className="font-meta shrink-0 text-xs font-semibold"
                          style={{ color }}
                        >
                          {item.sharePct}%
                        </span>
                      </div>
                      <p className="font-meta mt-1.5 text-xs text-[#c7c0b6]">
                        {item.count} {item.count === 1 ? 'spin' : 'spins'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Milestones */}
          <section className="space-y-3 border-t border-white/[0.08] pt-5">
            <h2 className="font-meta flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-[#7c766e]">
              <Award className="h-3.5 w-3.5 text-[#e8a838]" />
              Milestones
            </h2>
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto pb-1">
              {streak.milestones.map((m) => (
                <div
                  key={m.id}
                  className={`w-36 shrink-0 rounded-2xl border p-3 ${
                    m.unlocked
                      ? 'border-[#e8a838]/35 bg-[#e8a838]/[0.08]'
                      : 'border-white/[0.07] bg-white/[0.02] opacity-50'
                  }`}
                >
                  <p className="text-xs font-semibold text-[#f5f2eb]">{m.label}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#7c766e]">
                    {m.description}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      ) : (
        /* Hairline-Divided Listening Journal Feed */
        <section className="space-y-4">
          {unfinishedSpins.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-meta text-[11px] font-medium uppercase tracking-[0.14em] text-[#e8a838]">
                  Unfinished Bonus Spins
                </h2>
                <span className="font-meta text-[11px] text-[#7c766e]">Past 7 days</span>
              </div>
              <div className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
                {unfinishedSpins.map((spin) => {
                  const dateLabel =
                    diffDays(spin.date, todayKey) === 1
                      ? 'Yesterday'
                      : formatReadableDate(spin.date);
                  return (
                    <div key={`${spin.date}-${spin.album.id}`} className="flex items-center gap-3 py-3">
                      {spin.album.imageUrl ? (
                        <img
                          src={spin.album.imageUrl}
                          alt={spin.album.name}
                          className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-white/[0.10]"
                        />
                      ) : (
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.05]">
                          <Disc3 className="h-5 w-5 text-[#7c766e]" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <p className="font-display truncate text-base leading-tight text-[#f5f2eb]">
                          {spin.album.name}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#7c766e]">
                          <span className="truncate text-[#c7c0b6]">{spin.album.artistName}</span>
                          <span>·</span>
                          <span className="font-meta shrink-0 text-[11px]">{dateLabel}</span>
                          {spin.isBonus && (
                            <span className="font-meta shrink-0 rounded-full bg-[#e8a838]/15 px-1.5 py-0.5 text-[9px] font-medium text-[#e8a838]">
                              Bonus
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onReviewUnfinished(spin)}
                        className="shrink-0 rounded-full border border-[#eb6b47]/50 bg-[#eb6b47]/15 px-3.5 py-1.5 text-xs font-semibold text-[#f5a68e] transition hover:bg-[#eb6b47]/25 active:scale-[0.98]"
                      >
                        Review
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[0, 4, 5].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setMinRating(r)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    minRating === r
                      ? 'border-[#e8a838] bg-[#e8a838]/15 text-[#f3ca7c]'
                      : 'border-white/[0.12] text-[#7c766e] hover:text-[#c7c0b6]'
                  }`}
                >
                  {r === 0 ? 'All' : `${r}★+`}
                </button>
              ))}
            </div>

            {selectedDate && (
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                className="font-meta inline-flex items-center gap-1 rounded-full border border-[#e8a838]/40 bg-[#e8a838]/10 px-2.5 py-1 text-[11px] text-[#e8a838]"
              >
                {formatReadableDate(selectedDate)}
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {filteredLogs.length === 0 ? (
            <div className="border-t border-white/[0.08] py-10 text-center text-sm text-[#7c766e]">
              {logs.length === 0
                ? 'Log your first album spin on the Today tab to start your journal.'
                : 'No logged albums match this filter.'}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.08]">
              {filteredLogs.map((log) => (
                <article key={log.id} className="py-4">
                  <div className="flex items-start gap-3.5">
                    {log.albumImageUrl ? (
                      <img
                        src={log.albumImageUrl}
                        alt={log.albumName}
                        className="h-14 w-14 shrink-0 rounded-2xl object-cover ring-1 ring-white/[0.10]"
                      />
                    ) : (
                      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/[0.05]">
                        <Disc3 className="h-6 w-6 text-[#7c766e]" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-display truncate text-lg leading-tight text-[#f5f2eb]">
                            {log.albumName}
                          </h3>
                          <p className="mt-0.5 truncate text-xs text-[#c7c0b6]">
                            {log.artistName}
                          </p>
                        </div>

                        {confirmDeleteId === log.id ? (
                          <div className="flex shrink-0 items-center gap-1 rounded-full border border-red-500/35 bg-red-500/15 px-2 py-0.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-1.5 py-0.5 text-[10px] text-[#c7c0b6]"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                onDeleteLog(log.id);
                              }}
                              className="rounded-full bg-red-500 px-2 py-0.5 text-[10px] font-semibold text-white"
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(log.id)}
                            title="Delete log"
                            className="rounded-full p-1 text-[#7c766e] transition hover:bg-red-500/10 hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`h-3 w-3 ${
                                s <= log.rating
                                  ? 'fill-[#e8a838] text-[#e8a838]'
                                  : 'text-white/15'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="font-meta text-[11px] text-[#7c766e]">
                          {formatReadableDate(log.date)}
                        </span>
                        {log.isBonus && (
                          <span className="font-meta rounded-full bg-[#e8a838]/15 px-2 py-0.5 text-[10px] font-medium text-[#e8a838]">
                            Bonus
                          </span>
                        )}
                      </div>

                      {log.favoriteTrack && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs text-[#f5f2eb]">
                          <Music2 className="h-3.5 w-3.5 shrink-0 text-[#e8a838]" />
                          <span className="truncate">{log.favoriteTrack}</span>
                        </p>
                      )}

                      {log.notes && (
                        <p className="mt-1.5 text-xs leading-relaxed text-[#7c766e]">
                          {log.notes}
                        </p>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
