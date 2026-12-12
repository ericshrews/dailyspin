import { useEffect, useState } from 'react';
import { Calendar, Disc3, X } from 'lucide-react';
import { diffDays, formatReadableDate } from '../lib/dates';
import type { Album } from '../types/models';

const VIBE_TAGS = [
  'No Skips',
  'Late Night',
  'Headphone Album',
  'Instant Classic',
  'Grower',
  'Chill',
  'High Energy',
  'Cinematic',
  'Sunday Morning',
  'Revisit',
];

const RATING_VERDICTS: Record<number, string> = {
  1: 'Not for me',
  2: 'Mixed bag',
  3: 'Solid spin',
  4: 'Really good',
  5: 'All-timer',
};

interface CompleteListenModalProps {
  album: Album;
  spotifyConnected: boolean;
  defaultSaveToGems: boolean;
  pickDate?: string;
  todayKey?: string;
  initialRating?: number;
  initialFavoriteTrack?: string;
  initialNotes?: string;
  submitLabel?: string;
  onClose: () => void;
  onSave: (payload: {
    rating: number;
    favoriteTrack?: string;
    favoriteTrackId?: string;
    saveToGems: boolean;
    notes: string;
    logDate?: string;
  }) => void;
}

export function CompleteListenModal({
  album,
  spotifyConnected,
  defaultSaveToGems,
  pickDate,
  todayKey,
  initialRating = 4,
  initialFavoriteTrack = '',
  initialNotes = '',
  submitLabel,
  onClose,
  onSave,
}: CompleteListenModalProps) {
  const isRetroactive = Boolean(pickDate && todayKey && pickDate !== todayKey);
  const [logDate, setLogDate] = useState<string>(pickDate ?? todayKey ?? '');
  const [rating, setRating] = useState<number>(initialRating);
  const [favoriteTrack, setFavoriteTrack] = useState<string>(initialFavoriteTrack);
  const [saveToGems, setSaveToGems] = useState<boolean>(defaultSaveToGems);
  const [selectedVibes, setSelectedVibes] = useState<string[]>([]);
  const [notes, setNotes] = useState<string>(initialNotes);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const toggleVibe = (tag: string) => {
    setSelectedVibes((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const selectedTrackObj = album.tracks.find((t) => t.name === favoriteTrack);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const vibePrefix = selectedVibes.length ? `[${selectedVibes.join(' • ')}] ` : '';
    onSave({
      rating,
      favoriteTrack: favoriteTrack.trim() || undefined,
      favoriteTrackId: selectedTrackObj?.id,
      saveToGems: Boolean(saveToGems && spotifyConnected && favoriteTrack.trim()),
      notes: `${vibePrefix}${notes.trim()}`.trim(),
      logDate: logDate || undefined,
    });
  };

  const resolvedSubmitLabel =
    submitLabel ?? (isRetroactive ? 'Save Retroactive Review' : 'Complete Today’s Ritual');

  const pastDateLabel =
    pickDate && todayKey
      ? diffDays(pickDate, todayKey) === 1
        ? `Yesterday (${formatReadableDate(pickDate)})`
        : formatReadableDate(pickDate)
      : '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Log album listen"
      onClick={onClose}
    >
      <div
        className="animate-sleeve-pop max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] border-t border-white/[0.12] bg-[#131218] px-6 pt-3 pb-7 shadow-2xl sm:rounded-3xl sm:border"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Handle */}
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/[0.16] sm:hidden" />

        {/* Header */}
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {album.imageUrl ? (
              <img
                src={album.imageUrl}
                alt={album.name}
                className="h-12 w-12 shrink-0 rounded-2xl object-cover ring-1 ring-white/[0.08]"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/[0.06]">
                <Disc3 className="h-5 w-5 text-[#7c766e]" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#eb6b47]">
                {isRetroactive ? 'Retroactive Review' : 'Complete Spin'}
              </p>
              <h3 className="font-display truncate text-xl text-[#f5f2eb]">{album.name}</h3>
              <p className="truncate text-xs text-[#7c766e]">{album.artistName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-[#7c766e] transition hover:bg-white/[0.08] hover:text-[#f5f2eb]"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Date Selector (only for retroactive reviews) */}
          {isRetroactive && pickDate && todayKey && (
            <div>
              <label className="font-meta mb-2 flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#7c766e]">
                <Calendar className="h-3.5 w-3.5 text-[#e8a838]" />
                Log Date
              </label>
              <div className="grid grid-cols-2 gap-1.5 rounded-full border border-white/[0.08] bg-[#09080c] p-1">
                <button
                  type="button"
                  onClick={() => setLogDate(pickDate)}
                  className={`truncate rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
                    logDate === pickDate
                      ? 'bg-[#e8a838]/20 text-[#f3ca7c]'
                      : 'text-[#7c766e] hover:text-[#c7c0b6]'
                  }`}
                >
                  {pastDateLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setLogDate(todayKey)}
                  className={`truncate rounded-full px-2.5 py-1.5 text-xs font-semibold transition ${
                    logDate === todayKey
                      ? 'bg-[#eb6b47]/20 text-[#f5a68e]'
                      : 'text-[#7c766e] hover:text-[#c7c0b6]'
                  }`}
                >
                  Today
                </button>
              </div>
            </div>
          )}
          {/* Frameless Glowing Rating Stars + Live Verdict */}
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <label className="font-meta text-[11px] font-medium uppercase tracking-[0.12em] text-[#7c766e]">
                Rating
              </label>
              <span className="font-display text-sm italic text-[#e8a838]">
                {RATING_VERDICTS[rating]}{' '}
                <span className="font-meta not-italic text-xs">· {rating}/5</span>
              </span>
            </div>
            <div className="flex items-center justify-between border-y border-white/[0.08] px-1 py-2">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= rating;
                return (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1.5 transition-transform duration-150 hover:scale-110 active:scale-90"
                    aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                  >
                    <svg
                      className={`h-7 w-7 transition-all duration-150 ${
                        active
                          ? 'drop-shadow-[0_0_8px_rgba(232,168,56,0.40)]'
                          : 'opacity-50'
                      }`}
                      viewBox="0 0 24 24"
                      fill={active ? '#e8a838' : 'none'}
                      stroke={active ? '#e8a838' : '#7c766e'}
                      strokeWidth={active ? 1.2 : 1.5}
                      strokeLinejoin="round"
                    >
                      <path d="M12 2.4l2.78 5.64 6.22.9-4.5 4.39 1.06 6.2L12 16.6l-5.56 2.93 1.06-6.2-4.5-4.39 6.22-.9L12 2.4z" />
                    </svg>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Curated Vibe Chips */}
          <div>
            <label className="font-meta mb-2 block text-[11px] font-medium uppercase tracking-[0.12em] text-[#7c766e]">
              Vibe Tags
            </label>
            <div className="flex flex-wrap gap-1.5">
              {VIBE_TAGS.map((tag) => {
                const active = selectedVibes.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleVibe(tag)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'border-[#eb6b47] bg-[#eb6b47]/15 text-[#f5a68e]'
                        : 'border-white/[0.12] text-[#c7c0b6] hover:border-white/25 hover:text-[#f5f2eb]'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Standout Track */}
          <div>
            <label className="font-meta mb-2 block text-[11px] font-medium uppercase tracking-[0.12em] text-[#7c766e]">
              Standout Track (optional)
            </label>
            {album.tracks.length > 0 ? (
              <select
                value={favoriteTrack}
                onChange={(e) => setFavoriteTrack(e.target.value)}
                className="w-full rounded-full border border-white/[0.14] bg-[#09080c] px-4 py-2.5 text-sm text-[#f5f2eb] focus:border-[#eb6b47]/60 focus:outline-none"
              >
                <option value="">Select a standout track…</option>
                {album.tracks.map((track) => (
                  <option key={track.id} value={track.name}>
                    {track.trackNumber}. {track.name}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={favoriteTrack}
                onChange={(e) => setFavoriteTrack(e.target.value)}
                placeholder="Type your standout track…"
                className="w-full rounded-full border border-white/[0.14] bg-[#09080c] px-4 py-2.5 text-sm text-[#f5f2eb] placeholder:text-[#7c766e] focus:border-[#eb6b47]/60 focus:outline-none"
              />
            )}

            {spotifyConnected && favoriteTrack.trim().length > 0 && album.source === 'spotify' && (
              <button
                type="button"
                role="switch"
                aria-checked={saveToGems}
                onClick={() => setSaveToGems((v) => !v)}
                className="mt-2.5 flex w-full items-center justify-between gap-3 rounded-2xl border border-[#4ade80]/25 bg-[#4ade80]/[0.08] px-3.5 py-2.5 text-left text-xs text-[#bbf7d0]"
              >
                <span>Also add to &ldquo;DailySpin Gems&rdquo; playlist</span>
                <span
                  className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
                    saveToGems ? 'bg-[#4ade80]' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-[#fcfbf7] transition-transform ${
                      saveToGems ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            )}
          </div>

          {/* Listening Notes */}
          <div>
            <label className="font-meta mb-2 block text-[11px] font-medium uppercase tracking-[0.12em] text-[#7c766e]">
              Listening Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="First impressions, where you listened…"
              className="w-full resize-none rounded-2xl border border-white/[0.14] bg-[#09080c] px-4 py-2.5 text-sm text-[#f5f2eb] placeholder:text-[#7c766e] focus:border-[#eb6b47]/60 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-full bg-[#eb6b47] py-3.5 text-sm font-semibold text-[#fcfbf7] shadow-lg shadow-[#eb6b47]/20 transition hover:brightness-105 active:scale-[0.98]"
          >
            {resolvedSubmitLabel}
          </button>
          <p className="font-display text-center text-xs italic text-[#7c766e]">
            Every album is a vote for deeper listening.
          </p>
        </form>
      </div>
    </div>
  );
}
