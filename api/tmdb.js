/**
 * Flixivo V25 — Hardened TMDB v3 Metadata Proxy
 * - GET/OPTIONS only
 * - Strict allowlist of TMDB v3 read-only paths (prevents path injection / SSRF)
 * - 8s timeout, 429 rate-limit passthrough, smart CDN caching
 */
const ALLOWED_ENDPOINT_PATTERNS = [
  /^\/trending\/(all|movie|tv|person)\/(day|week)$/,
  /^\/movie\/(now_playing|popular|top_rated|upcoming|\d+)$/,
  /^\/movie\/\d+\/(videos|credits|similar|recommendations|release_dates)$/,
  /^\/tv\/(airing_today|on_the_air|popular|top_rated|\d+)$/,
  /^\/tv\/\d+\/(videos|credits|similar|recommendations|season\/\d+)$/,
  /^\/discover\/(movie|tv)$/,
  /^\/search\/(multi|movie|tv|person)$/,
  /^\/person\/\d+(\/combined_credits)?$/,
  /^\/genre\/(movie|tv)\/list$/,
  /^\/configuration(\/(languages|countries))?$/
];

const BLOCKED_QUERY_KEYS = new Set(["api_key", "session_id", "guest_session_id", "endpoint"]);

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "TMDB_API_KEY is not configured in Vercel Environment Variables." });
  }

  const { endpoint = "", ...rest } = req.query || {};
  const cleanEndpoint = String(endpoint).trim();

  if (
    !cleanEndpoint.startsWith("/") ||
    cleanEndpoint.includes("..") ||
    cleanEndpoint.includes("://") ||
    !ALLOWED_ENDPOINT_PATTERNS.some((rx) => rx.test(cleanEndpoint))
  ) {
    return res.status(400).json({ error: "Unsupported or invalid TMDB endpoint" });
  }

  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(rest)) {
    if (BLOCKED_QUERY_KEYS.has(k) || !/^[a-zA-Z0-9._-]+$/.test(k)) continue;
    const val = Array.isArray(v) ? v[0] : v;
    if (val === undefined || val === null || val === "") continue;
    params.set(k, String(val).slice(0, 200));
  }
  params.set("api_key", apiKey);

  const url = `https://api.themoviedb.org/3${cleanEndpoint}?${params.toString()}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });

    if (response.status === 429) {
      const retryAfter = response.headers.get("retry-after") || "5";
      res.setHeader("Retry-After", retryAfter);
      res.setHeader("Cache-Control", "no-store");
      return res.status(429).json({ error: "TMDB rate limit reached. Please retry shortly.", retryAfter });
    }

    const data = await response.json();
    const isSearch = cleanEndpoint.startsWith("/search/");
    if (response.ok) {
      res.setHeader(
        "Cache-Control",
        isSearch
          ? "public, s-maxage=900, stale-while-revalidate=3600"
          : "public, s-maxage=3600, stale-while-revalidate=86400"
      );
    } else {
      res.setHeader("Cache-Control", "no-store");
    }
    return res.status(response.status).json(data);
  } catch (err) {
    const isTimeout = err && err.name === "AbortError";
    return res.status(isTimeout ? 504 : 502).json({
      error: isTimeout ? "TMDB request timed out" : "Failed to fetch metadata from TMDB"
    });
  } finally {
    clearTimeout(timer);
  }
};
