# Flixivo — Custom ArtPlayer + HLS.js + MediaMash Setup (₹0)

## What's Wired & Ready
- **Backend (`api/resolve.js`)**: Pre-connected to your live MediaMash OMSS backend (`https://backend-96in.onrender.com`), automatically filters out `Example Provider`, live-verifies `#EXTM3U` streams, and ranks fastest sources first.
- **Custom Player (`js/custom-player.js`)**: ArtPlayer + HLS.js plays MediaMash's proxied `.m3u8` URLs directly (no double-proxying, zero popup redirects, quality switcher, subtitle support, auto-failover).
- **Smart Auto-Fallback (`js/app.js`)**: If a TV episode or regional title has no Direct HLS stream, Flixivo automatically falls back to Server 1 for that title—and automatically tries **⚡ Direct HLS** again on the next movie you open.

## Deployment Steps
1. Push all files inside `flixivo-main/` to your GitHub repo (`aniket99165048-dot/flixivo`).
2. *(Optional)* In Vercel → **Flixivo → Settings → Environment Variables**, add:
   - `OMSS_API_URL` = `https://backend-96in.onrender.com` *(already defaulted in `api/resolve.js`, setting this lets you swap backends later without editing code)*
3. Wait for Vercel to finish deploying, then verify:
   - `https://flixivo.vercel.app/api/resolve?type=movie&id=550` → should return `"ok": true` with verified sources and latency.
4. **Keep Render Awake 24/7 (Free):**
   - Go to **cron-job.org** or **UptimeRobot** (₹0, no card needed) and create an HTTP ping to `https://backend-96in.onrender.com/` every **10 minutes** so Render's free tier never goes to sleep.
