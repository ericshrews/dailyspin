import { useMemo, useState } from 'react';
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Flame,
  Music2,
  Snowflake,
  Star,
  Trash2,
  Trophy,
} from 'lucide-react';
import { formatReadableDate, toLocalDateKey } from '../lib/dates';
import type { ListenLog, StreakState } from '../types/models';

interface HistoryPageProps {
  streak: StreakState;
  logs: ListenLog[];
  todayKey: string;
  onDeleteLog: (logId: string) => void;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export function HistoryPage({ streak, logs, todayKey, onDeleteLog }: HistoryPageProps) {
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
    for (const log of logs) {
      const primary = log.genres[0];
      if (!primary) continue;
      const key = primary.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
    const max = sorted[0]?.[1] ?? 1;
    return sorted.map(([genre, count]) => ({
      genre: genre === 'r&b' ? 'R&B' : genre.replace(/\b\w/g, (c) => c.toUpperCase()),
      count,
      pct: Math.round((count / max) * 100),
    }));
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

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 pt-4">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-500">
          Your Journey
        </p>
        <h1 className="font-display text-3xl text-zinc-100">Streaks &amp; Journal</h1>
      </div>

      {/* Streak Stats Grid */}
      <div className="grid grid-cols-3 gap-2.5">
        <div className="rounded-2xl border border-white/[0.08] bg-[#14141b] p-3.5">
          <div className="flex items-center gap-1.5 text-amber-400">
            <Flame className="h-4 w-4 fill-amber-400/30" />
            <span className="text-[11px] font-medium text-zinc-400">Current</span>
          </div>
          <p className="font-mono-num mt-1.5 text-2xl font-bold text-zinc-100">
            {streak.currentStreak}
            <span className="ml-1 text-xs font-normal text-zinc-500">d</span>
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#14141b] p-3.5">
          <div className="flex items-center gap-1.5 text-orange-400">
            <Trophy className="h-4 w-4" />
            <span className="text-[11px] font-medium text-zinc-400">Best</span>
          </div>
          <p className="font-mono-num mt-1.5 text-2xl font-bold text-zinc-100">
            {streak.longestStreak}
            <span className="ml-1 text-xs font-normal text-zinc-500">d</span>
          </p>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#14141b] p-3.5">
          <div className="flex items-center gap-1.5 text-sky-400">
            <Snowflake className="h-4 w-4" />
            <span className="text-[11px] font-medium text-zinc-400">Freezes</span>
          </div>
          <p className="font-mono-num mt-1.5 text-2xl font-bold text-zinc-100">
            {streak.freezesAvailable}
            <span className="text-xs font-normal text-zinc-500">/{streak.maxFreezes}</span>
          </p>
        </div>
      </div>

      {/* Freeze Grace Day Explainer */}
      <div className="flex items-center justify-between rounded-2xl border border-sky-500/20 bg-sky-500/[0.07] px-4 py-3 text-xs">
        <div className="flex items-center gap-2.5 text-sky-200">
          <Snowflake className="h-4 w-4 shrink-0 text-sky-400" />
          <span>
            {streak.freezesAvailable >= streak.maxFreezes
              ? 'Freeze shields full (3/3). Missed days are auto-protected.'
              : `${streak.daysUntilNextFreeze} more listened day${streak.daysUntilNextFreeze === 1 ? '' : 's'} to earn your next Streak Freeze.`}
          </span>
        </div>
      </div>

      {/* Interactive Monthly Calendar / Heatmap */}
      <section className="rounded-3xl border border-white/[0.08] bg-[#14141b] p-4">
        <div className="mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() =>
              setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
            }
            className="rounded-xl p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-semibold text-zinc-200">{monthLabel}</span>
          <button
            type="button"
            onClick={() =>
              setMonthCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
            }
            className="rounded-xl p-1.5 text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-1.5 grid grid-cols-7 text-center text-[10px] font-medium text-zinc-500">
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
                onClick={() =>
                  setSelectedDate((prev) => (prev === cell.dateKey ? null : cell.dateKey))
                }
                className={`font-mono-num relative flex h-9 flex-col items-center justify-center rounded-xl text-xs transition ${
                  isListened
                    ? 'bg-gradient-to-br from-amber-400 to-orange-500 font-semibold text-zinc-950 shadow-sm shadow-amber-500/20'
                    : isFrozen
                      ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40'
                      : isPaused
                        ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/40'
                        : 'bg-white/[0.03] text-zinc-400 hover:bg-white/[0.07]'
                } ${isToday ? 'ring-2 ring-white/70' : ''} ${
                  isSelected ? 'scale-105 ring-2 ring-amber-300' : ''
                }`}
              >
                <span>{cell.dayNum}</span>
                {isFrozen && <Snowflake className="h-2.5 w-2.5 text-sky-300" />}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" /> Listened
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-sky-400/60" /> Frozen
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-400/60" /> Paused
            </span>
          </div>
          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              className="text-amber-300 hover:underline"
            >
              Show all dates
            </button>
          )}
        </div>
      </section>

      {/* 5-Star Hall of Fame Shelf */}
      {hallOfFame.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
              <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
              5★ Hall of Fame ({hallOfFame.length})
            </h2>
          </div>
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
            {hallOfFame.map((log) => (
              <div
                key={log.id}
                className="w-32 shrink-0 rounded-2xl border border-amber-400/20 bg-[#14141b] p-2.5"
              >
                {log.albumImageUrl ? (
                  <img
                    src={log.albumImageUrl}
                    alt={log.albumName}
                    className="aspect-square w-full rounded-xl object-cover ring-1 ring-white/10"
                  />
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-zinc-800">
                    <Disc3 className="h-6 w-6 text-zinc-500" />
                  </div>
                )}
                <p className="font-display mt-2 truncate text-sm font-semibold text-zinc-100">
                  {log.albumName}
                </p>
                <p className="truncate text-[11px] text-zinc-400">{log.artistName}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Genre Passport */}
      {genrePassport.length > 0 && (
        <section className="space-y-2.5 rounded-3xl border border-white/[0.08] bg-[#14141b] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Genre Passport
          </h2>
          <div className="space-y-2">
            {genrePassport.map((item) => (
              <div key={item.genre} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">{item.genre}</span>
                  <span className="font-mono-num text-[11px] text-zinc-400">
                    {item.count} {item.count === 1 ? 'spin' : 'spins'}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-amber-300 via-orange-400 to-teal-400"
                    style={{ width: `${item.pct}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Milestones */}
      <section className="space-y-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
          <Award className="h-3.5 w-3.5 text-amber-400" />
          Milestones
        </h2>
        <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
          {streak.milestones.map((m) => (
            <div
              key={m.id}
              className={`w-36 shrink-0 rounded-2xl border p-3 ${
                m.unlocked
                  ? 'border-amber-400/35 bg-amber-400/10'
                  : 'border-white/[0.06] bg-[#14141b] opacity-55'
              }`}
            >
              <p className="text-xs font-semibold text-zinc-100">{m.label}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">{m.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Listening Journal */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Listening Journal ({filteredLogs.length})
          </h2>
          <div className="flex items-center gap-1">
            {[0, 4, 5].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setMinRating(r)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  minRating === r
                    ? 'bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40'
                    : 'bg-white/[0.04] text-zinc-400'
                }`}
              >
                {r === 0 ? 'All' : `${r}★+`}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-zinc-500">
            {logs.length === 0
              ? 'Log your first album spin on the Today tab to start your journal.'
              : 'No logged albums match this filter.'}
          </div>
        ) : (
          filteredLogs.map((log) => (
            <article
              key={log.id}
              className="rounded-2xl border border-white/[0.08] bg-[#14141b] p-3.5"
            >
              <div className="flex items-start gap-3">
                {log.albumImageUrl ? (
                  <img
                    src={log.albumImageUrl}
                    alt={log.albumName}
                    className="h-14 w-14 shrink-0 rounded-xl object-cover ring-1 ring-white/10"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-zinc-800">
                    <Disc3 className="h-6 w-6 text-zinc-500" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-zinc-100">
                        {log.albumName}
                      </h3>
                      <p className="truncate text-xs text-zinc-400">{log.artistName}</p>
                    </div>
                    {confirmDeleteId === log.id ? (
                      <div className="flex shrink-0 items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/15 px-1.5 py-0.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded px-1.5 py-0.5 text-[10px] text-zinc-300 hover:bg-white/10"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteLog(log.id);
                          }}
                          className="rounded bg-red-500 px-2 py-0.5 text-[10px] font-semibold text-white"
                        >
                          Delete
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(log.id)}
                        title="Delete log"
                        className="rounded-lg p-1 text-zinc-600 hover:bg-red-500/10 hover:text-red-400"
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
                          className={`h-3.5 w-3.5 ${
                            s <= log.rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-700'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono-num text-[11px] text-zinc-500">
                      {formatReadableDate(log.date)}
                    </span>
                    {log.isBonus && (
                      <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                        Bonus
                      </span>
                    )}
                  </div>

                  {log.favoriteTrack && (
                    <p className="mt-2 flex items-center gap-1.5 text-xs text-zinc-300">
                      <Music2 className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      <span className="truncate">{log.favoriteTrack}</span>
                    </p>
                  )}

                  {log.notes && (
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{log.notes}</p>
                  )}
                </div>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
