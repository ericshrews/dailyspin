import { useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  ClipboardPaste,
  Disc3,
  Download,
  Loader2,
  Plus,
  Search,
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
          found.find((a) => a.name.toLowerCase() === lower) ?? found[0] ?? null;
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
    <div className="mx-auto max-w-md space-y-5 px-5 pt-4">
      {/* Header */}
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="font-meta text-[11px] font-medium uppercase tracking-[0.16em] text-[#7c766e]">
            Your Crate
          </p>
          <h1 className="font-display text-[30px] leading-tight text-[#f5f2eb]">Artists</h1>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setShowPasteBox((v) => !v);
              setBulkMatches(null);
            }}
            className="flex items-center gap-1.5 rounded-full border border-white/[0.14] px-3 py-1.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/[0.06]"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Paste
          </button>
          {isLiveSpotify ? (
            <button
              type="button"
              onClick={handleLoadSpotifyImport}
              disabled={importing}
              className="flex items-center gap-1.5 rounded-full bg-[#1DB954] px-3.5 py-1.5 text-xs font-semibold text-[#09080c] transition hover:brightness-105 disabled:opacity-50"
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
              className="rounded-full bg-[#1DB954] px-3.5 py-1.5 text-xs font-semibold text-[#09080c] transition hover:brightness-105"
            >
              Spotify
            </button>
          )}
        </div>
      </div>

      {/* Bulk Paste Artist List Panel */}
      {showPasteBox && (
        <section className="space-y-3 rounded-2xl border border-[#6a97ff]/30 bg-[#131218] p-4 shadow-xl">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#f5f2eb]">Paste a List of Artists</h2>
              <p className="mt-0.5 text-xs text-[#7c766e]">
                One artist per line or comma-separated — paste 40+ straight from Notes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowPasteBox(false);
                setBulkMatches(null);
              }}
              className="rounded-full p-1 text-[#7c766e] hover:bg-white/10 hover:text-[#f5f2eb]"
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
            className="w-full resize-none rounded-2xl border border-white/[0.12] bg-[#09080c] p-3 text-sm text-[#f5f2eb] placeholder:text-[#7c766e] focus:border-[#6a97ff]/60 focus:outline-none"
          />

          {bulkStatus && (
            <div className="flex items-center gap-2 text-xs text-[#6a97ff]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{bulkStatus}</span>
            </div>
          )}

          {!bulkMatches ? (
            <button
              type="button"
              disabled={bulkMatching || !pasteText.trim()}
              onClick={handleBulkLookup}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#6a97ff] py-2.5 text-xs font-semibold text-[#09080c] transition hover:brightness-105 disabled:opacity-40"
            >
              {bulkMatching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              {bulkMatching ? 'Finding Artists…' : 'Find Artists'}
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="max-h-52 divide-y divide-white/[0.06] overflow-y-auto pr-1">
                {bulkMatches.map((row, idx) => (
                  <label
                    key={`${row.query}-${idx}`}
                    className={`flex items-center justify-between gap-2.5 py-2.5 text-xs ${
                      row.match ? '' : 'text-red-300'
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
                          className="h-4 w-4 shrink-0 accent-[#6a97ff]"
                        />
                      )}
                      {row.match?.imageUrl && (
                        <img
                          src={row.match.imageUrl}
                          alt={row.match.name}
                          className="h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-white/[0.08]"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#f5f2eb]">
                          {row.match ? row.match.name : row.query}
                        </p>
                        <p className="truncate text-[11px] text-[#7c766e]">
                          {row.alreadyAdded
                            ? 'Already in your crate'
                            : row.match
                              ? row.match.genres.length > 0 &&
                                row.match.genres[0].toLowerCase() !== 'music'
                                ? row.match.genres.slice(0, 2).map(capitalizeGenre).join(' · ')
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
                  className="rounded-full border border-white/[0.14] px-4 py-2 text-xs font-medium text-[#c7c0b6]"
                >
                  Edit List
                </button>
                <button
                  type="button"
                  disabled={bulkAdding || !bulkMatches.some((r) => r.selected)}
                  onClick={handleConfirmBulkAdd}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#6a97ff] py-2 text-xs font-semibold text-[#09080c] disabled:opacity-40"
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

      {/* Quiet Search Input */}
      <form onSubmit={handleArtistSearch} className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 h-4 w-4 -translate-y-1/2 text-[#7c766e]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search any artist…"
          className="w-full rounded-full border border-white/[0.12] bg-[#131218] py-2.5 pr-20 pl-10 text-sm text-[#f5f2eb] placeholder:text-[#7c766e] focus:border-[#6a97ff]/60 focus:outline-none"
        />
        <button
          type="submit"
          disabled={searching || !query.trim()}
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full bg-[#6a97ff] px-3.5 py-1.5 text-xs font-semibold text-[#09080c] transition hover:brightness-105 disabled:opacity-35"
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
        <div className="rounded-2xl border border-[#1DB954]/30 bg-[#131218] p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#4ade80]">
                Your Top &amp; Followed Spotify Artists
              </h2>
              <p className="text-[11px] text-[#7c766e]">
                Tap Add to sync an artist&apos;s studio albums.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setImportCandidates(null)}
              className="text-xs font-medium text-[#c7c0b6] hover:text-[#f5f2eb]"
            >
              Done
            </button>
          </div>
          {importCandidates.length === 0 ? (
            <p className="text-xs text-[#7c766e]">
              No followed or top artists returned by Spotify.
            </p>
          ) : (
            <div className="max-h-64 divide-y divide-white/[0.06] overflow-y-auto pr-1">
              {importCandidates.map((artist) => {
                const alreadyAdded = isArtistAdded(artist);
                const busy = busyArtistId === artist.id;
                return (
                  <div
                    key={artist.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {artist.imageUrl ? (
                        <img
                          src={artist.imageUrl}
                          alt={artist.name}
                          className="h-9 w-9 rounded-full object-cover ring-1 ring-white/[0.08]"
                        />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/[0.06] text-xs font-bold text-[#c7c0b6]">
                          {artist.name[0]}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#f5f2eb]">
                          {artist.name}
                        </p>
                        <p className="truncate text-[11px] text-[#7c766e]">
                          {artist.genres.slice(0, 2).map(capitalizeGenre).join(' · ')}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={alreadyAdded || busy}
                      onClick={() => handleAdd(artist)}
                      className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold ${
                        alreadyAdded
                          ? 'bg-[#4ade80]/15 text-[#4ade80]'
                          : 'bg-[#f5f2eb] text-[#09080c]'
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
        <section className="space-y-1">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <h2 className="font-meta text-[11px] font-medium uppercase tracking-[0.14em] text-[#7c766e]">
              Search Results
            </h2>
            <button
              type="button"
              onClick={() => setSearchResults([])}
              className="text-xs text-[#7c766e] hover:text-[#f5f2eb]"
            >
              Clear
            </button>
          </div>
          <div className="divide-y divide-white/[0.07]">
            {searchResults.map((artist) => {
              const alreadyAdded = isArtistAdded(artist);
              const busy = busyArtistId === artist.id;
              return (
                <div
                  key={artist.id}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {artist.imageUrl ? (
                      <img
                        src={artist.imageUrl}
                        alt={artist.name}
                        className="h-11 w-11 rounded-full object-cover ring-1 ring-white/[0.10]"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.06] text-sm font-semibold text-[#c7c0b6]">
                        {artist.name[0]}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#f5f2eb]">
                        {artist.name}
                      </p>
                      <p className="truncate text-xs text-[#7c766e]">
                        {artist.genres.length > 0 && artist.genres[0].toLowerCase() !== 'music'
                          ? artist.genres.slice(0, 2).map(capitalizeGenre).join(' · ')
                          : 'Artist'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={alreadyAdded || busy}
                    onClick={() => handleAdd(artist)}
                    className={`flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      alreadyAdded
                        ? 'bg-[#4ade80]/15 text-[#4ade80]'
                        : 'bg-[#f5f2eb] text-[#09080c] hover:bg-white'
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
          </div>
        </section>
      )}

      {/* Demo Catalog Suggestions */}
      {!isLiveSpotify && demoAvailable.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-meta text-[11px] font-medium uppercase tracking-[0.14em] text-[#7c766e]">
            Add from Demo Crate
          </h2>
          <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            {demoAvailable.map((artist) => (
              <button
                key={artist.id}
                type="button"
                onClick={() => handleAdd(artist)}
                className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-[#c7c0b6] transition hover:border-[#6a97ff]/50 hover:text-[#f5f2eb]"
              >
                <Plus className="h-3.5 w-3.5 text-[#6a97ff]" />
                <span>{artist.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Open Hairline-Divided Active Roster */}
      <section>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
          <div className="flex items-center gap-1.5">
            <span className="font-meta text-[11px] font-medium uppercase tracking-[0.14em] text-[#7c766e]">
              {artists.length} {artists.length === 1 ? 'Artist' : 'Artists'} ·{' '}
              {albums.filter((a) => a.status === 'unheard').length} Unheard
            </span>
          </div>

          {artists.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSetSort('recent')}
                  className={`transition ${
                    artistSort === 'recent'
                      ? 'font-semibold text-[#f5f2eb]'
                      : 'text-[#7c766e] hover:text-[#c7c0b6]'
                  }`}
                >
                  Recent
                </button>
                <button
                  type="button"
                  onClick={() => handleSetSort('alpha')}
                  className={`transition ${
                    artistSort === 'alpha'
                      ? 'font-semibold text-[#f5f2eb]'
                      : 'text-[#7c766e] hover:text-[#c7c0b6]'
                  }`}
                >
                  A–Z
                </button>
              </div>

              {isLiveSpotify && artists.some((a) => a.source === 'demo') && (
                <button
                  type="button"
                  onClick={onClearDemoArtists}
                  className="rounded-full border border-white/[0.12] px-2.5 py-0.5 text-[11px] text-[#c7c0b6] hover:bg-white/[0.06]"
                >
                  Remove Demo
                </button>
              )}

              {confirmClearAll ? (
                <div className="flex items-center gap-1 rounded-full border border-red-500/40 bg-red-500/15 px-2 py-0.5">
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-1.5 py-0.5 text-[11px] text-[#c7c0b6]"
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
                    Confirm
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(true)}
                  className="text-[11px] text-red-400/80 transition hover:text-red-300"
                >
                  Clear All
                </button>
              )}
            </div>
          )}
        </div>

        {sortedArtists.length === 0 ? (
          <div className="border-b border-white/[0.08] py-10 text-center text-sm text-[#7c766e]">
            No artists in your crate yet. Paste a list or search above to add your first artist.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.08]">
            {sortedArtists.map((artist) => {
              const artistAlbums = albums.filter((a) => a.artistId === artist.id);
              const heardAlbums = artistAlbums.filter(
                (a) => a.status === 'listened' || a.status === 'already_heard',
              );
              const heardCount = heardAlbums.length;
              const totalCount = artistAlbums.length;
              const pct = totalCount > 0 ? Math.round((heardCount / totalCount) * 100) : 0;
              const exploredLabel = formatExploredLabel(artistAlbums);

              return (
                <button
                  key={artist.id}
                  type="button"
                  onClick={() => setSelectedArtistId(artist.id)}
                  className="group flex w-full items-start gap-3.5 py-3.5 text-left transition hover:bg-white/[0.02]"
                >
                  {artist.imageUrl ? (
                    <img
                      src={artist.imageUrl}
                      alt={artist.name}
                      className="mt-0.5 h-12 w-12 shrink-0 rounded-full object-cover ring-1 ring-white/[0.12]"
                    />
                  ) : (
                    <div className="mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-base font-semibold text-[#c7c0b6]">
                      {artist.name[0]}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="truncate text-[15px] font-semibold text-[#f5f2eb] group-hover:text-white">
                        {artist.name}
                      </h3>
                      <span className="font-meta shrink-0 text-xs text-[#7c766e]">
                        {heardCount}/{totalCount}
                      </span>
                    </div>
                    {artist.genres.length > 0 && (
                      <p className="mt-0.5 truncate text-xs text-[#7c766e]">
                        {artist.genres.slice(0, 2).map(capitalizeGenre).join(' · ')}
                      </p>
                    )}

                    {/* Mini Listened Cover Icons + Dynamic Explored Label */}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {heardAlbums.slice(0, 8).map((alb) => (
                        <div
                          key={alb.id}
                          title={alb.name}
                          className="h-5 w-5 overflow-hidden rounded-[6px] ring-1 ring-white/[0.08]"
                        >
                          {alb.imageUrl ? (
                            <img
                              src={alb.imageUrl}
                              alt={alb.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-white/[0.06]">
                              <Disc3 className="h-3 w-3 text-[#7c766e]" />
                            </div>
                          )}
                        </div>
                      ))}
                      {heardAlbums.length > 8 && (
                        <span className="font-meta text-[10px] text-[#7c766e]">
                          +{heardAlbums.length - 8}
                        </span>
                      )}
                      <span className="font-meta text-[10px] text-[#7c766e]">
                        {exploredLabel}
                      </span>
                    </div>

                    {/* Cobalt Progress Bar */}
                    <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-white/[0.07]">
                      <div
                        className="h-full rounded-full bg-[#6a97ff] transition-all duration-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <ChevronRight className="h-4 w-4 shrink-0 self-center text-[#7c766e]/70 transition group-hover:translate-x-0.5 group-hover:text-[#c7c0b6]" />
                </button>
              );
            })}
          </div>
        )}

        {sortedArtists.length > 0 && (
          <p className="pt-3 text-center text-xs text-[#7c766e]">
            Tap any artist for discography breakdown, Sync &amp; Remove
          </p>
        )}
      </section>

      {selectedArtistId &&
        (() => {
          const activeArtist = artists.find((a) => a.id === selectedArtistId);
          if (!activeArtist) return null;
          return (
            <ArtistDetailModal
              artist={activeArtist}
              albums={albums.filter((a) => a.artistId === activeArtist.id)}
              busy={busyArtistId === activeArtist.id}
              onSync={handleSync}
              onRemove={onRemoveArtist}
              onClose={() => setSelectedArtistId(null)}
            />
          );
        })()}
    </div>
  );
}
