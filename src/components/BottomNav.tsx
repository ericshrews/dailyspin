import { Disc3, Flame, Settings, Users } from 'lucide-react';

export type TabId = 'today' | 'artists' | 'history' | 'settings';

interface BottomNavProps {
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
  artistCount: number;
}

const TABS: Array<{ id: TabId; label: string; icon: typeof Disc3 }> = [
  { id: 'today', label: 'Today', icon: Disc3 },
  { id: 'artists', label: 'Artists', icon: Users },
  { id: 'history', label: 'Streaks', icon: Flame },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function BottomNav({ activeTab, onSelect, artistCount }: BottomNavProps) {
  return (
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#0b0b0f]/90 backdrop-blur-xl nav-safe-pb"
    >
      <div className="mx-auto flex max-w-md items-center justify-around px-2 pt-2">
        {TABS.map(({ id, label, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`relative flex flex-col items-center gap-1 rounded-xl px-4 py-1.5 text-[11px] font-medium transition-colors ${
                active ? 'text-amber-300' : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`h-5 w-5 transition-transform duration-200 ${
                    active ? 'scale-110 stroke-[2.2]' : 'stroke-[1.75]'
                  }`}
                />
                {id === 'artists' && artistCount > 0 && (
                  <span className="font-mono-num absolute -right-2.5 -top-1.5 rounded-full bg-zinc-800 px-1.5 py-0.2 text-[9px] text-zinc-300 ring-1 ring-white/10">
                    {artistCount}
                  </span>
                )}
              </div>
              <span>{label}</span>
              {active && (
                <span className="absolute -bottom-0.5 h-1 w-5 rounded-full bg-amber-400" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
