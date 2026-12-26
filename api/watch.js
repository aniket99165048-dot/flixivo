/**
 * Flixivo V25 — Dynamic SEO & Social Meta Renderer for /movie/:id & /tv/:id/:s/:e
 * - Updates title, description, canonical, Open Graph, Twitter cards, and JSON-LD
 */
const escapeHtml = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

async function fetchWithTimeout(url, timeoutMs = 6000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).send("Method Not Allowed");
  }

  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers.host || "flixivo.vercel.app";
  const baseUrl = `${proto}://${host}`;

  let html = "";
  for (const target of [`${baseUrl}/index.html`, `${baseUrl}/`]) {
    try {
      const htmlRes = await fetchWithTimeout(target, 5000);
      if (htmlRes.ok) {
        const text = await htmlRes.text();
        if (text && text.includes("<html")) {
          html = text;
          break;
        }
      }
    } catch (_) {}
  }

  if (!html) {
    return res.status(502).send("Failed to load Flixivo shell");
  }

  const { type, id, s, e } = req.query || {};
  const apiKey = process.env.TMDB_API_KEY;
  const cleanType = type === "tv" ? "tv" : type === "movie" ? "movie" : "";
  const cleanId = /^\d+$/.test(String(id || "")) ? String(id) : "";
  const cleanS = /^\d+$/.test(String(s || "")) ? String(s) : "1";
  const cleanE = /^\d+$/.test(String(e || "")) ? String(e) : "1";

  if (apiKey && cleanType && cleanId) {
    try {
      const tmdbRes = await fetchWithTimeout(
        `https://api.themoviedb.org/3/${cleanType}/${cleanId}?api_key=${encodeURIComponent(apiKey)}`,
        5500
      );
      if (tmdbRes.ok) {
        const data = await tmdbRes.json();
        const rawTitle = data.title || data.name || "Watch Online";
        const releaseDate = data.release_date || data.first_air_date || "";
        const year = releaseDate.slice(0, 4);
        const rating = data.vote_average ? `★ ${Number(data.vote_average).toFixed(1)}` : "";
        const epTag = cleanType === "tv" && s && e ? ` S${cleanS}E${cleanE}` : "";
        const fullTitle = `${rawTitle}${epTag}${year ? ` (${year})` : ""} — Flixivo`;

        const descParts = [rating, data.overview || `Explore ${rawTitle} details, cast, trailers, and playback on Flixivo.`].filter(Boolean);
        const description = descParts.join(" • ").slice(0, 220);

        const imgPath = data.backdrop_path || data.poster_path;
        const image = imgPath
          ? `https://image.tmdb.org/t/p/w780${imgPath}`
          : `${baseUrl}/favicon.png`;
        const canonical =
          cleanType === "tv"
            ? `${baseUrl}/tv/${cleanId}/${cleanS}/${cleanE}`
            : `${baseUrl}/movie/${cleanId}`;

        const safeTitle = escapeHtml(fullTitle);
        const safeDesc = escapeHtml(description);
        const safeCanonical = escapeHtml(canonical);
        const safeImage = escapeHtml(image);

        html = html
          .replace(/<title>.*?<\/title>/i, () => `<title>${safeTitle}</title>`)
          .replace(/<meta name="description" content=".*?"\s*\/?>/i, () => `<meta name="description" content="${safeDesc}" />`)
          .replace(/<link rel="canonical" href=".*?"\s*\/?>/i, () => `<link rel="canonical" href="${safeCanonical}" />`)
          .replace(/<meta property="og:title" content=".*?"\s*\/?>/i, () => `<meta property="og:title" content="${safeTitle}" />`)
          .replace(/<meta property="og:description" content=".*?"\s*\/?>/i, () => `<meta property="og:description" content="${safeDesc}" />`)
          .replace(/<meta property="og:url" content=".*?"\s*\/?>/i, () => `<meta property="og:url" content="${safeCanonical}" />`)
          .replace(/<meta property="og:image" content=".*?"\s*\/?>/i, () => `<meta property="og:image" content="${safeImage}" />`)
          .replace(/<meta name="twitter:title" content=".*?"\s*\/?>/i, () => `<meta name="twitter:title" content="${safeTitle}" />`)
          .replace(/<meta name="twitter:description" content=".*?"\s*\/?>/i, () => `<meta name="twitter:description" content="${safeDesc}" />`)
          .replace(/<meta name="twitter:image" content=".*?"\s*\/?>/i, () => `<meta name="twitter:image" content="${safeImage}" />`);

        const schemaObj = {
          "@context": "https://schema.org",
          "@type": cleanType === "tv" ? "TVSeries" : "Movie",
          name: rawTitle,
          url: canonical,
          image,
          description,
          datePublished: releaseDate || undefined,
          aggregateRating: data.vote_average && data.vote_count
            ? {
                "@type": "AggregateRating",
                ratingValue: Number(data.vote_average).toFixed(1),
                bestRating: "10",
                ratingCount: Number(data.vote_count)
              }
            : undefined
        };
        const schemaTag = `<script type="application/ld+json">${JSON.stringify(schemaObj).replace(/<\//g, "<\\/")}</script>`;
        html = html.replace("</head>", () => `  ${schemaTag}\n</head>`);
      }
    } catch (_) {
      // Fallback gracefully to default index.html shell
    }
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  return res.status(200).send(html);
};
