const S2_HOSTS = [
  "https://matchora.pro",
  "https://matchora.st",
  "https://matchora.link",
  "https://matchora.cyou",
  "https://pecufa.cyou",
  "https://donani.cyou"
];

export default async function handler(req, res) {
  const { s = "1", path = "" } = req.query;

  if (typeof path !== "string" || !path.startsWith("/api/")) {
    return res.status(400).json({ error: "Invalid request" });
  }

  let targets = [];
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "application/json"
  };

  if (s === "1") {
    targets = [`https://sports4u.st${path}`];
    headers.Referer = "https://sports4u.st/";
    headers.Origin = "https://sports4u.st";
  } else if (s === "3") {
    targets = [`https://trendy448.st${path}`];
  } else {
    targets = S2_HOSTS.map((host) => `${host}${path}`);
  }

  for (const url of targets) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5500);
      const upstream = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timer);

      if (!upstream.ok) continue;
      const data = await upstream.json();

      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, s-maxage=25, stale-while-revalidate=60");
      return res.status(200).json(data);
    } catch (_) {}
  }

  return res.status(502).json({ error: "Feed unavailable" });
}
