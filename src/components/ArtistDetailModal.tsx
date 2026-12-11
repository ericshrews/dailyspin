import { useEffect, useState } from 'react';
import { Disc3, Loader2, RefreshCw, Trash2, X } from 'lucide-react';
import { capitalizeGenre, getAlbumReleaseType } from '../lib/recommender';
import type { Album, Artist, ReleaseType } from '../types/models';

interface ArtistDetailModalProps {
  artist: Artist;
  albums: Album[];
  busy?: boolean;
  onSync?: (artist: Artist) => Promise<void>;
  onRemove?: (artistId: string) => Promise<void>;
  onClose: () => void;
}

interface CategoryConfig {
  key: ReleaseType;
  label: string;
  color: string;
}

const CATEGORIES: CategoryConfig[] = [
  { key: 'album', label: 'Albums', color: '#eb6b47' },
  { key: 'ep', label: 'EPs', color: '#6a97ff' },
  { key: 'single', label: 'Singles', color: '#4ade80' },
];

function isHeard(album: Album): boolean {
  return album.status === 'listened' || album.status === 'already_heard';
}

export function ArtistDetailModal({
  artist,
  albums,
  busy = false,
  onSync,
  onRemove,
  onClose,
}: ArtistDetailModalProps) {
  const [confirmRemove, setConfirmRemove] = useState(false);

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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label={`${artist.name} discography breakdown`}
      onClick={onClose}
    >
      <div
        className="animate-sleeve-pop max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] border-t border-white/[0.12] bg-[#131218] px-6 pt-3 pb-7 shadow-2xl sm:rounded-3xl sm:border"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/[0.16] sm:hidden" />

        {/* Header */}
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            {artist.imageUrl ? (
              <img
                src={artist.imageUrl}
                alt={artist.name}
                className="h-14 w-14 shrink-0 rounded-full object-cover ring-1 ring-white/[0.12]"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-lg font-semibold text-[#c7c0b6]">
                {artist.name[0]}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-meta text-[11px] font-medium uppercase tracking-[0.14em] text-[#6a97ff]">
                Discography
              </p>
              <h2 className="font-display truncate text-2xl text-[#f5f2eb]">{artist.name}</h2>
              <p className="truncate text-xs text-[#7c766e]">
                {artist.genres.length > 0 && (
                  <>
                    {artist.genres.slice(0, 2).map(capitalizeGenre).join(' · ')} ·{' '}
                  </>
                )}
                <span className="font-meta text-[#c7c0b6]">
                  {totalHeard}/{totalCount} explored
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#7c766e] transition hover:bg-white/[0.08] hover:text-[#f5f2eb]"
            aria-label="Close artist breakdown"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Hairline-Separated Category Breakdown (Spoiler-Free: Explored Releases Only) */}
        <div className="divide-y divide-white/[0.08]">
          {CATEGORIES.map((cat) => {
            const list = grouped[cat.key];
            const heard = list.filter(isHeard);
            const count = list.length;
            const unheardCount = Math.max(0, count - heard.length);
            const pct = count > 0 ? Math.round((heard.length / count) * 100) : 0;

            return (
              <div key={cat.key} className="py-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#f5f2eb]">{cat.label}</span>
                  <span className="font-meta text-[#7c766e]">
                    {heard.length} / {count}
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="mb-3 h-[4px] w-full overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, backgroundColor: cat.color }}
                  />
                </div>

                {/* Listened Releases Only (Neutral Cover Edge, Colored Year, No Dot/Checkmark) */}
                {heard.length > 0 ? (
                  <>
                    <div className="space-y-2">
                      {heard.map((alb) => {
                        const year = (alb.releaseDate || '').slice(0, 4);
                        return (
                          <div
                            key={alb.id}
                            className="flex items-center justify-between gap-2.5 text-xs"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              {alb.imageUrl ? (
                                <img
                                  src={alb.imageUrl}
                                  alt={alb.name}
                                  className="h-7 w-7 shrink-0 rounded-[6px] object-cover ring-1 ring-white/[0.08]"
                                />
                              ) : (
                                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] bg-white/[0.06]">
                                  <Disc3 className="h-3.5 w-3.5 text-[#7c766e]" />
                                </div>
                              )}
                              <span className="truncate font-medium text-[#f5f2eb]">
                                {alb.name}
                              </span>
                            </div>
                            {year && (
                              <span
                                className="font-meta shrink-0 text-[11px] font-semibold"
                                style={{ color: cat.color }}
                              >
                                {year}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    {unheardCount > 0 && (
                      <p className="mt-2.5 text-[11px] italic text-[#7c766e]">
                        + {unheardCount} unheard waiting in your crate
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-xs italic text-[#7c766e]">
                    {count > 0
                      ? `${count} unheard waiting in your crate`
                      : 'None in crate'}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* Sync & Remove Actions Tucked Cleanly Inside Detail Sheet */}
        {(onSync || onRemove) && (
          <div className="mt-2 border-t border-white/[0.08] pt-4">
            {confirmRemove ? (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5">
                <span className="text-xs text-red-200">
                  Remove {artist.name} from crate?
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(false)}
                    className="rounded-full px-3 py-1 text-xs text-[#c7c0b6] hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmRemove(false);
                      if (onRemove) {
                        await onRemove(artist.id);
                      }
                      onClose();
                    }}
                    className="rounded-full bg-red-500 px-3.5 py-1 text-xs font-semibold text-white hover:bg-red-400"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={`grid gap-2.5 ${
                  artist.source === 'spotify' && onSync && onRemove
                    ? 'grid-cols-2'
                    : 'grid-cols-1'
                }`}
              >
                {artist.source === 'spotify' && onSync && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onSync(artist)}
                    className="flex items-center justify-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.04] py-2.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/[0.09] disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    {busy ? 'Syncing…' : 'Sync Discography'}
                  </button>
                )}
                {onRemove && (
                  <button
                    type="button"
                    onClick={() => setConfirmRemove(true)}
                    className="flex items-center justify-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/[0.08] py-2.5 text-xs font-medium text-red-300 transition hover:bg-red-500/15"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove Artist
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
