# YT Audio Offline (`yt.harjani.me`)

Low-power, offline-capable YouTube-style audio PWA built for continuous iPhone lock-screen playback.

## Architecture (No Laptop Tunneling Required)
- **Production Domain**: Configured for **`https://yt.harjani.me`** (via `frontend/src/config.ts` and `frontend/.env.production`).
- **Frontend**: React + Vite + Tailwind CSS + TypeScript (`constgenius/youtube_react_tailwind_ts` base) + `pwa-audio-player` (`SilentHoldKeeper`, `AudioCacheStorage`, `MediaSession`, `SleepTimerController`, and Service Worker `206 Partial Content` range slicing in `frontend/public/sw.js`).
- **Backend (`backend/server.py`)**: FastAPI + `yt-dlp` + `ffmpeg` + `Pillow`
  - Converts uploaded videos/audio into iOS-native AAC-LC (`audio.m4a`, 128 kbps, `+faststart`) + `cover.jpg`
  - Searches YouTube online (`yt-dlp`) and extracts `.m4a` + `cover.jpg` on demand
  - Serves `frontend/dist` and `/api/*` + `/media/*` on port `8000`

---

## Cloud Deployment on `yt.harjani.me` (24/7, Laptop Off)

Because the backend uses Python (`FastAPI`), `ffmpeg`, and `yt-dlp`, Cloudflare Pages/Workers alone cannot run `ffmpeg` or `yt-dlp`. Deploy the included **`Dockerfile`** to any cloud host / VPS (Oracle Free Tier, Hetzner, Railway, Fly.io, Render, DigitalOcean, etc.) and point Cloudflare DNS `yt.harjani.me` to it:

### Option A: All-in-One on `https://yt.harjani.me` (Recommended)
1. Deploy this repo with Docker (`docker compose up -d --build`) on your cloud server / PaaS (exposing port `8000`).
2. In **Cloudflare DNS** for `harjani.me`:
   - Add an `A` record (or `CNAME` for PaaS) for `yt` → your server IP/hostname with **Proxied (Orange Cloud)** enabled.
   - In **SSL/TLS**, use **Flexible** (if server listens on HTTP `8000` / port `80`) or **Full (Strict)** (if fronted by Nginx/Caddy/PaaS HTTPS).
   - *(Note: Cloudflare Free plan caps single HTTP upload bodies at 100 MB; `.m4a`/`.mp3` files or normal clips upload cleanly.)*
3. Open `https://yt.harjani.me` on your laptop to upload songs or fetch YouTube links, then shut down your laptop completely.

### Option B: Split Static Frontend (Cloudflare Pages) + Backend (`yt.harjani.me`)
If you host `frontend/dist` on **Cloudflare Pages** (e.g. `harjani.me` / `music.harjani.me`) and run only `backend/server.py` at `https://yt.harjani.me`:
- `frontend/.env.production` already sets `VITE_API_BASE_URL=https://yt.harjani.me`.
- Build command: `cd frontend && npm install && npm run build`
- Build output directory: `frontend/dist`
- Both `sw.js` and `server.py` CORS are preconfigured for `https://yt.harjani.me`.

---

## iPhone Setup ("Add to Home Screen")
1. Open `https://yt.harjani.me` in **Safari on iPhone**.
2. Tap **Share → Add to Home Screen** → open **YT Audio** from the Home Screen.
3. Tap **Save All to iPhone** to cache `.m4a` audio + `cover.jpg` locally on the iPhone.
4. Tap **Play All (Loop)** and lock the screen.
