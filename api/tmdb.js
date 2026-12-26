module.exports = async (req, res) => {
  const apiKey = process.env.TMDB_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "TMDB_API_KEY is not set in Vercel" });
  }

  const { endpoint, ...rest } = req.query;
  if (!endpoint || !endpoint.startsWith("/") || endpoint.includes("..")) {
    return res.status(400).json({ error: "Invalid endpoint" });
  }

  const params = new URLSearchParams({ ...rest, api_key: apiKey });
  const url = `https://api.themoviedb.org/3${endpoint}?${params.toString()}`;

  try {
    const response = await fetch(url);
    const data = await response.json();
    res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");
    return res.status(response.status).json(data);
  } catch (err) {
    return res.status(502).json({ error: "Failed to fetch from TMDB" });
  }
};
