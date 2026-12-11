import { Flame, Snowflake } from 'lucide-react';
import { parseLocalDateKey } from '../lib/dates';
import type { DataSource, StreakState } from '../types/models';

interface TopBarProps {
  todayKey: string;
  streak: StreakState;
  mode: DataSource;
  spotifyConnected: boolean;
  onOpenStreaks: () => void;
}

export function TopBar({ todayKey, streak, onOpenStreaks }: TopBarProps) {
  const shortDate = parseLocalDateKey(todayKey).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#09080c]/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-md items-center justify-between px-5 py-3.5">
        <div className="flex items-baseline gap-2.5">
          <span className="font-display text-[19px] tracking-tight text-[#f5f2eb]">DailySpin</span>
          <span className="font-meta text-[11px] font-medium uppercase tracking-[0.14em] text-[#7c766e]">
            {shortDate}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenStreaks}
          className="flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.05] px-3 py-1 transition hover:bg-white/[0.09] active:scale-95"
          title="View listening streak & freezes"
        >
          <span className="flex items-center gap-1">
            <Flame
              className={`h-3.5 w-3.5 ${
                streak.listenedToday
                  ? 'fill-[#e8a838] text-[#e8a838]'
                  : streak.atRiskToday
                    ? 'text-[#e8a838]'
                    : 'text-[#7c766e]'
              }`}
            />
            <span className="font-meta text-xs font-semibold text-[#f5f2eb]">
              {streak.currentStreak}
            </span>
          </span>
          <span className="h-3 w-px bg-white/[0.14]" />
          <span className="flex items-center gap-1 text-[#5eead4]">
            <Snowflake className="h-3 w-3" />
            <span className="font-meta text-xs font-medium text-[#c7c0b6]">
              {streak.freezesAvailable}
            </span>
          </span>
        </button>
      </div>
    </header>
  );
}
