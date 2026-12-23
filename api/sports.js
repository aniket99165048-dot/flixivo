const S1_HOSTS = [
  "https://matchora.pro",
  "https://matchora.st",
  "https://matchora.link",
  "https://matchora.cyou",
  "https://pecufa.cyou",
  "https://donani.cyou"
];

const S3_HLS_FEEDS = [
  "https://raw.githubusercontent.com/byte-capsule/FanCode-Hls-Fetcher/main/Fancode_hls_m3u8.Json",
  "https://raw.githubusercontent.com/byte-capsule/FanCode-Hls-Fetcher/main/gg.m3u8.Json"
];

function sanitizeHlsMatches(payload) {
  const list = Array.isArray(payload)
    ? payload
    : (payload && (payload.matches || payload.events || payload.data)) || [];

  return list
    .map((m, idx) => {
      const streams = [];
      const seen = new Set();
      const addStream = (url, label) => {
        if (typeof url === "string" && url.startsWith("http") && !seen.has(url)) {
          seen.add(url);
          streams.push({ url, label });
        }
      };

      addStream(m.adfree_url, "HD Stream 1");
      addStream(m.dai_url, streams.length ? "HD Stream 2" : "HD Stream 1");
      addStream(m.stream_link || m.src || m.m3u8 || m.url, `HD Stream ${streams.length + 1}`);

      if (m.STREAMING_CDN && typeof m.STREAMING_CDN === "object") {
        Object.values(m.STREAMING_CDN).forEach((v) => {
          if (typeof v === "string" && v.startsWith("http")) {
            addStream(v, `HD Stream ${streams.length + 1}`);
          }
        });
      }

      return {
        id: String(m.match_id || m.id || idx + 1),
        sport: String(m.event_catagory || m.event_category || m.sport || "cricket").toLowerCase(),
        league: String(m.event_name || m.tournament || m.league || "Live Sports"),
        title: String(m.match_name || m.title || (m.team_1 && m.team_2 ? `${m.team_1} vs ${m.team_2}` : "Live Match")),
        home: String(m.team_1 || ""),
        away: String(m.team_2 || ""),
        homeBadge: typeof m.team_1_flag === "string" ? m.team_1_flag : "",
        awayBadge: typeof m.team_2_flag === "string" ? m.team_2_flag : "",
        banner: typeof m.banner === "string" ? m.banner : (typeof m.src_img === "string" ? m.src_img : ""),
        status: String(m.status || "LIVE").toUpperCase(),
        startTime: m.startTime || m.start_time || "",
        streams
      };
    })
    .filter((item) => item.streams.length > 0);
}

export default async function handler(req, res) {
  const { s = "1", path = "" } = req.query;

  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "application/json"
  };

  // Server 3: Live HLS JSON feed (credits & upstream metadata stripped server-side)
  if (s === "3") {
    for (const url of S3_HLS_FEEDS) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        const upstream = await fetch(url, { headers, signal: controller.signal });
        clearTimeout(timer);

        if (!upstream.ok) continue;
        const raw = await upstream.json();
        const matches = sanitizeHlsMatches(raw);

        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=60");
        return res.status(200).json({ total: matches.length, matches });
      } catch (_) {}
    }
    return res.status(502).json({ error: "Feed unavailable" });
  }

  if (typeof path !== "string" || !path.startsWith("/api/")) {
    return res.status(400).json({ error: "Invalid request" });
  }

  const targets =
    s === "2"
      ? [`https://trendy448.st${path}`]
      : S1_HOSTS.map((host) => `${host}${path}`);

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
