import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Download,
  ExternalLink,
  Link2,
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

interface ToggleSwitchRowProps {
  title: string;
  description: string;
  checked: boolean;
  accentColor?: string;
  onChange: (next: boolean) => void;
}

function ToggleSwitchRow({
  title,
  description,
  checked,
  accentColor = '#4ade80',
  onChange,
}: ToggleSwitchRowProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 py-3.5 text-left"
    >
      <div>
        <p className="text-sm font-medium text-[#f5f2eb]">{title}</p>
        <p className="mt-0.5 text-xs text-[#7c766e]">{description}</p>
      </div>
      <span
        className="relative h-[22px] w-10 shrink-0 rounded-full transition-colors duration-200"
        style={{ backgroundColor: checked ? accentColor : 'rgba(255,255,255,0.14)' }}
      >
        <span
          className={`absolute top-[3px] left-[3px] h-4 w-4 rounded-full bg-[#fcfbf7] shadow-sm transition-transform duration-200 ${
            checked ? 'translate-x-[18px]' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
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
  const [showSpotifyDetails, setShowSpotifyDetails] = useState(!spotifyConnected);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setClientIdDraft(settings.spotifyClientId);
  }, [settings.spotifyClientId]);

  const handleSyncGems = async () => {
    setSyncingGems(true);
    setStatusMsg(null);
    try {
      const msg = await onSyncGemsPlaylist();
      setStatusMsg(msg);
    } catch (err) {
      if (err instanceof Error && err.message === 'NEEDS_PLAYLIST_SCOPE') {
        setStatusMsg('Tap "Reconnect Spotify" under Integration once to grant playlist permission.');
      } else {
        setStatusMsg(err instanceof Error ? err.message : 'Could not create DailySpin Gems.');
      }
    } finally {
      setSyncingGems(false);
    }
  };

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
    <div className="mx-auto max-w-md space-y-6 px-5 pt-4">
      {/* Header */}
      <div>
        <p className="font-meta text-[11px] font-medium uppercase tracking-[0.16em] text-[#7c766e]">
          Preferences
        </p>
        <h1 className="font-display text-[30px] leading-tight text-[#f5f2eb]">Settings</h1>
      </div>

      {statusMsg && (
        <div className="rounded-2xl border border-[#4ade80]/30 bg-[#4ade80]/10 p-3 text-xs text-[#bbf7d0]">
          {statusMsg}
        </div>
      )}

      {/* Integration */}
      <section className="space-y-3 border-t border-white/[0.08] pt-4">
        <h2 className="font-meta flex items-center gap-2 text-[13px] font-semibold tracking-wide text-[#4ade80]">
          <Link2 className="h-4 w-4 shrink-0" />
          <span>Integration</span>
        </h2>

        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[#f5f2eb]">Spotify Web API</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#7c766e]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  spotifyConnected ? 'bg-[#1DB954]' : 'bg-[#7c766e]'
                }`}
              />
              {spotifyConnected
                ? settings.mode === 'spotify'
                  ? 'Connected via PKCE · Live Spotify'
                  : 'Connected · Currently in Demo Catalog'
                : 'Demo Mode · Connect your Spotify Client ID'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSpotifyDetails((v) => !v)}
            className="text-xs font-medium text-[#4ade80] transition hover:opacity-80"
          >
            {showSpotifyDetails ? 'Hide' : 'Details'}
          </button>
        </div>

        {showSpotifyDetails && (
          <div className="space-y-3.5 rounded-2xl border border-white/[0.08] bg-[#131218] p-4">
            {/* Mode Toggle */}
            <div className="grid grid-cols-2 gap-1.5 rounded-full border border-white/[0.08] bg-[#09080c] p-1">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, mode: 'demo' })}
                className={`rounded-full py-1.5 text-xs font-semibold transition ${
                  settings.mode === 'demo'
                    ? 'bg-white/[0.12] text-[#f5f2eb]'
                    : 'text-[#7c766e] hover:text-[#c7c0b6]'
                }`}
              >
                Demo Catalog
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, mode: 'spotify' })}
                className={`rounded-full py-1.5 text-xs font-semibold transition ${
                  settings.mode === 'spotify'
                    ? 'bg-[#1DB954]/20 text-[#4ade80]'
                    : 'text-[#7c766e] hover:text-[#c7c0b6]'
                }`}
              >
                Live Spotify
              </button>
            </div>

            {/* Guided Setup */}
            <div className="space-y-2 text-xs text-[#7c766e]">
              <p className="font-medium text-[#c7c0b6]">Quick Setup (No Secret Needed)</p>
              <ol className="list-decimal space-y-1 pl-4 leading-relaxed">
                <li>
                  Open{' '}
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-[#4ade80] underline"
                  >
                    Spotify Developer Dashboard <ExternalLink className="h-3 w-3" />
                  </a>{' '}
                  and create an app (requires Spotify Premium).
                </li>
                <li>Add this exact Redirect URI in your app settings:</li>
              </ol>
              <div className="flex items-center justify-between gap-2 rounded-full border border-white/[0.10] bg-[#09080c] px-3.5 py-2">
                <code className="font-meta truncate text-[11px] text-[#f5f2eb]">
                  {redirectUri}
                </code>
                <button
                  type="button"
                  onClick={handleCopyRedirect}
                  className="shrink-0 rounded-full bg-white/[0.08] p-1.5 text-[#f5f2eb] hover:bg-white/[0.14]"
                  aria-label="Copy redirect URI"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#4ade80]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label className="font-meta mb-1.5 block text-[11px] font-medium uppercase tracking-[0.12em] text-[#7c766e]">
                Spotify Client ID
              </label>
              <input
                type="text"
                value={clientIdDraft}
                onChange={(e) => setClientIdDraft(e.target.value)}
                placeholder="Paste your 32-character Client ID…"
                className="font-meta w-full rounded-full border border-white/[0.12] bg-[#09080c] px-4 py-2.5 text-xs text-[#f5f2eb] placeholder:text-[#7c766e] focus:border-[#4ade80]/60 focus:outline-none"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleConnectSpotify}
                className="flex-1 rounded-full bg-[#1DB954] py-2.5 text-xs font-semibold text-[#09080c] transition hover:brightness-105"
              >
                {spotifyConnected ? 'Reconnect Spotify' : 'Connect with Spotify'}
              </button>
              {spotifyConnected && (
                <button
                  type="button"
                  onClick={onDisconnectSpotify}
                  className="flex items-center gap-1 rounded-full border border-white/[0.14] px-3.5 py-2.5 text-xs font-medium text-[#c7c0b6] transition hover:border-red-500/40 hover:text-red-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Disconnect
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Algorithm */}
      <section className="space-y-3 border-t border-white/[0.08] pt-4">
        <h2 className="font-meta flex items-center gap-2 text-[13px] font-semibold tracking-wide text-[#4ade80]">
          <Sliders className="h-4 w-4 shrink-0" />
          <span>Algorithm</span>
        </h2>

        <div>
          <p className="mb-2 text-xs text-[#7c766e]">Album Popularity Bias</p>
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
                      ? 'border-[#4ade80]/70 bg-[#4ade80]/12 text-[#f5f2eb]'
                      : 'border-white/[0.10] bg-white/[0.02] text-[#c7c0b6] hover:border-white/20 hover:text-[#f5f2eb]'
                  }`}
                >
                  <p className={`text-xs font-semibold ${active ? 'text-[#4ade80]' : ''}`}>
                    {opt.label}
                  </p>
                  <p className="mt-1 text-[10px] leading-snug text-[#7c766e]">
                    {opt.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="divide-y divide-white/[0.08]">
          <ToggleSwitchRow
            title="Mix Genres Daily"
            description="Avoid repeating yesterday’s genre when possible"
            checked={settings.mixGenres}
            onChange={(val) => onUpdateSettings({ ...settings, mixGenres: val })}
          />

          <ToggleSwitchRow
            title="Prefer Deluxe & Hide Live"
            description="Prioritize expanded editions and skip live/karaoke releases"
            checked={settings.excludeDeluxeLive}
            onChange={(val) => onUpdateSettings({ ...settings, excludeDeluxeLive: val })}
          />

          <div className="pb-3.5">
            <ToggleSwitchRow
              title="DailySpin Gems Playlist"
              description="Auto-save standout tracks to a private Spotify playlist"
              checked={settings.autoSaveGems}
              onChange={(val) => onUpdateSettings({ ...settings, autoSaveGems: val })}
            />
            {spotifyConnected && (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={syncingGems}
                  onClick={handleSyncGems}
                  className="rounded-full border border-[#4ade80]/35 bg-[#4ade80]/12 px-3.5 py-1.5 text-xs font-semibold text-[#4ade80] transition hover:bg-[#4ade80]/20 disabled:opacity-50"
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
                    className="inline-flex items-center gap-1 rounded-full border border-white/[0.14] px-3.5 py-1.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/[0.06]"
                  >
                    Open in Spotify <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
          </div>

          <ToggleSwitchRow
            title="Vacation / Pause Mode"
            description="Pause your streak safely without using Streak Freezes"
            checked={settings.vacationActive}
            accentColor="#818cf8"
            onChange={(val) => onUpdateSettings({ ...settings, vacationActive: val })}
          />
        </div>
      </section>

      {/* Data & Portability */}
      <section className="space-y-3.5 border-t border-white/[0.08] pt-4">
        <h2 className="font-meta flex items-center gap-2 text-[13px] font-semibold tracking-wide text-[#4ade80]">
          <Cloud className="h-4 w-4 shrink-0" />
          <span>Data &amp; Portability</span>
        </h2>

        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[#f5f2eb]">Cloud Sync</p>
            <p className="mt-0.5 text-xs text-[#7c766e]">
              {cloudMessage
                ? cloudMessage
                : cloudStatus === 'synced'
                  ? `Synced to Cloudflare${
                      lastCloudSyncAt
                        ? ` · ${new Date(lastCloudSyncAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''
                    }`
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
              className="shrink-0 rounded-full border border-[#5eead4]/35 bg-[#5eead4]/12 px-3 py-1.5 text-[11px] font-semibold text-[#5eead4] transition hover:bg-[#5eead4]/20 disabled:opacity-50"
            >
              {cloudStatus === 'syncing' ? 'Syncing…' : 'Sync Now'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onExportBackup}
            className="flex items-center justify-center gap-1.5 rounded-full border border-white/[0.14] py-2.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/[0.06]"
          >
            <Download className="h-3.5 w-3.5 text-[#4ade80]" />
            Export JSON
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-full border border-white/[0.14] py-2.5 text-xs font-medium text-[#f5f2eb] transition hover:bg-white/[0.06]"
          >
            <Upload className="h-3.5 w-3.5 text-[#6a97ff]" />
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
            className="flex w-full items-center justify-center gap-1.5 rounded-full border border-red-500/25 bg-red-500/[0.06] py-2.5 text-xs font-medium text-red-300 transition hover:bg-red-500/15"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset All Local Data
          </button>
        ) : (
          <div className="flex items-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/15 px-3.5 py-2.5">
            <span className="flex-1 text-xs text-red-200">
              Reset artists, picks &amp; streaks?
            </span>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="rounded-full bg-white/10 px-3 py-1 text-xs text-[#f5f2eb]"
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
              className="rounded-full bg-red-500 px-3 py-1 text-xs font-semibold text-white"
            >
              Confirm
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
