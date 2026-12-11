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
        <div className="flex items-center gap-2.5">
          {/* Bespoke Mini Vinyl Emblem + Dual-Tone Syne Wordmark */}
          <div className="group flex items-center gap-2">
            <svg
              aria-hidden="true"
              viewBox="0 0 28 28"
              className="h-6 w-6 shrink-0 drop-shadow-[0_2px_8px_rgba(235,107,71,0.28)] transition-transform duration-700 group-hover:rotate-90"
            >
              <defs>
                <linearGradient id="ds-label-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#f5a080" />
                  <stop offset="55%" stopColor="#eb6b47" />
                  <stop offset="100%" stopColor="#e8a838" />
                </linearGradient>
              </defs>
              <circle cx="14" cy="14" r="13" fill="#14131a" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
              <circle cx="14" cy="14" r="10.2" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
              <circle cx="14" cy="14" r="7.8" fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="0.7" />
              <path
                d="M6.2 7.8 A 10 10 0 0 1 13.8 4.1"
                fill="none"
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="1.1"
                strokeLinecap="round"
              />
              <circle cx="14" cy="14" r="4.8" fill="url(#ds-label-grad)" />
              <circle cx="14" cy="14" r="1.4" fill="#09080c" />
            </svg>

            <span className="font-brand text-[19px] leading-none font-extrabold">
              <span className="text-[#f5f2eb]">Daily</span>
              <span className="bg-gradient-to-r from-[#f49a7c] via-[#eb6b47] to-[#e8a838] bg-clip-text text-transparent">
                Spin
              </span>
            </span>
          </div>

          <span className="h-3.5 w-px bg-white/[0.12]" />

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
