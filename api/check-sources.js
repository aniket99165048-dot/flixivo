/**
 * Flixivo V25 — Bounded-Concurrency Source Health Checker (SSRF-Safe Allowlist)
 * - Only probes allowlisted server IDs (never fetches arbitrary user URLs)
 * - Runs with bounded concurrency (6 workers) and 2.5s per-server timeout
 * - Strict 3-state health model:
 *     green  = HTTP 2xx/3xx reachable without 404/unavailable markers (note: playback still verified in player)
 *     yellow = CORS/Cloudflare/403/429 restricted or unverified (may still play normally in viewer's browser)
 *     red    = Confirmed unavailable (404/410/5xx/timeout/DNS/soft-404)
 * - Zero video bytes proxied; 5-minute edge cache (bypassable via ?fresh=1)
 */
const SERVERS = [
  { id: "srv-01-vidbolt", movie: "https://vidbolt.st/movie/{id}", tv: "https://vidbolt.st/tv/{id}/{s}/{e}" },
  { id: "srv-02-vidcore", movie: "https://vidcore.org/embed/movie/{id}?autoplay=true&theme=e50914", tv: "https://vidcore.org/embed/tv/{id}/{s}/{e}?autoplay=true&theme=e50914" },
  { id: "srv-03-vidplus", movie: "https://player.vidplus.to/embed/movie/{id}?autoplay=true&primarycolor=E50914", tv: "https://player.vidplus.to/embed/tv/{id}/{s}/{e}?autoplay=true&primarycolor=E50914" },
  { id: "srv-04-vidking", movie: "https://www.vidking.net/embed/movie/{id}?color=e50914&autoPlay=true", tv: "https://www.vidking.net/embed/tv/{id}/{s}/{e}?color=e50914&autoPlay=true&nextEpisode=true&episodeSelector=true" },
  { id: "srv-05-vidfast", movie: "https://vidfast.pro/movie/{id}?autoPlay=true", tv: "https://vidfast.pro/tv/{id}/{s}/{e}?autoPlay=true&nextButton=true&autoNext=true" },
  { id: "srv-06-vidlink", movie: "https://vidlink.pro/movie/{id}?primaryColor=e50914&autoplay=true", tv: "https://vidlink.pro/tv/{id}/{s}/{e}?primaryColor=e50914&autoplay=true&nextbutton=true" },
  { id: "srv-07-vidrock", movie: "https://vidrock.net/movie/{id}", tv: "https://vidrock.net/tv/{id}/{s}/{e}" },
  { id: "srv-08-vidy", movie: "https://www.vidy.st/movie/{id}", tv: "https://www.vidy.st/tv/{id}/{s}/{e}" },
  { id: "srv-09-videasy", movie: "https://player.videasy.net/movie/{id}?color=e50914", tv: "https://player.videasy.net/tv/{id}/{s}/{e}?color=e50914&nextEpisode=true&episodeSelector=true" },
  { id: "srv-10-cinezo", movie: "https://player.cinezo.live/embed/movie/{id}?autoplay=false&poster=true&chromecast=true&servericon=true&setting=true&pip=true&primarycolor=e50914&secondarycolor=0a0a12&iconcolor=ffffff", tv: "https://player.cinezo.live/embed/tv/{id}/{s}/{e}?autoplay=false&poster=true&chromecast=true&servericon=true&setting=true&pip=true&primarycolor=e50914&secondarycolor=0a0a12&iconcolor=ffffff" },
  { id: "srv-11-vidmario", movie: "https://player.vidmario.net/embed/movie/{id}", tv: "https://player.vidmario.net/embed/tv/{id}/{s}/{e}" },
  { id: "srv-12-vidqueen", movie: "https://vidqueen.st/embed/movie/{id}", tv: "https://vidqueen.st/embed/tv/{id}/{s}/{e}" },
  { id: "srv-13-vidzee", movie: "https://player.vidzee.wtf/embed/movie/{id}", tv: "https://player.vidzee.wtf/embed/tv/{id}/{s}/{e}" },
  { id: "srv-14-autoembed", movie: "https://autoembed.co/movie/tmdb/{id}", tv: "https://autoembed.co/tv/tmdb/{id}-{s}-{e}" },
  { id: "srv-15-rivestream", movie: "https://rivestream.org/embed?type=movie&id={id}", tv: "https://rivestream.org/embed?type=tv&id={id}&season={s}&episode={e}" },
  { id: "srv-16-mapple", movie: "https://mapple.uk/watch/movie/{id}", tv: "https://mapple.uk/watch/tv/{id}-{s}-{e}" },
  { id: "srv-17-smashystream", movie: "https://player.smashy.stream/movie/{id}", tv: "https://player.smashy.stream/tv/{id}?s={s}&e={e}" },
  { id: "srv-18-vidnest", movie: "https://vidnest.fun/movie/{id}", tv: "https://vidnest.fun/tv/{id}/{s}/{e}" },
  { id: "srv-19-vidsrc-pm", movie: "https://vidsrc.pm/embed/movie/{id}", tv: "https://vidsrc.pm/embed/tv/{id}/{s}/{e}" },
  { id: "srv-20-vidsrc-cc", movie: "https://vidsrc.cc/v2/embed/movie/{id}", tv: "https://vidsrc.cc/v2/embed/tv/{id}/{s}/{e}" },
  { id: "srv-21-vidsrc-ru", movie: "https://vidsrcme.ru/embed/movie/{id}", tv: "https://vidsrcme.ru/embed/tv/{id}/{s}/{e}" },
  { id: "srv-22-vidsrc-to", movie: "https://vidsrc.to/embed/movie/{id}", tv: "https://vidsrc.to/embed/tv/{id}/{s}/{e}" },
  { id: "srv-23-vidsrc-vip", movie: "https://vidsrc.vip/embed/movie/{id}", tv: "https://vidsrc.vip/embed/tv/{id}/{s}/{e}" },
  { id: "srv-24-moviesapi", movie: "https://moviesapi.to/movie/{id}", tv: "https://moviesapi.to/tv/{id}-{s}-{e}" },
  { id: "srv-25-multiembed", movie: "https://multiembed.mov/directstream.php?video_id={id}&tmdb=1", tv: "https://multiembed.mov/directstream.php?video_id={id}&tmdb=1&s={s}&e={e}" },
  { id: "srv-26-2embed-skin", movie: "https://www.2embed.skin/embed/{id}", tv: "https://www.2embed.skin/embedtv/{id}&s={s}&e={e}" },
  { id: "srv-27-nontongo", movie: "https://www.nontongo.win/embed/movie/{id}", tv: "https://www.nontongo.win/embed/tv/{id}/{s}/{e}" },
  { id: "srv-28-vidsrc-xyz", movie: "https://vidsrc.xyz/embed/movie/{id}", tv: "https://vidsrc.xyz/embed/tv/{id}/{s}/{e}" },
  { id: "srv-29-111movies", movie: "https://111movies.com/movie/{id}", tv: "https://111movies.com/tv/{id}/{s}/{e}" },
  { id: "srv-30-pstream", movie: "https://vidsrc.su/embed/movie/{id}", tv: "https://vidsrc.su/embed/tv/{id}/{s}/{e}" }
];

