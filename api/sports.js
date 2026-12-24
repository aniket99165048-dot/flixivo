const S1_HOSTS = [
  "https://matchora.pro",
  "https://matchora.st",
  "https://matchora.link",
  "https://matchora.cyou",
  "https://pecufa.cyou",
  "https://donani.cyou",
  "https://r1.zocatuc.cyou",
  "https://r2.zocatuc.cyou"
];

const S2_HOSTS = [
  "https://trendy448.st",
  "https://streamed.pk",
  "https://streamed.st"
];

const BROWSER_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*"
};

async function fetchOne(host, path, timeoutMs = 4200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch(`${host}${path}`, {
      headers: BROWSER_HEADERS,
      signal: controller.signal
    });
    if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
    const text = await upstream.text();
    const data = JSON.parse(text);
    return { host, data };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  const { s = "1", path = "" } = req.query;

  if (typeof path !== "string" || !path.startsWith("/api/")) {
    return res.status(400).json({ error: "Invalid request" });
  }

  const hosts = s === "2" ? S2_HOSTS : S1_HOSTS;

  try {
    // Race all mirrors in parallel so the fastest live host responds immediately (never hits Vercel 10s timeout)
    const winner = await Promise.any(hosts.map((host) => fetchOne(host, path, 4500)));

    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("X-Sports-Host", winner.host);
    res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=45");
    return res.status(200).json(winner.data);
  } catch (_) {
    return res.status(502).json({ error: "Feed unavailable" });
  }
}
