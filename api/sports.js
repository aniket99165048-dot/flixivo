const MATCHORA_HOSTS = [
  "https://matchora.pro",
  "https://matchora.st",
  "https://matchora.link",
  "https://matchora.cyou",
  "https://pecufa.cyou",
  "https://donani.cyou"
];

export default async function handler(req, res) {
  const { provider = "matchora", path = "" } = req.query;

  // Strict path allowlist so this proxy only hits sports API endpoints
  if (typeof path !== "string" || !path.startsWith("/api/")) {
    return res.status(400).json({ error: "Invalid API path" });
  }

  const targets =
    provider === "trend8"
      ? [`https://trendy448.st${path}`]
      : MATCHORA_HOSTS.map(host => `${host}${path}`);

  for (const url of targets) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const upstream = await fetch(url, {
        headers: { "User-Agent": "Flixivo-Sports/1.0", Accept: "application/json" },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!upstream.ok) continue;
      const data = await upstream.json();

      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
      return res.status(200).json(data);
    } catch (_) {
      // Try next upstream mirror
    }
  }

  return res.status(502).json({ error: "Sports upstream unavailable" });
}
