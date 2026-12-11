import { useState } from 'react';
import { Disc3, Music2, Sparkles, Star, X } from 'lucide-react';
import type { Album } from '../types/models';

const VIBE_TAGS = [
  'No Skips',
  'Late Night',
  'Headphone Album',
  'Instant Classic',
  'Grower',
  'Chill',
];

interface CompleteListenModalProps {
  album: Album;
  spotifyConnected: boolean;
  defaultSaveToGems: boolean;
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
  }) => void;
}

export function CompleteListenModal({
  album,
  spotifyConnected,
  defaultSaveToGems,
  initialRating = 4,
  initialFavoriteTrack = '',
  initialNotes = '',
  submitLabel = 'Complete Today’s Ritual',
  onClose,
  onSave,
}: CompleteListenModalProps) {
  const [rating, setRating] = useState<number>(initialRating);
  const [favoriteTrack, setFavoriteTrack] = useState<string>(initialFavoriteTrack);
  const [saveToGems, setSaveToGems] = useState<boolean>(defaultSaveToGems);
  const [selectedVibes, setSelectedVibes] = useState<string[]>([]);
  const [notes, setNotes] = useState<string>(initialNotes);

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
      saveToGems: Boolean(saveToGems && spotifyConnected && selectedTrackObj?.id),
      notes: `${vibePrefix}${notes.trim()}`.trim(),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="Log album listen"
    >
      <div className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#14131c] p-5 pb-7 shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {album.imageUrl ? (
              <img
                src={album.imageUrl}
                alt={album.name}
                className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/15"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-800">
                <Disc3 className="h-6 w-6 text-zinc-400" />
              </div>
            )}
            <div className="min-w-0">
              <p className="font-mono-num text-[10px] font-medium uppercase tracking-[0.18em] text-amber-400">
                Liner Notes
              </p>
              <h3 className="font-display truncate text-xl text-zinc-100">{album.name}</h3>
              <p className="truncate text-xs text-zinc-400">{album.artistName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-zinc-100"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Star Rating */}
          <div>
            <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-zinc-400">
              Your Rating
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.04] ring-1 ring-white/10 transition active:scale-90"
                  aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                >
                  <Star
                    className={`h-6 w-6 transition-colors ${
                      star <= rating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-zinc-600'
                    }`}
                  />
                </button>
              ))}
              <span className="font-mono-num ml-2 text-sm text-zinc-300">{rating}/5</span>
            </div>
          </div>

          {/* Quick Vibe Chips */}
          <div>
            <label className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-zinc-400">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" />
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
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/50'
                        : 'bg-white/[0.04] text-zinc-400 ring-1 ring-white/10 hover:text-zinc-200'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Favorite Track */}
          <div>
            <label className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-zinc-400">
              <Music2 className="h-3.5 w-3.5" />
              Standout Track (optional)
            </label>
            {album.tracks.length > 0 ? (
              <select
                value={favoriteTrack}
                onChange={(e) => setFavoriteTrack(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0c0b11] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-amber-400/60 focus:outline-none"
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
                className="w-full rounded-xl border border-white/10 bg-[#0c0b11] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-400/60 focus:outline-none"
              />
            )}
            {spotifyConnected && selectedTrackObj && album.source === 'spotify' && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 rounded-xl bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 ring-1 ring-emerald-500/25">
                <input
                  type="checkbox"
                  checked={saveToGems}
                  onChange={(e) => setSaveToGems(e.target.checked)}
                  className="h-4 w-4 accent-emerald-400"
                />
                <span>Also add to my &ldquo;DailySpin Gems&rdquo; Spotify playlist</span>
              </label>
            )}
          </div>

          {/* Listening Notes */}
          <div>
            <label className="mb-2 block text-xs font-medium uppercase tracking-wider text-zinc-400">
              Listening Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="First impressions, where you listened…"
              className="w-full resize-none rounded-xl border border-white/10 bg-[#0c0b11] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-400/60 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-2xl bg-gradient-to-r from-amber-300 via-amber-400 to-orange-500 py-3.5 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/20 transition hover:brightness-105 active:scale-[0.98]"
          >
            {submitLabel}
          </button>
          <p className="text-center font-display text-xs italic text-zinc-500">
            Every album is a vote for deeper listening.
          </p>
        </form>
      </div>
    </div>
  );
}
