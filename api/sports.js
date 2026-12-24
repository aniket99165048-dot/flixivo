const S1_HOSTS = [
  "https://matchora.pro",
  "https://matchora.st"
];

module.exports = async (req, res) => {
  const { s = "1", path = "" } = req.query || {};

  if (typeof path !== "string" || !path.startsWith("/api/") || path.includes("..")) {
    return res.status(400).json({ error: "Invalid request" });
  }

  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "application/json",
    "Cache-Control": "no-cache"
  };

  const targets =
    s === "2"
      ? [`https://trendy448.st${path}`]
      : S1_HOSTS.map((host) => `${host}${path}`);

  for (const url of targets) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5500);
      const upstream = await fetch(url, { headers, signal: controller.signal, cache: "no-store" });
      clearTimeout(timer);

      if (!upstream.ok) continue;
      const data = await upstream.json();

      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      return res.status(200).json(data);
    } catch (_) {}
  }

  return res.status(502).json({ error: "Feed unavailable" });
};
