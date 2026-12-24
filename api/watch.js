const escapeHtml = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

module.exports = async (req, res) => {
  const proto = req.headers["x-forwarded-proto"] || "https";
  const host = req.headers.host;
  const baseUrl = `${proto}://${host}`;

  let html = "";
  for (const target of [`${baseUrl}/index.html`, `${baseUrl}/`]) {
    try {
      const htmlRes = await fetch(target);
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
    return res.status(500).send("Failed to load page");
  }

  const { type, id, s, e } = req.query || {};
  const apiKey = process.env.TMDB_API_KEY;

  if (apiKey && (type === "movie" || type === "tv") && /^\d+$/.test(id || "")) {
    try {
      const tmdbRes = await fetch(
        `https://api.themoviedb.org/3/${type}/${id}?api_key=${apiKey}`
      );
      if (tmdbRes.ok) {
        const data = await tmdbRes.json();
        const rawTitle = data.title || data.name || "Watch Online";
        const year = (data.release_date || data.first_air_date || "").slice(0, 4);
        const rating = data.vote_average ? `★ ${data.vote_average.toFixed(1)}` : "";
        const epTag = type === "tv" && s && e ? ` S${s}E${e}` : "";
        const fullTitle = `${rawTitle}${epTag}${year ? ` (${year})` : ""} — Flixivo`;

        const descParts = [rating, data.overview || `Watch ${rawTitle} in HD on Flixivo.`].filter(Boolean);
        const description = descParts.join(" • ").slice(0, 200);

        const imgPath = data.backdrop_path || data.poster_path;
        const image = imgPath
          ? `https://image.tmdb.org/t/p/w780${imgPath}`
          : `${baseUrl}/favicon.png`;
        const canonical =
          type === "tv"
            ? `${baseUrl}/tv/${id}/${s || 1}/${e || 1}`
            : `${baseUrl}/movie/${id}`;

        const safeTitle = escapeHtml(fullTitle);
        const safeDesc = escapeHtml(description);

        html = html
          .replace(/<title>.*?<\/title>/i, `<title>${safeTitle}</title>`)
          .replace(
            /<meta name="description" content=".*?" \/>/i,
            `<meta name="description" content="${safeDesc}" />`
          )
          .replace(
            /<link rel="canonical" href=".*?" \/>/i,
            `<link rel="canonical" href="${canonical}" />`
          )
          .replace(
            /<meta property="og:title" content=".*?" \/>/i,
            `<meta property="og:title" content="${safeTitle}" />`
          )
          .replace(
            /<meta property="og:description" content=".*?" \/>/i,
            `<meta property="og:description" content="${safeDesc}" />`
          )
          .replace(
            /<meta property="og:url" content=".*?" \/>/i,
            `<meta property="og:url" content="${canonical}" />`
          )
          .replace(
            /<meta property="og:image" content=".*?" \/>/i,
            `<meta property="og:image" content="${image}" />`
          );
      }
    } catch (_) {
      // Fallback to default index.html metadata
    }
  }

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
  return res.status(200).send(html);
};
