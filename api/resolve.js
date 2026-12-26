// api/resolve.js
// Flixivo Direct HLS (.m3u8) Aggregator & Live Source Checker
// Pure-fetch providers: VidBolt (Server 1), Cinezo/Punkflix 4K (Server 4), + MediaMash OMSS backup

const DEFAULT_OMSS_URL = "https://backend-96in.onrender.com";
const DEFAULT_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function getConfiguredProviders() {
  const list = [];
  for (let i = 1; i <= 10; i++) {
    const val = process.env[`PROVIDER_${i}_URL`];
    if (val && val.trim()) list.push(val.trim().replace(/\/+$/, ""));
  }
  if (process.env.STREAM_PROVIDERS) {
    for (const entry of process.env.STREAM_PROVIDERS.split(",")) {
      const clean = entry.trim().replace(/\/+$/, "");
      if (clean && !list.includes(clean)) list.push(clean);
    }
  }
  return list;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function toAbsoluteUrl(rawUrl, baseUrl) {
  try {
    return new URL(rawUrl, baseUrl).toString();
  } catch (_) {
    return "";
  }
}

function formatResolutionLabel(resStr) {
  if (!resStr || typeof resStr !== "string") return "Auto";
  const match = resStr.match(/(\d+)\s*x\s*(\d+)/i);
  if (!match) return resStr;
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (w >= 3000 || h >= 2000) return "4K";
  if (w >= 1800 || h >= 1000) return "1080p";
  if (w >= 1200 || h >= 700) return "720p";
  return `${h}p`;
}

// ---------------------------------------------------------
// Provider 1: VidBolt (Pure fetch — Movies, TV, 1080p, Multi-Audio)
// ---------------------------------------------------------
async function fetchFromVidBolt({ type, id, s, e }) {
  const sources = [];
  const subtitles = [];

  const pageUrl =
    type === "tv"
      ? `https://vidbolt.pro/tv/${encodeURIComponent(id)}/${encodeURIComponent(s)}/${encodeURIComponent(e)}`
      : `https://vidbolt.pro/movie/${encodeURIComponent(id)}`;

  const apiUrl =
    type === "tv"
      ? `https://vidbolt.pro/api/resolve?type=tv&id=${encodeURIComponent(id)}&season=${encodeURIComponent(s)}&episode=${encodeURIComponent(e)}&hevc=0`
      : `https://vidbolt.pro/api/resolve?type=movie&id=${encodeURIComponent(id)}&hevc=0`;

  const htmlRes = await fetchWithTimeout(
    pageUrl,
    {
      headers: {
        "User-Agent": DEFAULT_UA,
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: "https://flixivo.vercel.app/",
        "Sec-Fetch-Dest": "iframe",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": "cross-site",
        "Upgrade-Insecure-Requests": "1",
      },
    },
    8000
  );

  if (!htmlRes.ok) return { sources, subtitles };
  const html = await htmlRes.text();

  const tokenMatch = html.match(/\b(\d{13}\.[A-Za-z0-9_-]{20,80})\b/);
  if (!tokenMatch) return { sources, subtitles };
  const token = tokenMatch[1];

  const rawCookies = htmlRes.headers.getSetCookie
    ? htmlRes.headers.getSetCookie()
    : [htmlRes.headers.get("set-cookie")].filter(Boolean);
  const cookies = rawCookies.map((c) => c.split(";")[0]).join("; ");

  const apiRes = await fetchWithTimeout(
    apiUrl,
    {
      headers: {
        "User-Agent": DEFAULT_UA,
        Accept: "*/*",
        Referer: pageUrl,
        "Sec-Fetch-Dest": "empty",
        "Sec-Fetch-Mode": "cors",
        "Sec-Fetch-Site": "same-origin",
        "x-vb-token": token,
        ...(cookies ? { Cookie: cookies } : {}),
      },
    },
    8000
  );

  if (!apiRes.ok) return { sources, subtitles };
  const data = await apiRes.json();

  const serverLabel = data?.stream?.server
    ? `VidBolt (${data.stream.server})`
    : "VidBolt";

  const rawSources = [
    ...(Array.isArray(data?.stream?.sources) ? data.stream.sources : []),
    ...(Array.isArray(data?.sources) ? data.sources : []),
  ];

  for (const item of rawSources) {
    if (!item?.url || typeof item.url !== "string") continue;
    const absUrl = toAbsoluteUrl(item.url, "https://vidbolt.pro/");
    if (!absUrl) continue;

    const topQuality =
      Array.isArray(item.qualities) && item.qualities.length
        ? item.qualities[0]
        : item.quality || "Auto";
    const isMp4 = item.kind === "mp4" || item.type === "mp4" || absUrl.toLowerCase().includes(".mp4");

    sources.push({
      provider: "vidbolt",
      name: `${serverLabel} • ${topQuality}`,
      quality: topQuality,
      type: isMp4 ? "mp4" : "m3u8",
      url: absUrl,
      referer: "https://vidbolt.pro/",
      origin: "https://vidbolt.pro",
      alreadyProxied: false,
    });
  }

  const rawSubs = [
    ...(Array.isArray(data?.stream?.subtitles) ? data.stream.subtitles : []),
    ...(Array.isArray(data?.subtitles) ? data.subtitles : []),
    ...(Array.isArray(data?.tracks) ? data.tracks : []),
  ];

  for (const sub of rawSubs) {
    const rawSubUrl = sub?.url || sub?.file || sub?.src;
    if (!rawSubUrl || typeof rawSubUrl !== "string") continue;
    const absSub = toAbsoluteUrl(rawSubUrl, "https://vidbolt.pro/");
    if (absSub) {
      subtitles.push({
        url: absSub,
        lang: sub.label || sub.language || sub.lang || sub.name || "Subtitle",
        alreadyProxied: false,
      });
    }
  }

  return { sources, subtitles };
}

// ---------------------------------------------------------
// Provider 2: Cinezo / Punkflix (Pure fetch — Direct 4K/1080p HLS, No Token)
// ---------------------------------------------------------
async function fetchFromCinezo({ type, id, s, e }) {
  const sources = [];
  const subtitles = [];

  const safeId = encodeURIComponent(id);
  const safeS = encodeURIComponent(s);
  const safeE = encodeURIComponent(e);

  const candidateJsonUrls =
    type === "tv"
      ? [
          `https://punkflix.net/tv/${safeId}/${safeS}/${safeE}.json`,
          `https://punkflix.net/tv/${safeId}-${safeS}-${safeE}.json`,
          `https://punkflix.net/tv/${safeId}/s${String(s).padStart(2, "0")}/e${String(e).padStart(2, "0")}.json`,
        ]
      : [`https://punkflix.net/movie/${safeId}.json`];

  const referer =
    type === "tv"
      ? `https://player.cinezo.live/embed/tv/${safeId}/${safeS}/${safeE}`
      : `https://player.cinezo.live/embed/movie/${safeId}`;

  let data = null;
  for (const jsonUrl of candidateJsonUrls) {
    try {
      const res = await fetchWithTimeout(
        jsonUrl,
        {
          headers: {
            "User-Agent": DEFAULT_UA,
            Accept: "*/*",
            Origin: "https://player.cinezo.live",
            Referer: referer,
          },
        },
        7000
      );
      if (res.ok) {
        data = await res.json();
        if (data && (data.stream || data.sources)) break;
      }
    } catch (_) {}
  }

  if (!data) return { sources, subtitles };

  const baseQuality = formatResolutionLabel(data?.quality?.resolution);
  const hdrTag = data?.quality?.hdr && data.quality.hdr !== "SDR" ? ` ${data.quality.hdr}` : "";
  const streamObj = data?.stream;

  if (streamObj && typeof streamObj === "object" && !Array.isArray(streamObj)) {
    // Prefer "original" / "master" / "hls" keys first
    const entries = Object.entries(streamObj).sort(([a], [b]) => {
      const rank = (k) => (k === "original" ? 0 : k === "master" || k === "hls" ? 1 : 2);
      return rank(a.toLowerCase()) - rank(b.toLowerCase());
    });

    for (const [label, val] of entries) {
      const rawUrl = typeof val === "string" ? val : val?.url;
      if (!rawUrl || typeof rawUrl !== "string") continue;
      if (!rawUrl.includes(".m3u8") && !rawUrl.includes(".mp4")) continue;

      const absUrl = toAbsoluteUrl(rawUrl, "https://punkflix.net/");
      if (!absUrl) continue;

      const isMp4 = absUrl.toLowerCase().includes(".mp4");
      const qLabel = label.toLowerCase() === "original" ? `${baseQuality}${hdrTag}` : label;

      sources.push({
        provider: "cinezo",
        name: `Cinezo • ${qLabel}`,
        quality: qLabel,
        type: isMp4 ? "mp4" : "m3u8",
        url: absUrl,
        referer: "https://player.cinezo.live/",
        origin: "https://player.cinezo.live",
        alreadyProxied: false,
      });
    }
  }

  const rawSubs = [
    ...(Array.isArray(data?.subtitles) ? data.subtitles : []),
    ...(Array.isArray(data?.tracks) ? data.tracks : []),
  ];
  for (const sub of rawSubs) {
    const rawSubUrl = sub?.url || sub?.file || sub?.src;
    if (!rawSubUrl || typeof rawSubUrl !== "string") continue;
    const absSub = toAbsoluteUrl(rawSubUrl, "https://punkflix.net/");
    if (absSub) {
      subtitles.push({
        url: absSub,
        lang: sub.label || sub.language || sub.lang || sub.name || "Subtitle",
        alreadyProxied: false,
      });
    }
  }

  return { sources, subtitles };
}

// ---------------------------------------------------------
// Provider 3: MediaMash / OMSS Backend (Backup)
// ---------------------------------------------------------
function normalizeOmssResponse(data, baseUrl) {
  const sources = [];
  const subtitles = [];
  const cleanBase = baseUrl.replace(/\/+$/, "");

  for (const item of data?.sources || []) {
    if (!item?.url || typeof item.url !== "string") continue;

    const provId = String(item?.provider?.id || "").toLowerCase();
    const provName = String(item?.provider?.name || "Direct HLS");
    if (provId === "example" || provId === "sample-plugin" || /\bexample\b/i.test(provName)) {
      continue;
    }

    const absUrl = toAbsoluteUrl(item.url, cleanBase);
    if (!absUrl) continue;

    const quality = item?.quality || "Auto";
    const audioLabel = item?.audioTracks?.[0]?.label;
    const audioTag = audioLabel && !provName.includes(audioLabel) ? ` • ${audioLabel}` : "";
    const isMp4 = item?.type === "mp4" || absUrl.toLowerCase().includes(".mp4");
    const alreadyProxied =
      item.url.startsWith("/") ||
      absUrl.startsWith(`${cleanBase}/v1/proxy`) ||
      absUrl.includes("/v1/proxy?");

    sources.push({
      provider: "omss",
      name: `${provName} (${quality}${audioTag})`,
      quality,
      type: isMp4 ? "mp4" : "m3u8",
      url: absUrl,
      referer: item?.headers?.Referer || item?.headers?.referer || "",
      origin: item?.headers?.Origin || item?.headers?.origin || "",
      alreadyProxied,
    });
  }

  for (const sub of data?.subtitles || []) {
    const rawSubUrl = sub?.url || sub?.file;
    if (!rawSubUrl || typeof rawSubUrl !== "string") continue;
    const absSub = toAbsoluteUrl(rawSubUrl, cleanBase);
    if (absSub) {
      subtitles.push({
        url: absSub,
        lang: sub.label || sub.language || sub.lang || "English",
        alreadyProxied: absSub.startsWith(cleanBase),
      });
    }
  }

  return { sources, subtitles };
}

async function fetchFromOmss(baseUrl, { type, id, s, e }) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const endpoint =
    type === "tv"
      ? `${cleanBase}/v1/tv/${encodeURIComponent(id)}/seasons/${encodeURIComponent(s)}/episodes/${encodeURIComponent(e)}`
      : `${cleanBase}/v1/movies/${encodeURIComponent(id)}`;

  const res = await fetchWithTimeout(
    endpoint,
    { headers: { Accept: "application/json", "User-Agent": "Flixivo-Resolver/2.2" } },
    10000
  );
  if (!res.ok) return { sources: [], subtitles: [] };
  const data = await res.json();
  return normalizeOmssResponse(data, cleanBase);
}

