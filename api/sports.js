/**
 * Flixivo V25 — Parallel Racing Allowlisted Sports Feed Proxy
 * - GET/OPTIONS only, strict /api/ path allowlist, zero video bytes proxied
 * - Races mirror hosts concurrently via Promise.any to avoid Vercel timeouts
 */
const S1_HOSTS = [
  "https://matchora.pro",
  "https://matchora.st",
  "https://matchora.link",
  "https://matchora.cyou",
  "https://pecufa.cyou",
  "https://donani.cyou"
];

const S2_HOSTS = [
  "https://trendy448.st",
  "https://streamed.pk",
  "https://streamed.st"
];

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Cache-Control": "no-cache"
};

async function fetchMirror(host, path, timeoutMs = 4200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch(`${host}${path}`, {
      headers: HEADERS,
      signal: controller.signal,
      cache: "no-store"
    });
    if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
    const text = await upstream.text();
    const data = JSON.parse(text);
    return { host, data };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { s = "1", path = "" } = req.query || {};
  const cleanPath = String(path).trim();

  if (
    !cleanPath.startsWith("/api/") ||
    cleanPath.includes("..") ||
    cleanPath.includes("://") ||
    cleanPath.length > 300
  ) {
    return res.status(400).json({ error: "Invalid sports API path" });
  }

  const hosts = s === "2" ? S2_HOSTS : S1_HOSTS;

  try {
    const winner = await Promise.any(hosts.map((host) => fetchMirror(host, cleanPath, 4200)));
    res.setHeader("X-Sports-Host", winner.host);
    res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=45");
    return res.status(200).json(winner.data);
  } catch (_) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(502).json({ error: "Sports feed temporarily unavailable" });
  }
};
