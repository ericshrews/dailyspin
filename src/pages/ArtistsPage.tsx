import { useMemo, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Disc3,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { ArtistDetailModal } from '../components/ArtistDetailModal';
import { getDemoCatalog } from '../data/demoCatalog';
import { searchCatalogArtists } from '../lib/catalogApi';
import { capitalizeGenre, formatExploredLabel } from '../lib/recommender';
import { fetchUserSpotifyArtists, searchSpotifyArtists } from '../lib/spotifyApi';
import type { Album, AppSettings, Artist } from '../types/models';

interface ArtistsPageProps {
  artists: Artist[];
  albums: Album[];
  settings: AppSettings;
  spotifyConnected: boolean;
  onAddArtist: (artist: Artist) => Promise<void>;
  onRemoveArtist: (artistId: string) => Promise<void>;
  onSyncArtist: (artist: Artist) => Promise<void>;
  onClearDemoArtists: () => Promise<void>;
  onClearAllArtists: () => Promise<void>;
  onGoToSettings: () => void;
}

interface BulkMatchRow {
  query: string;
  match: Artist | null;
  selected: boolean;
  alreadyAdded: boolean;
}

export function ArtistsPage({
  artists,
  albums,
  settings,
  spotifyConnected,
  onAddArtist,
  onRemoveArtist,
  onSyncArtist,
  onClearDemoArtists,
  onClearAllArtists,
  onGoToSettings,
}: ArtistsPageProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<Artist[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importCandidates, setImportCandidates] = useState<Artist[] | null>(null);
  const [busyArtistId, setBusyArtistId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);
  const [artistSort, setArtistSort] = useState<'recent' | 'alpha'>(() =>
    localStorage.getItem('dailyspin_artist_sort') === 'alpha' ? 'alpha' : 'recent',
  );

  const handleSetSort = (next: 'recent' | 'alpha') => {
    setArtistSort(next);
    localStorage.setItem('dailyspin_artist_sort', next);
  };

  const sortedArtists = useMemo(() => {
    const copy = [...artists];
    if (artistSort === 'alpha') {
      return copy.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    }
    return copy.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  }, [artists, artistSort]);

  // Bulk Paste List state
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [bulkStatus, setBulkStatus] = useState<string | null>(null);
  const [bulkMatching, setBulkMatching] = useState(false);
  const [bulkAdding, setBulkAdding] = useState(false);
  const [bulkMatches, setBulkMatches] = useState<BulkMatchRow[] | null>(null);

  const isLiveSpotify = settings.mode === 'spotify' && spotifyConnected;
  const addedIds = useMemo(() => new Set(artists.map((a) => a.id)), [artists]);
  const addedNames = useMemo(
    () => new Set(artists.map((a) => a.name.trim().toLowerCase())),
    [artists],
  );
  const isArtistAdded = (artist: Artist) =>
    addedIds.has(artist.id) || addedNames.has(artist.name.trim().toLowerCase());

  const demoAvailable = useMemo(() => {
    const allDemo = getDemoCatalog().artists;
    const q = query.trim().toLowerCase();
    return allDemo.filter(
      (a) =>
        !addedIds.has(a.id) &&
        (!q ||
          a.name.toLowerCase().includes(q) ||
          a.genres.some((g) => g.toLowerCase().includes(q))),
    );
  }, [addedIds, query]);

  const searchLiveArtists = async (term: string): Promise<Artist[]> => {
    // Primary: Deezer catalog via Cloudflare Worker (0 Spotify quota!)
    const catalogResults = await searchCatalogArtists(term);
    if (catalogResults !== null) {
      return catalogResults;
    }
    // Fallback on static hosts without Worker: Spotify Search API
    if (isLiveSpotify) {
      return searchSpotifyArtists(settings.spotifyClientId, term);
    }
    return [];
  };

  const handleArtistSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;

    setSearching(true);
    setSearchError(null);
    try {
      const results = await searchLiveArtists(query);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError(`No artists found matching "${query.trim()}".`);
      }
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setSearching(false);
    }
  };

  const handleLoadSpotifyImport = async () => {
    setImporting(true);
    setSearchError(null);
    try {
      const candidates = await fetchUserSpotifyArtists(settings.spotifyClientId);
      setImportCandidates(candidates);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Could not fetch Spotify artists');
    } finally {
      setImporting(false);
    }
  };

  const handleBulkLookup = async () => {
    const names = Array.from(
      new Set(
        pasteText
          .split(/[\n,;]+/)
          .map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim())
          .filter(Boolean),
      ),
    );
    if (names.length === 0) return;

    setBulkMatching(true);
    setBulkMatches(null);
    setSearchError(null);
    const rows: BulkMatchRow[] = [];

    try {
      for (let i = 0; i < names.length; i++) {
        const name = names[i];
        setBulkStatus(`Matching ${i + 1} / ${names.length}: ${name}…`);
        const found = await searchLiveArtists(name);
        const lower = name.toLowerCase();
        const best =
          found.find((a) => a.name.toLowerCase() === lower) ??
          found[0] ??
          null;
        const already = best ? isArtistAdded(best) : false;
        rows.push({
          query: name,
          match: best,
          selected: Boolean(best) && !already,
          alreadyAdded: already,
        });
      }
      setBulkMatches(rows);
      setBulkStatus(null);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'Bulk artist lookup failed.');
      setBulkStatus(null);
    } finally {
      setBulkMatching(false);
    }
  };

  const handleConfirmBulkAdd = async () => {
    if (!bulkMatches) return;
    const toAdd = bulkMatches.filter((r) => r.selected && r.match).map((r) => r.match!);
    if (toAdd.length === 0) return;

    setBulkAdding(true);
    setSearchError(null);
    const failedNames: string[] = [];
    try {
      for (let i = 0; i < toAdd.length; i++) {
        setBulkStatus(`Syncing ${i + 1} / ${toAdd.length}: ${toAdd[i].name}…`);
        try {
          await onAddArtist(toAdd[i]);
        } catch {
          failedNames.push(toAdd[i].name);
        }
      }
      if (failedNames.length > 0) {
        setSearchError(
          `Added ${toAdd.length - failedNames.length}/${toAdd.length} artists. Could not sync: ${failedNames.join(', ')}.`,
        );
      } else {
        setPasteText('');
        setBulkMatches(null);
        setShowPasteBox(false);
      }
    } finally {
      setBulkStatus(null);
      setBulkAdding(false);
    }
  };

  const handleAdd = async (artist: Artist) => {
    setBusyArtistId(artist.id);
    setSearchError(null);
    try {
      await onAddArtist(artist);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : `Could not add ${artist.name}.`);
    } finally {
      setBusyArtistId(null);
    }
  };

  const handleSync = async (artist: Artist) => {
    setBusyArtistId(artist.id);
    setSearchError(null);
    try {
      await onSyncArtist(artist);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : `Could not sync ${artist.name}.`);
    } finally {
      setBusyArtistId(null);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 pt-4">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="font-mono-num text-[10px] font-medium uppercase tracking-[0.18em] text-zinc-500">
            Your Crate
          </p>
          <h1 className="font-display text-3xl text-zinc-100">Artists</h1>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setShowPasteBox((v) => !v);
              setBulkMatches(null);
            }}
            className="flex items-center gap-1.5 rounded-full bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 ring-1 ring-amber-400/35 transition hover:bg-amber-400/25"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Paste List
          </button>
          {isLiveSpotify ? (
            <button
              type="button"
              onClick={handleLoadSpotifyImport}
              disabled={importing}
              className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {importing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Spotify
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoToSettings}
              className="rounded-full bg-white/[0.06] px-3 py-1.5 text-[11px] font-medium text-zinc-300 ring-1 ring-white/10 hover:bg-white/10"
            >
              Connect →
            </button>
          )}
        </div>
      </div>

      {/* Bulk Paste Artist List Panel */}
      {showPasteBox && (
        <section className="space-y-3 rounded-3xl border border-amber-400/30 bg-[#14131c] p-4 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-amber-200">Paste a List of Artists</h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                One artist per line or comma-separated — paste 40+ straight from Notes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowPasteBox(false);
                setBulkMatches(null);
              }}
              className="rounded-full p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
              aria-label="Close paste panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <textarea
            rows={4}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={'Radiohead\nKhruangbin\nKendrick Lamar\nFKA twigs'}
            className="w-full resize-none rounded-2xl border border-white/10 bg-[#0b0a10] p-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-400/50 focus:outline-none"
          />

          {bulkStatus && (
            <div className="flex items-center gap-2 text-xs text-amber-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{bulkStatus}</span>
            </div>
          )}

          {!bulkMatches ? (
            <button
              type="button"
              disabled={bulkMatching || !pasteText.trim()}
              onClick={handleBulkLookup}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-300 to-orange-500 py-2.5 text-xs font-bold text-zinc-950 disabled:opacity-40"
            >
              {bulkMatching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              {bulkMatching ? 'Finding Artists…' : 'Find Artists'}
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                {bulkMatches.map((row, idx) => (
                  <label
                    key={`${row.query}-${idx}`}
                    className={`flex items-center justify-between gap-2.5 rounded-xl p-2.5 text-xs ${
                      row.match ? 'bg-black/30' : 'bg-red-500/10 text-red-200'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {row.match && !row.alreadyAdded && (
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={() =>
                            setBulkMatches((prev) =>
                              prev
                                ? prev.map((r, i) =>
                                    i === idx ? { ...r, selected: !r.selected } : r,
                                  )
                                : null,
                            )
                          }
                          className="h-4 w-4 shrink-0 accent-amber-400"
                        />
                      )}
                      {row.match?.imageUrl && (
                        <img
                          src={row.match.imageUrl}
                          alt={row.match.name}
                          className="h-8 w-8 shrink-0 rounded-lg object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-zinc-100">
                          {row.match ? row.match.name : row.query}
                        </p>
                        <p className="truncate text-[11px] text-zinc-400">
                          {row.alreadyAdded
                            ? 'Already in your crate'
                            : row.match
                              ? row.match.genres.length > 0 &&
                                row.match.genres[0].toLowerCase() !== 'music'
                                ? row.match.genres.slice(0, 2).map(capitalizeGenre).join(' • ')
                                : 'Ready to sync'
                              : 'No artist match found'}
                        </p>
                      </div>
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBulkMatches(null)}
                  className="rounded-xl bg-white/[0.06] px-3.5 py-2.5 text-xs font-medium text-zinc-300"
                >
                  Edit List
                </button>
                <button
                  type="button"
                  disabled={bulkAdding || !bulkMatches.some((r) => r.selected)}
                  onClick={handleConfirmBulkAdd}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-500 py-2.5 text-xs font-bold text-zinc-950 disabled:opacity-40"
                >
                  {bulkAdding ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Add {bulkMatches.filter((r) => r.selected).length} Artist
                  {bulkMatches.filter((r) => r.selected).length === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Search Bar */}
      <form onSubmit={handleArtistSearch} className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search any artist…"
          className="w-full rounded-2xl border border-white/10 bg-[#14141b] py-3 pl-10 pr-20 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none"
        />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-semibold text-zinc-950 disabled:opacity-40"
        >
          {searching ? '…' : 'Search'}
        </button>
      </form>

      {searchError && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
          {searchError}
        </div>
      )}

      {/* Spotify Bulk Import Drawer */}
      {importCandidates && (
        <div className="rounded-2xl border border-emerald-500/25 bg-[#131817] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-emerald-200">
                Your Top &amp; Followed Spotify Artists
              </h2>
              <p className="text-[11px] text-zinc-400">
                Tap + to add artists and sync their studio albums.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setImportCandidates(null)}
              className="text-xs text-zinc-400 hover:text-zinc-200"
            >
              Done
            </button>
          </div>
          {importCandidates.length === 0 ? (
            <p className="text-xs text-zinc-400">No followed or top artists returned by Spotify.</p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {importCandidates.map((artist) => {
                const alreadyAdded = isArtistAdded(artist);
                const busy = busyArtistId === artist.id;
                return (
                  <div
                    key={artist.id}
                    className="flex items-center justify-between gap-3 rounded-xl bg-black/30 p-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {artist.imageUrl ? (
                        <img
                          src={artist.imageUrl}
                          alt={artist.name}
                          className="h-9 w-9 rounded-full object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-zinc-800 text-xs font-bold text-zinc-400">
                          {artist.name[0]}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-zinc-100">{artist.name}</p>
                        <p className="truncate text-[11px] text-zinc-500">
                          {artist.genres.slice(0, 2).map(capitalizeGenre).join(' • ')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded || busy}
                      onClick={() => handleAdd(artist)}
                      className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                        alreadyAdded
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-400 text-zinc-950'
                      }`}
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : alreadyAdded ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Added
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" /> Add
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Search Results */}
      {searchResults.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Search Results
            </h2>
            <button
              type="button"
              onClick={() => setSearchResults([])}
              className="text-xs text-zinc-500 hover:text-zinc-300"
            >
              Clear
            </button>
          </div>
          {searchResults.map((artist) => {
            const alreadyAdded = isArtistAdded(artist);
            const busy = busyArtistId === artist.id;
            return (
              <div
                key={artist.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#14141b] p-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {artist.imageUrl ? (
                    <img
                      src={artist.imageUrl}
                      alt={artist.name}
                      className="h-11 w-11 rounded-full object-cover ring-1 ring-white/10"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-800 text-sm font-semibold text-zinc-300">
                      {artist.name[0]}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-zinc-100">{artist.name}</p>
                    <p className="truncate text-xs text-zinc-500">
                      {artist.genres.slice(0, 2).map(capitalizeGenre).join(' • ')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={alreadyAdded || busy}
                  onClick={() => handleAdd(artist)}
                  className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                    alreadyAdded
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-amber-400 text-zinc-950 hover:brightness-105'
                  }`}
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : alreadyAdded ? (
                    <>
                      <Check className="h-3.5 w-3.5" /> Added
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-3.5 w-3.5" /> Add
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </section>
      )}

      {/* Demo Catalog Suggestions */}
      {!isLiveSpotify && demoAvailable.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Add from Demo Crate
          </h2>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {demoAvailable.map((artist) => (
              <button
                key={artist.id}
                type="button"
                onClick={() => handleAdd(artist)}
                className="flex shrink-0 items-center gap-2 rounded-full border border-white/10 bg-[#14141b] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-amber-400/40 hover:bg-white/[0.06]"
              >
                <Plus className="h-3.5 w-3.5 text-amber-400" />
                <span>{artist.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Active Roster */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Active Roster ({artists.length})
            </h2>
            <span className="font-mono-num text-[11px] text-zinc-500">
              • {albums.filter((a) => a.status === 'unheard').length} unheard
            </span>
          </div>

          {artists.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center rounded-full bg-white/[0.05] p-0.5 text-[11px] ring-1 ring-white/10">
                <button
                  type="button"
                  onClick={() => handleSetSort('recent')}
                  className={`rounded-full px-2 py-0.5 font-medium transition ${
                    artistSort === 'recent'
                      ? 'bg-amber-400 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Recent
                </button>
                <button
                  type="button"
                  onClick={() => handleSetSort('alpha')}
                  className={`rounded-full px-2 py-0.5 font-medium transition ${
                    artistSort === 'alpha'
                      ? 'bg-amber-400 text-zinc-950 font-semibold'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  A–Z
                </button>
              </div>
              {isLiveSpotify && artists.some((a) => a.source === 'demo') && (
                <button
                  type="button"
                  onClick={onClearDemoArtists}
                  className="rounded-full bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-300 ring-1 ring-white/10 hover:bg-white/10"
                >
                  Remove Demo
                </button>
              )}
              {confirmClearAll ? (
                <div className="flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-1.5 py-0.5 text-[11px] text-zinc-300"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setConfirmClearAll(false);
                      await onClearAllArtists();
                    }}
                    className="rounded-full bg-red-500 px-2.5 py-0.5 text-[11px] font-semibold text-white"
                  >
                    Confirm Clear
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="rounded-full border border-red-500/25 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-300 hover:bg-red-500/20"
                >
                  Clear All
                </button>
              )}
            </div>
          )}
        </div>

        {sortedArtists.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-zinc-500">
            No artists in your crate yet. Paste a list or search above to add your first artist.
          </div>
        ) : (
          sortedArtists.map((artist) => {
            const artistAlbums = albums.filter((a) => a.artistId === artist.id);
            const heardAlbums = artistAlbums.filter(
              (a) => a.status === 'listened' || a.status === 'already_heard',
            );
            const heardCount = heardAlbums.length;
            const totalCount = artistAlbums.length;
            const pct = totalCount > 0 ? Math.round((heardCount / totalCount) * 100) : 0;
            const busy = busyArtistId === artist.id;
            const exploredLabel = formatExploredLabel(artistAlbums);

            return (
              <div
                key={artist.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedArtistId(artist.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedArtistId(artist.id);
                  }
                }}
                className="cursor-pointer rounded-2xl border border-white/[0.08] bg-[#14141b] p-3.5 transition hover:border-amber-400/30 active:scale-[0.99]"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {artist.imageUrl ? (
                      <img
                        src={artist.imageUrl}
                        alt={artist.name}
                        className="h-12 w-12 rounded-xl object-cover ring-1 ring-white/10"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-800 text-base font-semibold text-zinc-300">
                        {artist.name[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-semibold text-zinc-100">{artist.name}</h3>
                      <p className="truncate text-xs text-zinc-500">
                        {artist.genres.slice(0, 2).map(capitalizeGenre).join(' • ')}
                      </p>
                    </div>
                  </div>

                  <div
                    className="flex shrink-0 items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {confirmRemoveId === artist.id ? (
                      <div className="flex items-center gap-1 rounded-xl border border-red-500/35 bg-red-500/15 px-2 py-1">
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(null)}
                          className="rounded-lg px-2 py-1 text-[11px] font-medium text-zinc-300 hover:bg-white/10"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            setConfirmRemoveId(null);
                            await onRemoveArtist(artist.id);
                          }}
                          className="rounded-lg bg-red-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-400"
                        >
                          Remove
                        </button>
                      </div>
                    ) : (
                      <>
                        {artist.source === 'spotify' && (
                          <button
                            type="button"
                            onClick={() => handleSync(artist)}
                            disabled={busy}
                            title="Sync discography"
                            className="rounded-xl p-2 text-zinc-400 transition hover:bg-white/[0.06] hover:text-zinc-200 disabled:opacity-50"
                          >
                            <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveId(artist.id)}
                          title="Remove artist"
                          className="rounded-xl p-2 text-zinc-500 transition hover:bg-red-500/10 hover:text-red-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Discography Progress */}
                <div className="mt-3">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="text-zinc-500">{exploredLabel}</span>
                    <span className="font-mono-num text-zinc-300">
                      {heardCount} / {totalCount}
                    </span>
                  </div>

                  {heardAlbums.length > 0 && (
                    <div className="mb-2 flex flex-wrap items-center gap-1.5">
                      {heardAlbums.slice(0, 9).map((alb) => (
                        <div
                          key={alb.id}
                          title={alb.name}
                          className="h-6 w-6 overflow-hidden rounded-md ring-1 ring-amber-400/45"
                        >
                          {alb.imageUrl ? (
                            <img
                              src={alb.imageUrl}
                              alt={alb.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-zinc-800">
                              <Disc3 className="h-3.5 w-3.5 text-amber-300" />
                            </div>
                          )}
                        </div>
                      ))}
                      {heardAlbums.length > 9 && (
                        <span className="font-mono-num rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-zinc-400">
                          +{heardAlbums.length - 9}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-400 to-orange-500 transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </section>

      {selectedArtistId && (() => {
        const activeArtist = artists.find((a) => a.id === selectedArtistId);
        if (!activeArtist) return null;
        return (
          <ArtistDetailModal
            artist={activeArtist}
            albums={albums.filter((a) => a.artistId === activeArtist.id)}
            onClose={() => setSelectedArtistId(null)}
          />
        );
      })()}
    </div>
  );
}
