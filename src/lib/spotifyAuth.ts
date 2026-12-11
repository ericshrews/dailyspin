const AUTH_ENDPOINT = 'https://accounts.spotify.com/authorize';
const TOKEN_ENDPOINT = 'https://accounts.spotify.com/api/token';

const STORAGE_KEYS = {
  accessToken: 'dailyspin_sp_access_token',
  refreshToken: 'dailyspin_sp_refresh_token',
  expiresAt: 'dailyspin_sp_expires_at',
  codeVerifier: 'dailyspin_sp_code_verifier',
  clientId: 'dailyspin_sp_client_id',
};

const SCOPES = ['user-follow-read', 'user-top-read', 'playlist-modify-private'].join(' ');

export interface SpotifyTokenState {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

export function getRedirectUri(): string {
  const path = window.location.pathname.endsWith('/')
    ? window.location.pathname
    : `${window.location.pathname}/`;
  return `${window.location.origin}${path}`;
}

function generateRandomString(length: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const values = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(values, (v) => chars[v % chars.length]).join('');
}

async function sha256Base64Url(plain: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(plain);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export async function startSpotifyLogin(clientId: string): Promise<void> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    throw new Error('Please enter your Spotify Client ID first.');
  }

  const verifier = generateRandomString(64);
  const challenge = await sha256Base64Url(verifier);

  localStorage.setItem(STORAGE_KEYS.codeVerifier, verifier);
  localStorage.setItem(STORAGE_KEYS.clientId, trimmed);

  const params = new URLSearchParams({
    client_id: trimmed,
    response_type: 'code',
    redirect_uri: getRedirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: SCOPES,
  });

  window.location.href = `${AUTH_ENDPOINT}?${params.toString()}`;
}

export async function handleSpotifyCallback(): Promise<{
  handled: boolean;
  error?: string;
}> {
  const url = new URL(window.location.href);
  if (!url.pathname.endsWith('/callback') && !url.searchParams.has('code') && !url.searchParams.has('error')) {
    return { handled: false };
  }

  const error = url.searchParams.get('error');
  const code = url.searchParams.get('code');

  // Clean query params while preserving GitHub Pages base path
  window.history.replaceState({}, document.title, url.pathname || '/');

  if (error) {
    return { handled: true, error: `Spotify authorization cancelled: ${error}` };
  }
  if (!code) {
    return { handled: false };
  }

  const verifier = localStorage.getItem(STORAGE_KEYS.codeVerifier);
  const clientId = localStorage.getItem(STORAGE_KEYS.clientId);

  if (!verifier || !clientId) {
    return { handled: true, error: 'Missing PKCE verifier or Client ID. Please try connecting again.' };
  }

  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: getRedirectUri(),
    code_verifier: verifier,
  });

  const res = await fetch(TOKEN_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (!res.ok) {
    const errText = await res.text();
    return { handled: true, error: `Spotify token exchange failed (${res.status}): ${errText}` };
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  saveTokens({
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + data.expires_in * 1000 - 60_000,
  });

  localStorage.removeItem(STORAGE_KEYS.codeVerifier);
  return { handled: true };
}

function saveTokens(state: SpotifyTokenState): void {
  localStorage.setItem(STORAGE_KEYS.accessToken, state.accessToken);
  if (state.refreshToken) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, state.refreshToken);
  }
  localStorage.setItem(STORAGE_KEYS.expiresAt, String(state.expiresAt));
}

export function isSpotifyConnected(): boolean {
  const token = localStorage.getItem(STORAGE_KEYS.accessToken);
  const refresh = localStorage.getItem(STORAGE_KEYS.refreshToken);
  return Boolean(token || refresh);
}

export function disconnectSpotify(): void {
  localStorage.removeItem(STORAGE_KEYS.accessToken);
  localStorage.removeItem(STORAGE_KEYS.refreshToken);
  localStorage.removeItem(STORAGE_KEYS.expiresAt);
  localStorage.removeItem(STORAGE_KEYS.codeVerifier);
}

let refreshInFlight: Promise<string> | null = null;

export async function getValidSpotifyToken(clientId: string): Promise<string> {
  const accessToken = localStorage.getItem(STORAGE_KEYS.accessToken);
  const expiresAt = Number(localStorage.getItem(STORAGE_KEYS.expiresAt) || '0');

  if (accessToken && Date.now() < expiresAt) {
    return accessToken;
  }

  if (refreshInFlight) {
    return refreshInFlight;
  }

  const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);
  const effectiveClientId = clientId || localStorage.getItem(STORAGE_KEYS.clientId) || '';

  if (!refreshToken || !effectiveClientId) {
    disconnectSpotify();
    throw new Error('Spotify session expired. Please reconnect in Settings.');
  }

  refreshInFlight = (async () => {
    try {
      const body = new URLSearchParams({
        client_id: effectiveClientId,
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
      });

      const res = await fetch(TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });

      if (!res.ok) {
        disconnectSpotify();
        throw new Error('Spotify token refresh failed (session expired). Please reconnect in Settings.');
      }

      const data = (await res.json()) as {
        access_token: string;
        refresh_token?: string;
        expires_in: number;
      };

      saveTokens({
        accessToken: data.access_token,
        refreshToken: data.refresh_token ?? refreshToken,
        expiresAt: Date.now() + data.expires_in * 1000 - 60_000,
      });

      return data.access_token;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}
