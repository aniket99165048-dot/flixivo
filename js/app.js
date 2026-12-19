(() => {
  "use strict";

  // =====================================================
  // CONFIG — Edit these settings anytime
  // =====================================================
  const SITE_NAME = "Flixivo";
  const TELEGRAM_URL = "https://t.me/YOUR_CHANNEL";
  const ENABLE_PREPLAY_AD = false;    // Set to true when you add your 300x250 ad code
  const ENABLE_ANTI_DEVTOOLS = true;  // Set to false temporarily if you need to debug
  const IMG_BASE = "https://image.tmdb.org/t/p/w500";

  const EMBED_SERVERS = [
    {
      name: "Server 1 (VidBolt)",
      getUrl: (id) => `https://vidbolt.st/movie/${id}`,
      sandbox: false
    }
    // Add Server 2 here:
    // {
    //   name: "Server 2",
    //   getUrl: (id) => `https://YOUR-EMBED-DOMAIN/movie/${id}`,
    //   sandbox: false
    // }
  ];

  // =====================================================
  // ANTI-INSPECT / F12 DETERRENT
  // =====================================================
  if (ENABLE_ANTI_DEVTOOLS) {
    document.addEventListener("contextmenu", (e) => e.preventDefault());

    document.addEventListener("keydown", (e) => {
      const key = e.key.toUpperCase();
      const ctrlOrCmd = e.ctrlKey || e.metaKey;

      if (
        e.key === "F12" ||
        (ctrlOrCmd && e.shiftKey && ["I", "J", "C"].includes(key)) ||
        (ctrlOrCmd && ["U", "S"].includes(key))
      ) {
        e.preventDefault();
        return false;
      }
    });

    setInterval(() => {
      const start = performance.now();
      debugger;
      if (performance.now() - start > 120) {
        document.body.innerHTML =
          '<div style="height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0f;color:#e50914;font-family:sans-serif;text-align:center;padding:20px;"><h2>Developer Tools are disabled on this site. Please close DevTools and refresh.</h2></div>';
      }
    }, 1500);
  }

  // =====================================================
  // DOM ELEMENTS
  // =====================================================
  document.getElementById("telegram-link").href = TELEGRAM_URL;
  document.getElementById("logo-btn").textContent = SITE_NAME.toUpperCase();

  const grid = document.getElementById("movie-grid");
  const gridHeading = document.getElementById("grid-heading");
  const playerSection = document.getElementById("player-section");
  const nowPlayingTitle = document.getElementById("now-playing-title");
  const movieMeta = document.getElementById("movie-meta");
  const movieOverview = document.getElementById("movie-overview");
  const serverBar = document.getElementById("server-bar");
  const watchlistBtn = document.getElementById("watchlist-btn");
  const shareBtn = document.getElementById("share-btn");
  const loadMoreBtn = document.getElementById("load-more");
  const continueSection = document.getElementById("continue-section");
  const continueStrip = document.getElementById("continue-strip");
  const similarWrap = document.getElementById("similar-wrap");
  const similarStrip = document.getElementById("similar-strip");
  const preplayOverlay = document.getElementById("preplay-ad");
  const skipAdBtn = document.getElementById("skip-ad-btn");

  let streamFrame = document.getElementById("stream-frame");
  let currentEndpoint = "/movie/now_playing";
  let currentExtraParams = "";
  let currentPage = 1;
  let totalPages = 1;
  let currentMovie = null;
  let currentServerIndex = 0;
  let adTimer = null;

  const getStored = (key) => JSON.parse(localStorage.getItem(key) || "[]");
  const setStored = (key, val) => localStorage.setItem(key, JSON.stringify(val));

  async function apiFetch(endpoint, extraParams = "") {
    const qs = extraParams ? `&${extraParams}` : "";
    const res = await fetch(`/api/tmdb?endpoint=${encodeURIComponent(endpoint)}${qs}`);
    if (!res.ok) throw new Error("API error");
    return res.json();
  }

  function createCard(movie) {
    const card = document.createElement("div");
    card.className = "card";

    const img = document.createElement("img");
    img.className = "poster";
    img.loading = "lazy";
    img.alt = movie.title || "Movie";
    img.src = movie.poster_path
      ? `${IMG_BASE}${movie.poster_path}`
      : "https://via.placeholder.com/300x450/1d1d2c/ffffff?text=No+Poster";

    const info = document.createElement("div");
    info.className = "card-info";

    const title = document.createElement("div");
    title.className = "card-title";
    title.textContent = movie.title;

    const meta = document.createElement("div");
    meta.className = "card-meta";
    const year = movie.release_date ? movie.release_date.slice(0, 4) : "N/A";
    const rating = movie.vote_average ? movie.vote_average.toFixed(1) : "-";
    meta.textContent = `${year} • ★ ${rating}`;

    info.appendChild(title);
    info.appendChild(meta);
    card.appendChild(img);
    card.appendChild(info);
    card.addEventListener("click", () => openPlayer(movie));
    return card;
  }

  async function loadMovies(endpoint, extraParams = "", page = 1, append = false, heading = "") {
    currentEndpoint = endpoint;
    currentExtraParams = extraParams;
    currentPage = page;
    if (heading) gridHeading.textContent = heading;

    if (!append) {
      grid.innerHTML = "<p>Loading...</p>";
      loadMoreBtn.style.display = "none";
    }

    try {
      const params = extraParams ? `${extraParams}&page=${page}` : `page=${page}`;
      const data = await apiFetch(endpoint, params);
      totalPages = data.total_pages || 1;
      if (!append) grid.innerHTML = "";
      const results = data.results || [];
      if (!results.length && !append) {
        grid.innerHTML = "<p>No movies found.</p>";
        return;
      }
      results.forEach((m) => grid.appendChild(createCard(m)));
      loadMoreBtn.style.display = currentPage < totalPages ? "inline-block" : "none";
    } catch (e) {
      if (!append) {
        grid.innerHTML = "<p>Failed to load movies. Make sure TMDB_API_KEY is set in Vercel.</p>";
      }
    }
  }

  function showPreplayAd(onComplete) {
    clearInterval(adTimer);
    streamFrame.src = "about:blank";
    let sec = 5;
    preplayOverlay.classList.add("show");
    skipAdBtn.disabled = true;
    skipAdBtn.textContent = `Skip Ad in ${sec}s`;

    adTimer = setInterval(() => {
      sec--;
      if (sec <= 0) {
        clearInterval(adTimer);
        skipAdBtn.disabled = false;
        skipAdBtn.textContent = "Continue to Movie ▶";
      } else {
        skipAdBtn.textContent = `Skip Ad in ${sec}s`;
      }
    }, 1000);

    skipAdBtn.onclick = () => {
      preplayOverlay.classList.remove("show");
      onComplete();
    };
  }

  async function openPlayer(movie) {
    currentMovie = movie;
    playerSection.style.display = "block";
    nowPlayingTitle.textContent = movie.title || `Movie #${movie.id}`;
    document.title = `${movie.title || "Watch"} — ${SITE_NAME}`;

    const url = new URL(window.location);
    url.searchParams.set("movie", movie.id);
    history.replaceState(null, "", url);

    saveContinueWatching(movie);
    updateWatchlistButton();
    renderServerButtons();

    if (ENABLE_PREPLAY_AD) {
      showPreplayAd(() => loadServer(currentServerIndex));
    } else {
      preplayOverlay.classList.remove("show");
      loadServer(currentServerIndex);
    }

    window.scrollTo({ top: 0, behavior: "smooth" });

    movieMeta.textContent = "Loading details...";
    movieOverview.textContent = "";
    similarWrap.style.display = "none";

    try {
      const full = await apiFetch(`/movie/${movie.id}`, "append_to_response=similar");
      currentMovie = full;
      nowPlayingTitle.textContent = full.title;
      document.title = `${full.title} — ${SITE_NAME}`;
      const year = full.release_date ? full.release_date.slice(0, 4) : "N/A";
      const runtime = full.runtime ? `${full.runtime} min` : "";
      const rating = full.vote_average ? `★ ${full.vote_average.toFixed(1)}` : "";
      movieMeta.textContent = [year, runtime, rating].filter(Boolean).join(" • ");
      movieOverview.textContent = full.overview || "No description available.";

      const similar = (full.similar && full.similar.results) || [];
      if (similar.length) {
        similarStrip.innerHTML = "";
        similar.slice(0, 10).forEach((m) => similarStrip.appendChild(createCard(m)));
        similarWrap.style.display = "block";
      }
    } catch (e) {
      movieMeta.textContent = `TMDB ID: ${movie.id}`;
    }
  }

  function loadServer(index) {
    currentServerIndex = index;
    const server = EMBED_SERVERS[index];

    // Replace iframe cleanly so sandbox changes always apply across browsers
    const freshFrame = document.createElement("iframe");
    freshFrame.id = "stream-frame";
    freshFrame.allowFullscreen = true;
    freshFrame.allow = "autoplay; fullscreen";
    if (server.sandbox) {
      freshFrame.setAttribute(
        "sandbox",
        "allow-scripts allow-same-origin allow-forms allow-presentation"
      );
    }
    freshFrame.src = server.getUrl(currentMovie.id);

    streamFrame.replaceWith(freshFrame);
    streamFrame = freshFrame;
    renderServerButtons();
  }

  function renderServerButtons() {
    serverBar.innerHTML = "<span>Server:</span>";
    EMBED_SERVERS.forEach((server, idx) => {
      const btn = document.createElement("button");
      btn.textContent = server.name;
      if (idx === currentServerIndex) btn.classList.add("active");
      btn.addEventListener("click", () => {
        preplayOverlay.classList.remove("show");
        loadServer(idx);
      });
      serverBar.appendChild(btn);
    });
  }

  function saveContinueWatching(movie) {
    let list = getStored("sb_continue").filter((m) => m.id !== movie.id);
    list.unshift({
      id: movie.id,
      title: movie.title,
      poster_path: movie.poster_path || null,
      release_date: movie.release_date || "",
      vote_average: movie.vote_average || 0
    });
    setStored("sb_continue", list.slice(0, 10));
    renderContinueWatching();
  }

  function renderContinueWatching() {
    const list = getStored("sb_continue");
    if (!list.length) {
      continueSection.style.display = "none";
      return;
    }
    continueStrip.innerHTML = "";
    list.forEach((m) => continueStrip.appendChild(createCard(m)));
    continueSection.style.display = "block";
  }

  function updateWatchlistButton() {
    const exists = getStored("sb_watchlist").some((m) => m.id === currentMovie.id);
    watchlistBtn.textContent = exists ? "✓ In My List" : "+ My List";
    watchlistBtn.classList.toggle("active", exists);
  }

  watchlistBtn.addEventListener("click", () => {
    if (!currentMovie) return;
    let list = getStored("sb_watchlist");
    if (list.some((m) => m.id === currentMovie.id)) {
      list = list.filter((m) => m.id !== currentMovie.id);
    } else {
      list.unshift({
        id: currentMovie.id,
        title: currentMovie.title,
        poster_path: currentMovie.poster_path || null,
        release_date: currentMovie.release_date || "",
        vote_average: currentMovie.vote_average || 0
      });
    }
    setStored("sb_watchlist", list);
    updateWatchlistButton();
  });

  shareBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      shareBtn.textContent = "Copied!";
      setTimeout(() => (shareBtn.textContent = "Copy Link"), 1500);
    } catch (e) {
      shareBtn.textContent = "Copy from URL bar";
    }
  });

  document.getElementById("close-player").addEventListener("click", () => {
    clearInterval(adTimer);
    preplayOverlay.classList.remove("show");
    streamFrame.src = "about:blank";
    playerSection.style.display = "none";
    document.title = `${SITE_NAME} — Watch Latest Movies Online`;
    const url = new URL(window.location);
    url.searchParams.delete("movie");
    history.replaceState(null, "", url);
  });

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      if (btn.dataset.mode === "watchlist") {
        gridHeading.textContent = "My Saved List";
        loadMoreBtn.style.display = "none";
        const saved = getStored("sb_watchlist");
        grid.innerHTML = "";
        if (!saved.length) {
          grid.innerHTML = "<p>No saved movies yet. Open any movie and click + My List.</p>";
          return;
        }
        saved.forEach((m) => grid.appendChild(createCard(m)));
        return;
      }

      loadMovies(btn.dataset.endpoint, btn.dataset.params || "", 1, false, btn.textContent);
    });
  });

  document.getElementById("search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = document.getElementById("search-input").value.trim();
    if (!q) return;

    if (/^\d+$/.test(q)) {
      openPlayer({ id: Number(q), title: `Movie #${q}` });
      return;
    }

    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    loadMovies("/search/movie", `query=${encodeURIComponent(q)}`, 1, false, `Results for "${q}"`);
  });

  loadMoreBtn.addEventListener("click", () => {
    loadMovies(currentEndpoint, currentExtraParams, currentPage + 1, true);
  });

  document.getElementById("logo-btn").addEventListener("click", () => {
    document.querySelector(".tab").click();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // Boot
  renderContinueWatching();
  loadMovies("/movie/now_playing", "", 1, false, "Latest Releases");

  const sharedId = new URLSearchParams(window.location.search).get("movie");
  if (sharedId && /^\d+$/.test(sharedId)) {
    openPlayer({ id: Number(sharedId), title: `Loading Movie #${sharedId}...` });
  }
})();