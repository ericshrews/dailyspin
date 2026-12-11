import { useEffect, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Disc3, X } from 'lucide-react';
import { capitalizeGenre, getAlbumReleaseType } from '../lib/recommender';
import type { Album, Artist, ReleaseType } from '../types/models';

interface ArtistDetailModalProps {
  artist: Artist;
  albums: Album[];
  onClose: () => void;
}

interface CategoryConfig {
  key: ReleaseType;
  label: string;
  barClass: string;
  badgeClass: string;
}

const CATEGORIES: CategoryConfig[] = [
  {
    key: 'album',
    label: 'Albums',
    barClass: 'from-amber-400 to-orange-500',
    badgeClass: 'text-amber-300 bg-amber-400/10 ring-amber-400/25',
  },
  {
    key: 'ep',
    label: 'EPs',
    barClass: 'from-violet-400 to-fuchsia-500',
    badgeClass: 'text-violet-300 bg-violet-400/10 ring-violet-400/25',
  },
  {
    key: 'single',
    label: 'Singles',
    barClass: 'from-emerald-400 to-teal-500',
    badgeClass: 'text-emerald-300 bg-emerald-400/10 ring-emerald-400/25',
  },
];

function isHeard(album: Album): boolean {
  return album.status === 'listened' || album.status === 'already_heard';
}

export function ArtistDetailModal({ artist, albums, onClose }: ArtistDetailModalProps) {
  const [expandedKey, setExpandedKey] = useState<ReleaseType | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const grouped: Record<ReleaseType, Album[]> = {
    album: [],
    ep: [],
    single: [],
  };

  for (const alb of albums) {
    grouped[getAlbumReleaseType(alb)].push(alb);
  }

  for (const key of ['album', 'ep', 'single'] as ReleaseType[]) {
    grouped[key].sort((a, b) => (b.popularityScore || 0) - (a.popularityScore || 0));
  }

  const totalHeard = albums.filter(isHeard).length;
  const totalCount = albums.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`${artist.name} discography breakdown`}
      onClick={onClose}
    >
      <div
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#14131c] p-5 pb-7 shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {artist.imageUrl ? (
              <img
                src={artist.imageUrl}
                alt={artist.name}
                className="h-14 w-14 shrink-0 rounded-2xl object-cover ring-1 ring-white/15"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-zinc-800 text-lg font-semibold text-zinc-300">
                {artist.name[0]}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-mono-num text-[10px] font-medium uppercase tracking-[0.18em] text-amber-400">
                Discography Crate
              </p>
              <h2 className="font-display truncate text-2xl text-zinc-100">{artist.name}</h2>
              <p className="truncate text-xs text-zinc-400">
                {artist.genres.slice(0, 2).map(capitalizeGenre).join(' • ')} •{' '}
                <span className="font-mono-num text-zinc-300">
                  {totalHeard}/{totalCount} explored
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
            aria-label="Close artist breakdown"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* All 3 Category Progress Cards */}
        <div className="space-y-3">
          {CATEGORIES.map((cat) => {
            const list = grouped[cat.key];
            const heard = list.filter(isHeard);
            const count = list.length;
            const pct = count > 0 ? Math.round((heard.length / count) * 100) : 0;
            const isExpanded = expandedKey === cat.key;

            return (
              <div
                key={cat.key}
                className="rounded-2xl border border-white/[0.08] bg-[#0e0d14] p-3.5"
              >
                <button
                  type="button"
                  disabled={count === 0}
                  onClick={() =>
                    setExpandedKey((prev) => (prev === cat.key ? null : cat.key))
                  }
                  className="flex w-full items-center justify-between gap-2 text-left disabled:cursor-default"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${cat.badgeClass}`}
                    >
                      {cat.label}
                    </span>
                    {count === 0 && (
                      <span className="text-[11px] text-zinc-600">None in crate</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-num text-xs text-zinc-300">
                      {heard.length} / {count}
                    </span>
                    {count > 0 &&
                      (isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5 text-zinc-500" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-zinc-500" />
                      ))}
                  </div>
                </button>

                {/* Small cover art icons for listened releases above the progress bar */}
                {heard.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {heard.map((alb) => (
                      <div
                        key={alb.id}
                        title={alb.name}
                        className="relative h-8 w-8 overflow-hidden rounded-lg ring-1 ring-amber-400/50 shadow-sm"
                      >
                        {alb.imageUrl ? (
                          <img
                            src={alb.imageUrl}
                            alt={alb.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-zinc-800">
                            <Disc3 className="h-4 w-4 text-amber-300" />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Individual Progress Bar */}
                <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${cat.barClass} transition-all duration-500`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Optional expandable release list */}
                {isExpanded && count > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-2.5">
                    {list.map((alb) => {
                      const done = isHeard(alb);
                      const year = (alb.releaseDate || '').slice(0, 4);
                      return (
                        <div
                          key={alb.id}
                          className="flex items-center justify-between gap-2.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {alb.imageUrl ? (
                              <img
                                src={alb.imageUrl}
                                alt={alb.name}
                                className={`h-6 w-6 shrink-0 rounded-md object-cover ${
                                  done ? 'ring-1 ring-amber-400/50' : 'opacity-65'
                                }`}
                              />
                            ) : (
                              <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-zinc-800">
                                <Disc3 className="h-3 w-3 text-zinc-500" />
                              </div>
                            )}
                            <span
                              className={`truncate ${
                                done ? 'font-medium text-zinc-100' : 'text-zinc-400'
                              }`}
                            >
                              {alb.name}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {year && (
                              <span className="font-mono-num text-[10px] text-zinc-500">
                                {year}
                              </span>
                            )}
                            {done && (
                              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-300">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