const MAX_CONCURRENCY = 6;
const PROBE_TIMEOUT_MS = 2500;

const NOT_FOUND_PATTERNS = [
  /404\s*not\s*found/i,
  /page\s*not\s*found/i,
  /media\s*not\s*found/i,
  /video\s*(not\s*found|unavailable|removed)/i,
  /movie\s*not\s*found/i,
  /episode\s*not\s*found/i,
  /no\s*sources\s*(found|available)/i,
  /this\s*media\s*is\s*unavailable/i,
  /domain\s*(is\s*for\s*sale|expired|parked)/i
];

function buildUrl(tpl, id, s, e) {
  return tpl
    .replace(/\{id\}/g, encodeURIComponent(id))
    .replace(/\{s\}/g, encodeURIComponent(s))
    .replace(/\{e\}/g, encodeURIComponent(e));
}

async function probeServer(srv, type, id, s, e) {
  const url = buildUrl(type === "tv" ? srv.tv : srv.movie, id, s, e);
  const t0 = Date.now();
  const checkedAt = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9"
      }
    });

    const ms = Date.now() - t0;
    const httpStatus = res.status;
    const cfHeader = (res.headers.get("cf-mitigated") || res.headers.get("server") || "").toLowerCase();

    if (httpStatus === 403 || httpStatus === 429 || (httpStatus === 503 && cfHeader.includes("cloudflare"))) {
      try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (_) {}
      return {
        id: srv.id,
        ok: true,
        status: "yellow",
        httpStatus,
        ms,
        reason: httpStatus === 429 ? "Rate-limited probe (may play in browser)" : "Browser verification required",
        checkedAt
      };
    }

    if (httpStatus === 404 || httpStatus === 410 || httpStatus >= 500) {
      try { if (res.body && res.body.cancel) await res.body.cancel(); } catch (_) {}
      return {
        id: srv.id,
        ok: false,
        status: "red",
        httpStatus,
        ms,
        reason: `HTTP ${httpStatus}`,
        checkedAt
      };
    }

    let snippet = "";
    try {
      const reader = res.body && res.body.getReader ? res.body.getReader() : null;
      if (reader) {
        const decoder = new TextDecoder();
        let bytes = 0;
        while (bytes < 4096) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          snippet += decoder.decode(value, { stream: true });
        }
        try { await reader.cancel(); } catch (_) {}
      }
    } catch (_) {}

    if (NOT_FOUND_PATTERNS.some((rx) => rx.test(snippet))) {
      return {
        id: srv.id,
        ok: false,
        status: "red",
        httpStatus,
        ms,
        reason: "Title not available on server",
        checkedAt
      };
    }

    if (httpStatus >= 200 && httpStatus < 400) {
      return {
        id: srv.id,
        ok: true,
        status: "green",
        httpStatus,
        ms,
        reason: "HTTP reachable (playback verified on load)",
        checkedAt
      };
    }

    return {
      id: srv.id,
      ok: true,
      status: "yellow",
      httpStatus,
      ms,
      reason: `Unverified HTTP ${httpStatus}`,
      checkedAt
    };
  } catch (err) {
    const isTimeout = err && err.name === "AbortError";
    return {
      id: srv.id,
      ok: false,
      status: "red",
      httpStatus: 0,
      ms: Date.now() - t0,
      reason: isTimeout ? "Request timed out" : "Connection failed",
      checkedAt
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runBounded(items, limit, workerFn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) break;
      results[idx] = await workerFn(items[idx]);
    }
  });
  await Promise.all(workers);
  return results;
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const { type = "movie", id = "", s = "1", e = "1", fresh = "0" } = req.query || {};
  if ((type !== "movie" && type !== "tv") || !/^\d+$/.test(String(id))) {
    return res.status(400).json({ ok: false, error: "Invalid media parameters" });
  }

  const season = /^\d+$/.test(String(s)) ? String(s) : "1";
  const episode = /^\d+$/.test(String(e)) ? String(e) : "1";

  const settled = await runBounded(
    SERVERS,
    MAX_CONCURRENCY,
    (srv) => probeServer(srv, type, String(id), season, episode)
  );

  const results = {};
  let greenCount = 0;
  let yellowCount = 0;
  let redCount = 0;

  for (const item of settled) {
    results[item.id] = {
      ok: item.ok,
      status: item.status,
      httpStatus: item.httpStatus,
      ms: item.ms,
      reason: item.reason,
      checkedAt: item.checkedAt
    };
    if (item.status === "green") greenCount += 1;
    else if (item.status === "yellow") yellowCount += 1;
    else redCount += 1;
  }

  const bypassCache = String(fresh) === "1";
  res.setHeader(
    "Cache-Control",
    bypassCache ? "no-store" : "public, s-maxage=300, stale-while-revalidate=300"
  );

  return res.status(200).json({
    ok: true,
    checkedAt: new Date().toISOString(),
    checked: settled.length,
    counts: { green: greenCount, yellow: yellowCount, red: redCount },
    results
  });
};
