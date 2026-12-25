// workers/hls-proxy-worker.js
// Optional FREE Cloudflare Worker HLS Proxy (100,000 free requests/day, no card needed)
// Deploy: Cloudflare Dashboard -> Workers & Pages -> Create Worker -> Paste this code
// Then set HLS_PROXY_BASE=https://your-worker.your-subdomain.workers.dev in Vercel Environment Variables.

export default {
  async fetch(request) {
    const cors = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
      "Access-Control-Allow-Headers": "Range, Origin, Accept, Content-Type",
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const reqUrl = new URL(request.url);
    const targetRaw = reqUrl.searchParams.get("url");
    const referer = reqUrl.searchParams.get("referer") || "";
    const origin = reqUrl.searchParams.get("origin") || "";

    if (!targetRaw) {
      return new Response("Missing url parameter", { status: 400, headers: cors });
    }

    let target;
    try {
      target = new URL(targetRaw);
      if (target.protocol !== "http:" && target.protocol !== "https:") throw new Error();
    } catch {
      return new Response("Invalid url", { status: 400, headers: cors });
    }

    const headers = new Headers({
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      Accept: "*/*",
    });
    if (referer) {
      headers.set("Referer", referer);
      if (!origin) {
        try { headers.set("Origin", new URL(referer).origin); } catch {}
      }
    }
    if (origin) headers.set("Origin", origin);
    const range = request.headers.get("Range");
    if (range) headers.set("Range", range);

    const upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      redirect: "follow",
    });

    const ct = upstream.headers.get("content-type") || "";
    const finalUrl = upstream.url || target.toString();
    const isPlaylist = finalUrl.toLowerCase().includes(".m3u8") || ct.toLowerCase().includes("mpegurl");

    const proxyPrefix = `${reqUrl.origin}${reqUrl.pathname}`;
    const makeProxy = (abs) => {
      const p = new URLSearchParams({ url: abs });
      if (referer) p.set("referer", referer);
      if (origin) p.set("origin", origin);
      return `${proxyPrefix}?${p.toString()}`;
    };

    if (isPlaylist && request.method !== "HEAD") {
      const text = await upstream.text();
      if (text.trimStart().startsWith("#EXTM3U")) {
        const rewritten = text
          .split(/\r?\n/)
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;
            if (trimmed.startsWith("#")) {
              return trimmed.replace(/URI="([^"]+)"/g, (_, uri) => {
                try { return `URI="${makeProxy(new URL(uri, finalUrl).toString())}"`; } catch { return `URI="${uri}"`; }
              });
            }
            try { return makeProxy(new URL(trimmed, finalUrl).toString()); } catch { return line; }
          })
          .join("\n");

        return new Response(rewritten, {
          status: 200,
          headers: {
            ...cors,
            "Content-Type": "application/vnd.apple.mpegurl; charset=utf-8",
            "Cache-Control": "no-cache",
          },
        });
      }
      return new Response(text, { status: upstream.status, headers: { ...cors, "Content-Type": ct || "text/plain" } });
    }

    const outHeaders = new Headers(upstream.headers);
    Object.entries(cors).forEach(([k, v]) => outHeaders.set(k, v));
    return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
  },
};