// ---------------------------------------------------------
// Live Stream Verifier (Checks #EXTM3U + Latency)
// ---------------------------------------------------------
async function verifyStream(candidate) {
  const start = Date.now();
  try {
    const headers = { "User-Agent": DEFAULT_UA };
    if (!candidate.alreadyProxied) {
      if (candidate.referer) headers.Referer = candidate.referer;
      if (candidate.origin) headers.Origin = candidate.origin;
    }

    const res = await fetchWithTimeout(
      candidate.url,
      { method: candidate.type === "mp4" ? "HEAD" : "GET", headers },
      4500
    );
    if (!res.ok) return null;

    if (candidate.type === "m3u8") {
      const text = await res.text();
      if (!text.includes("#EXTM3U")) return null;
    }

    return {
      ...candidate,
      latency: Date.now() - start,
    };
  } catch (_) {
    return null;
  }
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") return res.status(204).end();

  const { type = "movie", id, s = "1", e = "1", provider = "" } = req.query || {};
  if (!id || !/^\d+$/.test(String(id))) {
    return res.status(400).json({ ok: false, error: "Valid TMDB id is required" });
  }

  const cleanType = type === "tv" ? "tv" : "movie";
  const reqProvider = String(provider || "").trim().toLowerCase();
  const omssUrl = (process.env.OMSS_API_URL || DEFAULT_OMSS_URL).trim().replace(/\/+$/, "");
  const extraProviders = getConfiguredProviders();
  const proxyBase = (process.env.HLS_PROXY_BASE || "/api/hls-proxy").replace(/\/+$/, "");

  const candidates = [];
  const subtitles = [];
  const seenUrls = new Set();
  const seenSubs = new Set();

  const addResult = (r) => {
    for (const src of r.sources) {
      if (!seenUrls.has(src.url)) {
        seenUrls.add(src.url);
        candidates.push(src);
      }
    }
    for (const sub of r.subtitles) {
      if (!seenSubs.has(sub.url)) {
        seenSubs.add(sub.url);
        subtitles.push(sub);
      }
    }
  };

  const tasks = [];

  if (reqProvider === "vidbolt") {
    tasks.push(fetchFromVidBolt({ type: cleanType, id, s, e }).then(addResult));
  } else if (reqProvider === "cinezo") {
    tasks.push(fetchFromCinezo({ type: cleanType, id, s, e }).then(addResult));
  } else if (reqProvider === "omss" || reqProvider === "mediamash") {
    if (omssUrl) {
      tasks.push(fetchFromOmss(omssUrl, { type: cleanType, id, s, e }).then(addResult));
    }
    for (const baseUrl of extraProviders) {
      if (baseUrl !== omssUrl) {
        tasks.push(fetchFromOmss(baseUrl, { type: cleanType, id, s, e }).then(addResult));
      }
    }
  } else {
    tasks.push(fetchFromVidBolt({ type: cleanType, id, s, e }).then(addResult));
    tasks.push(fetchFromCinezo({ type: cleanType, id, s, e }).then(addResult));
    if (omssUrl) {
      tasks.push(fetchFromOmss(omssUrl, { type: cleanType, id, s, e }).then(addResult));
    }
    for (const baseUrl of extraProviders) {
      if (baseUrl !== omssUrl) {
        tasks.push(fetchFromOmss(baseUrl, { type: cleanType, id, s, e }).then(addResult));
      }
    }
  }

  await Promise.allSettled(tasks);

  const toCheck = candidates.slice(0, 10);
  const verified = (await Promise.all(toCheck.map(verifyStream)))
    .filter(Boolean)
    .sort((a, b) => a.latency - b.latency);

  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
  return res.status(200).json({
    ok: verified.length > 0,
    provider: reqProvider || "all",
    checked: toCheck.length,
    workingCount: verified.length,
    proxyBase,
    sources: verified,
    subtitles: subtitles.slice(0, 15),
  });
};
