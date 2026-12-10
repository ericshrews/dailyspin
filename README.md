# DailySpin — Daily Album Discovery & Streak PWA

A mobile-first Progressive Web App (PWA) that recommends one full studio album per day from your chosen artists, balancing popularity and genre diversity while tracking your daily listening streak.

## Features
- **Dark Vinyl Studio UI**: Mobile-first dark interface with dynamic ambient glow tinted by each album's artwork.
- **Spoiler-Free Reveal**: Start each day with genre, release year, and runtime clues, then tap to spin & reveal today's record.
- **Smart Daily Recommender**: Popularity-weighted picks with daily genre rotation, artist cooldown, and automatic deduplication of deluxe/remaster/live editions.
- **Reroll & Progress Controls**: 2 daily Rerolls, unlimited "Already Heard" swaps, Skip, Bonus Spin for multi-album days, and a per-track bookmark checklist.
- **Listening Streaks & Freezes**: Consecutive-day streak counter, 1 starting Streak Freeze (+1 earned every 7 listened days, up to 3), interactive monthly calendar, milestones, and a rating/favorite-track/notes journal.
- **Spotify Web API (OAuth 2.0 PKCE) + Demo Mode**: Works offline immediately with a built-in Demo Crate, or connect your Spotify Developer Client ID to search any artist and one-tap import your Followed & Top Artists.
- **Local-Only Privacy**: All data is stored locally in IndexedDB with JSON export/import backup.

## Development

```bash
npm install
npm run dev      # Runs at http://127.0.0.1:5173 (required by Spotify PKCE)
npm run test     # Runs Vitest unit tests
npm run build    # Type-checks and builds the production PWA
```

## Connecting Spotify (PKCE)
1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) (Spotify Premium required for Development Mode apps).
2. Add `http://127.0.0.1:5173/callback` (for local dev) or `https://<your-domain>/callback` (for production) under **Redirect URIs**.
3. Open **Settings** in DailySpin, paste your **Client ID**, and tap **Connect with Spotify**.
