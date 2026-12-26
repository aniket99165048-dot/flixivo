/**
 * Flixivo V25 — Optional Metadata-Only Cloudflare Worker Health Probe
 * - Strictly allowlisted hostnames only (prevents SSRF / open proxy abuse)
 * - Probes manifest reachability via HEAD/GET (<2ms CPU, zero video chunks proxied)
 */
const ALLOWED_HOSTS = new Set([
  // Add ONLY your own authorized direct HLS / MP4 CDN hostnames here, e.g.:
  // "cdn.yourdomain.com"
]);

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }
    if (request.method !== "GET") {
      return json({ ok: false, status: "red", reason: "Method not allowed" }, 405);
    }

    const reqUrl = new URL(request.url);
    const targetRaw = reqUrl.searchParams.get("url") || "";

    let target;
    try {
      target = new URL(targetRaw);
    } catch {
      return json({ ok: false, status: "red", reason: "Invalid URL" }, 400);
    }

    if (target.protocol !== "https:" || !ALLOWED_HOSTS.has(target.hostname)) {
      return json({ ok: false, status: "yellow", reason: "Host not in allowlist" }, 403);
    }

    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);

    try {
      const res = await fetch(target.href, { method: "HEAD", signal: controller.signal });
      const latencyMs = Date.now() - start;
      const ok = res.ok || res.status === 206;
      return json({
        ok,
        status: ok ? "green" : res.status === 403 || res.status === 429 ? "yellow" : "red",
        httpStatus: res.status,
        latencyMs,
        reason: ok ? "HEAD reachable" : `HTTP ${res.status}`,
        checkedAt: new Date().toISOString()
      });
    } catch {
      return json({
        ok: false,
        status: "red",
        httpStatus: 504,
        latencyMs: Date.now() - start,
        reason: "Probe timed out",
        checkedAt: new Date().toISOString()
      });
    } finally {
      clearTimeout(timer);
    }
  }
};

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "https://flixivo.vercel.app",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Cache-Control": "public, max-age=300"
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders() }
  });
}
