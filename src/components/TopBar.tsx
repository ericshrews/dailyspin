import { Disc3, Flame, Snowflake } from 'lucide-react';
import type { DataSource, StreakState } from '../types/models';

interface TopBarProps {
  streak: StreakState;
  mode: DataSource;
  spotifyConnected: boolean;
  onOpenStreaks: () => void;
}

export function TopBar({ streak, mode, spotifyConnected, onOpenStreaks }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#0b0b0f]/80 backdrop-blur-xl">
      <div className="mx-auto flex max-w-md items-center justify-between px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-amber-400 to-orange-600 shadow-lg shadow-amber-500/20">
            <Disc3 className="h-4 w-4 text-zinc-950" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="font-display text-xl tracking-wide text-zinc-100">DailySpin</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${
                  mode === 'spotify' && spotifyConnected
                    ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                    : 'bg-zinc-800/90 text-zinc-400 ring-1 ring-white/10'
                }`}
              >
                {mode === 'spotify' && spotifyConnected ? 'Spotify' : 'Demo'}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenStreaks}
          className="flex items-center gap-2.5 rounded-full bg-white/[0.05] px-3 py-1.5 ring-1 ring-white/10 transition hover:bg-white/[0.09] active:scale-95"
          title="View listening streak & freezes"
        >
          <span className="flex items-center gap-1">
            <Flame
              className={`h-4 w-4 ${
                streak.listenedToday
                  ? 'fill-amber-400 text-amber-400'
                  : streak.atRiskToday
                    ? 'text-orange-400'
                    : 'text-zinc-500'
              }`}
            />
            <span className="font-mono-num text-sm font-semibold text-zinc-100">
              {streak.currentStreak}
            </span>
          </span>
          <span className="h-3.5 w-px bg-white/10" />
          <span className="flex items-center gap-1 text-sky-300">
            <Snowflake className="h-3.5 w-3.5" />
            <span className="font-mono-num text-xs font-medium">{streak.freezesAvailable}</span>
          </span>
        </button>
      </div>
    </header>
  );
}
