import { Disc3, Flame, Settings, Users } from 'lucide-react';

export type TabId = 'today' | 'artists' | 'history' | 'settings';

interface BottomNavProps {
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
  artistCount?: number;
}

const TABS: Array<{ id: TabId; label: string; icon: typeof Disc3; accent: string }> = [
  { id: 'today', label: 'Today', icon: Disc3, accent: '#eb6b47' },
  { id: 'artists', label: 'Artists', icon: Users, accent: '#6a97ff' },
  { id: 'history', label: 'Streaks', icon: Flame, accent: '#e8a838' },
  { id: 'settings', label: 'Settings', icon: Settings, accent: '#4ade80' },
];

export function BottomNav({ activeTab, onSelect }: BottomNavProps) {
  return (
    <nav
      aria-label="Primary Navigation"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-white/[0.08] bg-[#0f0e14]/92 backdrop-blur-xl nav-safe-pb"
    >
      <div className="mx-auto grid max-w-md grid-cols-4">
        {TABS.map(({ id, label, icon: Icon, accent }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className="relative flex flex-col items-center gap-1 pt-2.5 pb-1.5 text-[11px] font-medium transition-opacity"
            >
              {active && (
                <span
                  className="absolute top-0 inset-x-4 h-[2.5px] rounded-b-full"
                  style={{ backgroundColor: accent }}
                />
              )}
              <Icon
                className="h-[18px] w-[18px] transition-opacity duration-200"
                style={{
                  color: accent,
                  fill: id === 'history' && active ? `${accent}33` : 'none',
                  opacity: active ? 1 : 0.55,
                  strokeWidth: active ? 2.1 : 1.7,
                }}
              />
              <span style={{ color: active ? accent : '#7c766e' }}>{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
