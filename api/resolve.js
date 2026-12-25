// api/resolve.js
// Flixivo Direct HLS (.m3u8) Aggregator & Live Source Checker (OMSS / MediaMash)
// Override backend anytime in Vercel Environment Variables via OMSS_API_URL.

const DEFAULT_OMSS_URL = "https://backend-96in.onrender.com";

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

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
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

function normalizeOmssResponse(data, baseUrl) {
  const sources = [];
  const subtitles = [];
  const cleanBase = baseUrl.replace(/\/+$/, "");

  for (const item of data?.sources || []) {
    if (!item?.url || typeof item.url !== "string") continue;

    // Filter out built-in test/example provider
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
    { headers: { Accept: "application/json", "User-Agent": "Flixivo-Resolver/2.0" } },
    15000
  );
  if (!res.ok) return { sources: [], subtitles: [] };
  const data = await res.json();
  return normalizeOmssResponse(data, cleanBase);
}

async function verifyStream(candidate) {
  const start = Date.now();
  try {
    const headers = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    };
    if (!candidate.alreadyProxied) {
      if (candidate.referer) headers.Referer = candidate.referer;
      if (candidate.origin) headers.Origin = candidate.origin;
    }

    const res = await fetchWithTimeout(
      candidate.url,
      { method: candidate.type === "mp4" ? "HEAD" : "GET", headers },
      4000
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

  const { type = "movie", id, s = "1", e = "1" } = req.query || {};
  if (!id || !/^\d+$/.test(String(id))) {
    return res.status(400).json({ ok: false, error: "Valid TMDB id is required" });
  }

  const cleanType = type === "tv" ? "tv" : "movie";
  const omssUrl = (process.env.OMSS_API_URL || DEFAULT_OMSS_URL).trim().replace(/\/+$/, "");
  const extraProviders = getConfiguredProviders();
  const proxyBase = (process.env.HLS_PROXY_BASE || "/api/hls-proxy").replace(/\/+$/, "");

  const candidates = [];
  const subtitles = [];
  const seenUrls = new Set();

  const addResult = (r) => {
    for (const src of r.sources) {
      if (!seenUrls.has(src.url)) {
        seenUrls.add(src.url);
        candidates.push(src);
      }
    }
    for (const sub of r.subtitles) {
      subtitles.push(sub);
    }
  };

  const tasks = [];
  if (omssUrl) {
    tasks.push(fetchFromOmss(omssUrl, { type: cleanType, id, s, e }).then(addResult));
  }
  for (const baseUrl of extraProviders) {
    if (baseUrl !== omssUrl) {
      tasks.push(fetchFromOmss(baseUrl, { type: cleanType, id, s, e }).then(addResult));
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
    checked: toCheck.length,
    workingCount: verified.length,
    proxyBase,
    sources: verified,
    subtitles: subtitles.slice(0, 12),
  });
};
