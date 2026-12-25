// api/hls-proxy.js
// CORS & Referer proxy for HLS (.m3u8) manifests, video segments (.ts/.m4s), and subtitles (.vtt)

const BLOCKED_HOSTS = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[::1\])/i;

function isAllowedTarget(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (BLOCKED_HOSTS.test(u.hostname)) return null;
    return u;
  } catch (_) {
    return null;
  }
}

function buildProxyLink(targetUrl, referer, origin) {
  const params = new URLSearchParams({ url: targetUrl });
  if (referer) params.set("referer", referer);
  if (origin) params.set("origin", origin);
  return `/api/hls-proxy?${params.toString()}`;
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Range, Origin, Accept, Content-Type");

  if (req.method === "OPTIONS") return res.status(204).end();

  const { url, referer = "", origin = "" } = req.query || {};
  const target = isAllowedTarget(url);
  if (!target) {
    return res.status(400).send("Invalid or missing target url");
  }

  try {
    const upstreamHeaders = {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "*/*",
    };
    if (referer) {
      upstreamHeaders.Referer = referer;
      if (!origin) {
        try {
          upstreamHeaders.Origin = new URL(referer).origin;
        } catch (_) {}
      }
    }
    if (origin) upstreamHeaders.Origin = origin;
    if (req.headers.range) upstreamHeaders.Range = req.headers.range;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let upstream;
    try {
      upstream = await fetch(target.toString(), {
        method: req.method === "HEAD" ? "HEAD" : "GET",
        headers: upstreamHeaders,
        redirect: "follow",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status).send("Upstream stream error");
    }

    const contentType = upstream.headers.get("content-type") || "";
    const finalUrl = upstream.url || target.toString();
    const lowerUrl = finalUrl.toLowerCase();
    const isPlaylist =
      lowerUrl.includes(".m3u8") ||
      contentType.toLowerCase().includes("mpegurl") ||
      contentType.toLowerCase().includes("x-mpegurl");

    if (isPlaylist && req.method !== "HEAD") {
      const text = await upstream.text();
      if (text.trimStart().startsWith("#EXTM3U")) {
        const rewritten = text
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith("#")) {
              return trimmed.replace(/URI="([^"]+)"/g, (_, uri) => {
                try {
                  const abs = new URL(uri, finalUrl).toString();
                  return `URI="${buildProxyLink(abs, referer, origin)}"`;
                } catch (_) {
                  return `URI="${uri}"`;
                }
              });
            }
            try {
              const abs = new URL(trimmed, finalUrl).toString();
              return buildProxyLink(abs, referer, origin);
            } catch (_) {
              return line;
            }
          })
          .join("\n");

        res.setHeader("Content-Type", "application/vnd.apple.mpegurl; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache");
        return res.status(200).send(rewritten);
      }

      res.setHeader("Content-Type", contentType || "text/plain; charset=utf-8");
      return res.status(200).send(text);
    }

    if (contentType) res.setHeader("Content-Type", contentType);
    const contentLength = upstream.headers.get("content-length");
    const contentRange = upstream.headers.get("content-range");
    const acceptRanges = upstream.headers.get("accept-ranges");
    if (contentLength) res.setHeader("Content-Length", contentLength);
    if (contentRange) res.setHeader("Content-Range", contentRange);
    if (acceptRanges) res.setHeader("Accept-Ranges", acceptRanges);
    res.setHeader("Cache-Control", "public, max-age=300");

    if (req.method === "HEAD") return res.status(upstream.status).end();

    const buffer = Buffer.from(await upstream.arrayBuffer());
    return res.status(upstream.status).send(buffer);
  } catch (err) {
    return res.status(502).send("HLS Proxy request failed");
  }
};
