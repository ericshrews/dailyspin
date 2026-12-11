import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  LogOut,
  RotateCcw,
  Sliders,
  Upload,
} from 'lucide-react';
import type { CloudSyncStatus } from '../lib/cloudSync';
import { getRedirectUri, startSpotifyLogin } from '../lib/spotifyAuth';
import type { AppSettings, PopularityWeight } from '../types/models';

interface SettingsPageProps {
  settings: AppSettings;
  spotifyConnected: boolean;
  cloudStatus: CloudSyncStatus;
  cloudMessage: string | null;
  lastCloudSyncAt: string | null;
  onCloudSyncNow: () => Promise<void>;
  onSyncGemsPlaylist: () => Promise<string>;
  onUpdateSettings: (next: AppSettings) => void;
  onDisconnectSpotify: () => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => Promise<void>;
  onResetAll: () => Promise<void>;
}

export function SettingsPage({
  settings,
  spotifyConnected,
  cloudStatus,
  cloudMessage,
  lastCloudSyncAt,
  onCloudSyncNow,
  onSyncGemsPlaylist,
  onUpdateSettings,
  onDisconnectSpotify,
  onExportBackup,
  onImportBackup,
  onResetAll,
}: SettingsPageProps) {
  const [clientIdDraft, setClientIdDraft] = useState(settings.spotifyClientId);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [syncingGems, setSyncingGems] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleSyncGems = async () => {
    setSyncingGems(true);
    setStatusMsg(null);
    try {
      const msg = await onSyncGemsPlaylist();
      setStatusMsg(msg);
    } catch (err) {
      if (err instanceof Error && err.message === 'NEEDS_PLAYLIST_SCOPE') {
        setStatusMsg('Tap "Reconnect Spotify" above once to grant playlist permission.');
      } else {
        setStatusMsg(err instanceof Error ? err.message : 'Could not create DailySpin Gems.');
      }
    } finally {
      setSyncingGems(false);
    }
  };

  useEffect(() => {
    setClientIdDraft(settings.spotifyClientId);
  }, [settings.spotifyClientId]);

  const redirectUri = getRedirectUri();

  const handleCopyRedirect = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatusMsg(`Copy this URI: ${redirectUri}`);
    }
  };

  const handleConnectSpotify = async () => {
    const trimmed = clientIdDraft.trim();
    if (!trimmed) {
      setStatusMsg('Enter your Spotify Client ID first.');
      return;
    }
    onUpdateSettings({ ...settings, spotifyClientId: trimmed, mode: 'spotify' });
    try {
      await startSpotifyLogin(trimmed);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to start Spotify login.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await onImportBackup(text);
      setStatusMsg('Backup imported successfully!');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Invalid backup file.');
    } finally {
      e.target.value = '';
    }
  };

  const popularityOptions: Array<{ id: PopularityWeight; label: string; desc: string }> = [
    { id: 'popular', label: 'Most Popular', desc: 'Start with essential classics' },
    { id: 'balanced', label: 'Balanced', desc: 'Mix hits with fan favorites' },
    { id: 'deep_cuts', label: 'Deep Cuts', desc: 'Explore lesser-known releases' },
  ];

  return (
    <div className="mx-auto max-w-md space-y-5 px-4 pt-4">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-zinc-500">
          Preferences
        </p>
        <h1 className="font-display text-3xl text-zinc-100">Settings</h1>
      </div>

      {statusMsg && (
        <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">
          {statusMsg}
        </div>
      )}

      {/* Spotify PKCE Connection */}
      <section className="space-y-3.5 rounded-3xl border border-white/[0.08] bg-[#14141b] p-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Spotify Web API</h2>
            <p className="text-xs text-zinc-400">
              {spotifyConnected
                ? 'Connected via OAuth 2.0 PKCE'
                : 'Connect your free Spotify Developer Client ID'}
            </p>
          </div>
          <span
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${
              spotifyConnected
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {spotifyConnected ? 'Connected' : 'Demo Mode'}
          </span>
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-black/30 p-1">
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, mode: 'demo' })}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              settings.mode === 'demo'
                ? 'bg-white/10 text-zinc-100'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Demo Catalog
          </button>
          <button
            type="button"
            onClick={() => onUpdateSettings({ ...settings, mode: 'spotify' })}
            className={`rounded-xl py-2 text-xs font-semibold transition ${
              settings.mode === 'spotify'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Live Spotify
          </button>
        </div>

        {/* Guided Setup */}
        <div className="space-y-2 rounded-2xl bg-black/25 p-3 text-xs text-zinc-400">
          <p className="font-medium text-zinc-200">Quick Setup (No Secret Needed):</p>
          <ol className="list-decimal space-y-1 pl-4 leading-relaxed">
            <li>
              Open{' '}
              <a
                href="https://developer.spotify.com/dashboard"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 text-emerald-400 underline"
              >
                Spotify Developer Dashboard <ExternalLink className="h-3 w-3" />
              </a>{' '}
              and create an app (requires Spotify Premium).
            </li>
            <li>Add this exact Redirect URI in your app settings:</li>
          </ol>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0b0b0f] px-3 py-2 ring-1 ring-white/10">
            <code className="font-mono-num truncate text-[11px] text-amber-300">{redirectUri}</code>
            <button
              type="button"
              onClick={handleCopyRedirect}
              className="shrink-0 rounded-lg bg-white/10 px-2 py-1 text-[11px] text-zinc-200"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Spotify Client ID
          </label>
          <input
            type="text"
            value={clientIdDraft}
            onChange={(e) => setClientIdDraft(e.target.value)}
            placeholder="Paste your 32-character Client ID…"
            className="font-mono-num w-full rounded-xl border border-white/10 bg-[#0b0b0f] px-3 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-emerald-400/50 focus:outline-none"
          />
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleConnectSpotify}
            className="flex-1 rounded-xl bg-[#1DB954] py-2.5 text-xs font-semibold text-zinc-950 transition hover:brightness-105"
          >
            {spotifyConnected ? 'Reconnect Spotify' : 'Connect with Spotify'}
          </button>
          {spotifyConnected && (
            <button
              type="button"
              onClick={onDisconnectSpotify}
              className="flex items-center gap-1 rounded-xl bg-white/[0.06] px-3 py-2.5 text-xs font-medium text-zinc-300 hover:bg-red-500/15 hover:text-red-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              Disconnect
            </button>
          )}
        </div>
      </section>

      {/* Discovery Algorithm Preferences */}
      <section className="space-y-4 rounded-3xl border border-white/[0.08] bg-[#14141b] p-4">
        <div className="flex items-center gap-2">
          <Sliders className="h-4 w-4 text-amber-400" />
          <h2 className="text-sm font-semibold text-zinc-100">Discovery Preferences</h2>
        </div>

        <div>
          <p className="mb-2 text-xs text-zinc-400">Album Popularity Bias</p>
          <div className="grid grid-cols-3 gap-2">
            {popularityOptions.map((opt) => {
              const active = settings.popularityWeight === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, popularityWeight: opt.id })}
                  className={`rounded-2xl border p-2.5 text-left transition ${
                    active
                      ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                      : 'border-white/[0.07] bg-black/25 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <p className="text-xs font-semibold">{opt.label}</p>
                  <p className="mt-0.5 text-[10px] leading-tight opacity-75">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-zinc-200">Mix Genres Daily</p>
            <p className="text-xs text-zinc-500">
              Avoids repeating yesterday&apos;s genre when possible
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.mixGenres}
            onChange={(e) => onUpdateSettings({ ...settings, mixGenres: e.target.checked })}
            className="h-5 w-5 accent-amber-400"
          />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-zinc-200">Prefer Deluxe &amp; Hide Live Albums</p>
            <p className="text-xs text-zinc-500">
              Picks Deluxe/Expanded editions when available and skips live/karaoke releases
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.excludeDeluxeLive}
            onChange={(e) =>
              onUpdateSettings({ ...settings, excludeDeluxeLive: e.target.checked })
            }
            className="h-5 w-5 accent-amber-400"
          />
        </label>

        <div className="space-y-2.5">
          <label className="flex cursor-pointer items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-zinc-200">Auto-Save to &ldquo;DailySpin Gems&rdquo;</p>
              <p className="text-xs text-zinc-500">
                Adds your Standout Track to a private Spotify playlist when logging a spin
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoSaveGems}
              onChange={(e) =>
                onUpdateSettings({ ...settings, autoSaveGems: e.target.checked })
              }
              className="h-5 w-5 accent-emerald-400"
            />
          </label>

          {spotifyConnected && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={syncingGems}
                onClick={handleSyncGems}
                className="rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                {syncingGems
                  ? 'Syncing Gems…'
                  : settings.gemsPlaylistId
                    ? 'Sync Past Gems'
                    : 'Create & Sync Playlist'}
              </button>
              {settings.gemsPlaylistId && (
                <a
                  href={`https://open.spotify.com/playlist/${settings.gemsPlaylistId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-xl bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-zinc-200 ring-1 ring-white/10 hover:bg-white/10"
                >
                  Open in Spotify <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-white/[0.06] pt-3">
          <div>
            <p className="text-sm font-medium text-indigo-200">Vacation / Pause Mode</p>
            <p className="text-xs text-zinc-500">
              Pauses your streak while traveling without burning Streak Freezes
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.vacationActive}
            onChange={(e) =>
              onUpdateSettings({ ...settings, vacationActive: e.target.checked })
            }
            className="h-5 w-5 accent-indigo-400"
          />
        </label>
      </section>

      {/* Cloud Sync & Local Backup */}
      <section className="space-y-3 rounded-3xl border border-white/[0.08] bg-[#14141b] p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">Cloud Sync &amp; Backup</h2>
            <p className="text-xs text-zinc-400">
              {cloudMessage
                ? cloudMessage
                : cloudStatus === 'synced'
                  ? `Synced to Cloudflare${lastCloudSyncAt ? ` • ${new Date(lastCloudSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`
                  : cloudStatus === 'syncing'
                    ? 'Syncing with Cloudflare…'
                    : cloudStatus === 'unavailable'
                      ? 'Local-only on this host. Deploy on Cloudflare + D1 for automatic cloud sync.'
                      : 'Connect Spotify to enable automatic Cloudflare cloud sync across devices.'}
            </p>
          </div>
          {spotifyConnected && (
            <button
              type="button"
              onClick={onCloudSyncNow}
              disabled={cloudStatus === 'syncing'}
              className="flex shrink-0 items-center gap-1 rounded-full bg-sky-500/15 px-3 py-1.5 text-[11px] font-semibold text-sky-300 ring-1 ring-sky-400/30 hover:bg-sky-500/25 disabled:opacity-50"
            >
              <Cloud className="h-3.5 w-3.5" />
              {cloudStatus === 'syncing' ? 'Syncing…' : 'Sync Now'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onExportBackup}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] py-2.5 text-xs font-semibold text-zinc-200 ring-1 ring-white/10 hover:bg-white/10"
          >
            <Download className="h-3.5 w-3.5 text-amber-400" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] py-2.5 text-xs font-semibold text-zinc-200 ring-1 ring-white/10 hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5 text-sky-400" />
            Import JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        {!confirmReset ? (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-500/20 bg-red-500/[0.06] py-2.5 text-xs font-medium text-red-300 hover:bg-red-500/15"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset All Local Data
          </button>
        ) : (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/15 p-2.5">
            <span className="flex-1 text-xs text-red-200">Reset artists, picks &amp; streaks?</span>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="rounded-lg bg-white/10 px-2.5 py-1 text-xs text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                setConfirmReset(false);
                await onResetAll();
                setStatusMsg('Local data reset to fresh Demo Crate.');
              }}
              className="rounded-lg bg-red-500 px-2.5 py-1 text-xs font-semibold text-white"
            >
              Confirm
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
