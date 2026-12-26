(() => {
  "use strict";

  // =====================================================
  // CONFIG & METADATA MAPS
  // =====================================================
  const SITE_NAME = "Flixivo";
  const TELEGRAM_URL = "https://t.me/flixivo_vercel";
  const IMG_BASE = "https://image.tmdb.org/t/p/w342";
  const STILL_BASE = "https://image.tmdb.org/t/p/w300";
  const BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";
  const PROFILE_BASE = "https://image.tmdb.org/t/p/w185";

  const TODAY_YMD = new Date().toISOString().slice(0, 10);
  const isUpcomingDate = (d) => Boolean(d) && d > TODAY_YMD;

  const GENRE_MAP = {
    28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
    99: "Documentary", 18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History",
    27: "Horror", 10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Sci-Fi",
    10770: "TV Movie", 53: "Thriller", 10752: "War", 37: "Western",
    10759: "Action & Adv", 10762: "Kids", 10763: "News", 10764: "Reality",
    10765: "Sci-Fi & Fantasy", 10766: "Soap", 10767: "Talk", 10768: "War & Politics"
  };

  const LANG_MAP = {
    en: "EN", hi: "HI", ta: "TA", te: "TE", ml: "ML", kn: "KN", ja: "JA",
    ko: "KO", es: "ES", fr: "FR", de: "DE", it: "IT", zh: "ZH", pt: "PT",
    ru: "RU", tr: "TR", th: "TH", pa: "PA", mr: "MR", bn: "BN", ar: "AR"
  };

  // All catalog rows — zero release-date exclusion so upcoming & classic titles appear naturally
  const HOME_ROWS = [
    { title: "Trending Today", endpoint: "/trending/all/day", params: "", type: "movie", seeAllEndpoint: "/trending/movie/week" },
    { title: "All Popular Movies", endpoint: "/discover/movie", params: "sort_by=popularity.desc", type: "movie", seeAllEndpoint: "/discover/movie" },
    { title: "Upcoming Movies", endpoint: "/movie/upcoming", params: "", type: "movie", seeAllEndpoint: "/movie/upcoming" },
    { title: "Now Playing in Theaters", endpoint: "/movie/now_playing", params: "", type: "movie", seeAllEndpoint: "/movie/now_playing" },
    { title: "Top Rated Movies", endpoint: "/movie/top_rated", params: "", type: "movie", seeAllEndpoint: "/movie/top_rated" },
    { title: "Hindi / Bollywood Movies", endpoint: "/discover/movie", params: "with_original_language=hi&sort_by=popularity.desc", type: "movie", seeAllEndpoint: "/discover/movie" },
    { title: "South Indian Movies (Tamil, Telugu, Malayalam, Kannada)", endpoint: "/discover/movie", params: "with_original_language=ta|te|ml|kn&sort_by=popularity.desc", type: "movie", seeAllEndpoint: "/discover/movie" },
    { title: "Hollywood & English Movies", endpoint: "/discover/movie", params: "with_original_language=en&sort_by=popularity.desc", type: "movie", seeAllEndpoint: "/discover/movie" },
    { title: "Classic Cinema (Before 2000)", endpoint: "/discover/movie", params: "primary_release_date.lte=1999-12-31&sort_by=vote_count.desc", type: "movie", seeAllEndpoint: "/discover/movie" },
    { title: "Animated & Anime Movies", endpoint: "/discover/movie", params: "with_genres=16&sort_by=popularity.desc", type: "movie", seeAllEndpoint: "/discover/movie" },
    { title: "Trending TV Series", endpoint: "/trending/tv/week", params: "", type: "tv", seeAllEndpoint: "/trending/tv/week" },
    { title: "All Popular TV Series", endpoint: "/discover/tv", params: "sort_by=popularity.desc", type: "tv", seeAllEndpoint: "/discover/tv" },
    { title: "Hindi Web Series", endpoint: "/discover/tv", params: "with_original_language=hi&sort_by=popularity.desc", type: "tv", seeAllEndpoint: "/discover/tv" },
    { title: "Anime Series", endpoint: "/discover/tv", params: "with_genres=16&with_original_language=ja&sort_by=popularity.desc", type: "tv", seeAllEndpoint: "/discover/tv" }
  ];

  // =====================================================
  // PWA REGISTRATION & INSTALL BUTTON
  // =====================================================
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    });
  }

  let deferredInstallPrompt = null;
  const installBtn = document.getElementById("install-btn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn) installBtn.style.display = "inline-flex";
  });

  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installBtn.style.display = "none";
    });
  }

  // =====================================================
  // DOM REFERENCES
  // =====================================================
  const tgLinkEl = document.getElementById("telegram-link");
  if (tgLinkEl) tgLinkEl.href = TELEGRAM_URL;

  const heroSection = document.getElementById("hero-section");
  const heroBg = document.getElementById("hero-bg");
  const heroBadge = document.getElementById("hero-badge");
  const heroTitle = document.getElementById("hero-title");
  const heroMeta = document.getElementById("hero-meta");
  const heroOverview = document.getElementById("hero-overview");
  const heroPlay = document.getElementById("hero-play");
  const heroTrailer = document.getElementById("hero-trailer");
  const heroWatchlist = document.getElementById("hero-watchlist");
  const heroDots = document.getElementById("hero-dots");

  const searchForm = document.getElementById("search-form");
  const searchInput = document.getElementById("search-input");
  const searchClear = document.getElementById("search-clear");
  const searchDropdown = document.getElementById("search-dropdown");

  const cinemaBackdrop = document.getElementById("cinema-backdrop");
  const playerSection = document.getElementById("player-section");
  const nowPlayingTitle = document.getElementById("now-playing-title");
  const lightsBtn = document.getElementById("lights-btn");
  const trailerBtn = document.getElementById("trailer-btn");
  const watchlistBtn = document.getElementById("watchlist-btn");
  const shareBtn = document.getElementById("share-btn");
  const closePlayerBtn = document.getElementById("close-player");
  const reportBtn = document.getElementById("report-btn");

  const tvControls = document.getElementById("tv-controls");
  const seasonSelect = document.getElementById("season-select");
  const episodeGrid = document.getElementById("episode-grid");
  const prevEpBtn = document.getElementById("prev-ep-btn");
  const nextEpBtn = document.getElementById("next-ep-btn");

  const movieMeta = document.getElementById("movie-meta");
  const movieGenres = document.getElementById("movie-genres");
  const movieTagline = document.getElementById("movie-tagline");
  const movieOverview = document.getElementById("movie-overview");
  const castWrap = document.getElementById("cast-wrap");
  const castStrip = document.getElementById("cast-strip");
  const similarWrap = document.getElementById("similar-wrap");
  const similarStrip = document.getElementById("similar-strip");

  const continueSection = document.getElementById("continue-section");
  const continueStrip = document.getElementById("continue-strip");
  const clearHistoryBtn = document.getElementById("clear-history-btn");

  const homeRowsEl = document.getElementById("home-rows");
  const catalogSection = document.getElementById("catalog-section");
  const grid = document.getElementById("movie-grid");
  const gridHeading = document.getElementById("grid-heading");
  const filtersWrap = document.getElementById("filters-wrap");
  const sortSelect = document.getElementById("sort-select");
  const yearSelect = document.getElementById("year-select");
  const genreSelect = document.getElementById("genre-select");
  const langSelect = document.getElementById("lang-select");
  const countrySelect = document.getElementById("country-select");
  const loadMoreBtn = document.getElementById("load-more");
  const infiniteSentinel = document.getElementById("infinite-scroll-sentinel");
  const catalogErrorWrap = document.getElementById("catalog-error-wrap");

  const trailerModal = document.getElementById("trailer-modal");
  const trailerFrame = document.getElementById("trailer-frame");
  const trailerClose = document.getElementById("trailer-close");
  const toastEl = document.getElementById("toast");
  const backToTop = document.getElementById("back-to-top");

  let heroItems = [];
  let heroIndex = 0;
  let heroTimer = null;
  let homeRowsLoaded = false;

  // Catalog pagination & caching state
  const apiCache = new Map();
  const API_CACHE_TTL_MS = 5 * 60 * 1000;
  let catalogAbortCtrl = null;
  let isLoadingCatalog = false;
  let renderedGridKeys = new Set();
  let lastBrowseScrollY = 0;

  let currentEndpoint = "/discover/movie";
  let currentBaseParams = "";
  let currentCatalogType = "movie";
  let currentPage = 1;
  let totalPages = 1;

  let currentItem = null;
  let currentMediaType = "movie";
  let currentSeason = 1;
  let currentEpisode = 1;
  let currentSeasons = [];
  let currentSeasonEpisodes = [];
  let currentTrailerKey = null;

  let searchDebounce = null;
  let toastTimer = null;

  // =====================================================
  // HELPERS
  // =====================================================
  const getMediaType = (item, fallback = "movie") => {
    if (!item) return fallback;
    if (item.media_type === "tv" || item.media_type === "movie") return item.media_type;
    if (!item.title && item.name) return "tv";
    return fallback;
  };

  const getTitle = (item) => (item && (item.title || item.name)) || `Title #${item ? item.id : ""}`;
  const getDate = (item) => (item && (item.release_date || item.first_air_date)) || "";

  const getStored = (key) => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  };

  const setStored = (key, val) => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
    if (window.FlixivoCommunity) window.FlixivoCommunity.pushSync();
  };

  const isInWatchlist = (id, mediaType = "movie") =>
    getStored("fx_watchlist").some(
      (m) => String(m.id) === String(id) && (m.media_type || "movie") === mediaType
    );

  function showToast(msg) {
    if (!toastEl) return;
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600);
  }

  async function apiFetch(endpoint, extraParams = "", options = {}) {
    const qs = extraParams ? `&${extraParams}` : "";
    const url = `/api/tmdb?endpoint=${encodeURIComponent(endpoint)}${qs}`;
    const now = Date.now();
    const cached = apiCache.get(url);
    if (!options.bypassCache && cached && now - cached.ts < API_CACHE_TTL_MS) {
      return cached.data;
    }

    const res = await fetch(url, { signal: options.signal });
    if (!res.ok) {
      let msg = `API Error (${res.status})`;
      try {
        const errJson = await res.json();
        if (errJson && errJson.error) msg = errJson.error;
      } catch (_) {}
      throw new Error(msg);
    }
    const data = await res.json();
    apiCache.set(url, { ts: now, data });
    if (apiCache.size > 160) {
      const firstKey = apiCache.keys().next().value;
      apiCache.delete(firstKey);
    }
    return data;
  }

  function populateYears() {
    if (!yearSelect) return;
    const maxYear = new Date().getFullYear() + 2; // Includes upcoming future releases
    for (let y = maxYear; y >= 1920; y--) {
      const opt = document.createElement("option");
      opt.value = String(y);
      opt.textContent = String(y);
      yearSelect.appendChild(opt);
    }
  }

  function renderSkeletons(count = 12) {
    grid.innerHTML = "";
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const sk = document.createElement("div");
      sk.className = "skeleton";
      frag.appendChild(sk);
    }
    grid.appendChild(frag);
  }

  function toggleWatchlistItem(item) {
    const mediaType = getMediaType(item);
    let list = getStored("fx_watchlist");
    const exists = list.some(
      (m) => String(m.id) === String(item.id) && (m.media_type || "movie") === mediaType
    );

    if (exists) {
      list = list.filter(
        (m) => !(String(m.id) === String(item.id) && (m.media_type || "movie") === mediaType)
      );
      showToast("Removed from My List");
    } else {
      list.unshift({
        id: item.id,
        media_type: mediaType,
        title: getTitle(item),
        poster_path: item.poster_path || null,
        backdrop_path: item.backdrop_path || null,
        release_date: getDate(item),
        original_language: item.original_language || "",
        genre_ids: item.genre_ids || (item.genres ? item.genres.map((g) => g.id) : []),
        vote_average: item.vote_average || 0
      });
      showToast("Added to My List");
    }

    setStored("fx_watchlist", list);
    if (currentItem && String(currentItem.id) === String(item.id) && currentMediaType === mediaType) {
      updateWatchlistButton();
    }
    const heroActive = heroItems[heroIndex];
    if (heroActive && String(heroActive.id) === String(item.id) && getMediaType(heroActive) === mediaType) {
      updateHeroWatchlistBtn();
    }
    return !exists;
  }

  // =====================================================
  // HERO CAROUSEL (Includes All Trending Titles)
  // =====================================================
  async function loadHero() {
    if (!heroSection) return;
    try {
      const data = await apiFetch("/trending/all/day");
      heroItems = (data.results || [])
        .filter((m) => (m.media_type === "movie" || m.media_type === "tv") && m.backdrop_path)
        .slice(0, 8);
      if (!heroItems.length) {
        heroSection.style.display = "none";
        return;
      }
      renderHeroDots();
      showHeroSlide(0);
      startHeroAuto();
    } catch (_) {
      heroSection.style.display = "none";
    }
  }

  function renderHeroDots() {
    if (!heroDots) return;
    heroDots.innerHTML = "";
    heroItems.forEach((_, idx) => {
      const dot = document.createElement("span");
      dot.className = "hero-dot";
      dot.addEventListener("click", () => {
        showHeroSlide(idx);
        startHeroAuto();
      });
      heroDots.appendChild(dot);
    });
  }

  function showHeroSlide(idx) {
    if (!heroItems.length) return;
    heroIndex = (idx + heroItems.length) % heroItems.length;
    const item = heroItems[heroIndex];
    const type = getMediaType(item);
    const rawDate = getDate(item);
    const upcoming = isUpcomingDate(rawDate);

    heroBg.style.backgroundImage = `url(${BACKDROP_BASE}${item.backdrop_path})`;
    if (heroBadge) {
      heroBadge.textContent = upcoming
        ? "Upcoming Release"
        : type === "tv"
          ? "Trending Series"
          : "Featured Trending";
    }
    heroTitle.textContent = getTitle(item);
    const year = rawDate ? rawDate.slice(0, 4) : "TBA";
    const rating = item.vote_average ? `★ ${item.vote_average.toFixed(1)}` : "";
    const lang = item.original_language ? (LANG_MAP[item.original_language] || item.original_language.toUpperCase()) : "";
    const label = type === "tv" ? "TV Series" : "Movie";
    heroMeta.textContent = [year, rating, lang, label].filter(Boolean).join("  •  ");
    heroOverview.textContent = item.overview || "Explore details, trailers, and cast on Flixivo.";

    Array.from(heroDots.children).forEach((d, i) => d.classList.toggle("active", i === heroIndex));
    updateHeroWatchlistBtn();
  }

  function updateHeroWatchlistBtn() {
    const item = heroItems[heroIndex];
    if (!item || !heroWatchlist) return;
    const saved = isInWatchlist(item.id, getMediaType(item));
    heroWatchlist.textContent = saved ? "✓ In My List" : "+ My List";
    heroWatchlist.classList.toggle("active", saved);
  }

  function startHeroAuto() {
    clearInterval(heroTimer);
    heroTimer = setInterval(() => showHeroSlide(heroIndex + 1), 7000);
  }

  if (heroPlay) heroPlay.addEventListener("click", () => { if (heroItems[heroIndex]) openPlayer(heroItems[heroIndex]); });
  if (heroWatchlist) heroWatchlist.addEventListener("click", () => { if (heroItems[heroIndex]) toggleWatchlistItem(heroItems[heroIndex]); });

  if (heroTrailer) {
    heroTrailer.addEventListener("click", async () => {
      const item = heroItems[heroIndex];
      if (!item) return;
      const type = getMediaType(item);
      try {
        const data = await apiFetch(`/${type}/${item.id}/videos`);
        const key = pickTrailerKey(data.results || []);
        if (key) openTrailerModal(key);
        else showToast("No official trailer available");
      } catch (_) {
        showToast("Could not load trailer");
      }
    });
  }

  const heroPrevBtn = document.getElementById("hero-prev");
  const heroNextBtn = document.getElementById("hero-next");
  if (heroPrevBtn) heroPrevBtn.addEventListener("click", () => { showHeroSlide(heroIndex - 1); startHeroAuto(); });
  if (heroNextBtn) heroNextBtn.addEventListener("click", () => { showHeroSlide(heroIndex + 1); startHeroAuto(); });

  // =====================================================
  // CARDS, HOME ROWS & COMPLETE CATALOG PAGINATION
  // =====================================================
  function createCard(item, fallbackType = "movie") {
    const mediaType = getMediaType(item, fallbackType);
    const normalized = { ...item, media_type: mediaType };

    const card = document.createElement("div");
    card.className = "card";
    if (normalized.overview) card.title = normalized.overview.slice(0, 220);

    const posterWrap = document.createElement("div");
    posterWrap.className = "poster-wrap";

    const img = document.createElement("img");
    img.className = "poster";
    img.loading = "lazy";
    img.decoding = "async";
    img.alt = getTitle(normalized);
    img.src = normalized.poster_path
      ? `${IMG_BASE}${normalized.poster_path}`
      : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%231b1e2e'/%3E%3Ctext x='50%25' y='50%25' fill='%2398a0b8' font-family='sans-serif' font-size='20' text-anchor='middle' dy='.35em'%3ENo Poster%3C/text%3E%3C/svg%3E";

    const rawDate = getDate(normalized);
    const upcoming = isUpcomingDate(rawDate);

    const ratingBadge = document.createElement("span");
    ratingBadge.className = upcoming ? "rating-badge is-upcoming" : "rating-badge";
    ratingBadge.textContent = upcoming
      ? "UPCOMING"
      : normalized.vote_average
        ? `★ ${Number(normalized.vote_average).toFixed(1)}`
        : "NR";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "card-save-btn";
    const saved = isInWatchlist(normalized.id, mediaType);
    if (saved) saveBtn.classList.add("saved");
    saveBtn.textContent = saved ? "✓" : "+";
    saveBtn.title = "Save to My List";
    saveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nowSaved = toggleWatchlistItem(normalized);
      saveBtn.classList.toggle("saved", nowSaved);
      saveBtn.textContent = nowSaved ? "✓" : "+";
    });

    const playOverlay = document.createElement("div");
    playOverlay.className = "card-play-overlay";
    playOverlay.innerHTML = '<div class="play-circle">▶</div>';

    posterWrap.append(img, ratingBadge, saveBtn, playOverlay);

    // Language badge on bottom-left of poster
    if (normalized.original_language) {
      const langBadge = document.createElement("span");
      langBadge.className = "card-lang-badge";
      langBadge.textContent = LANG_MAP[normalized.original_language] || normalized.original_language.toUpperCase();
      posterWrap.appendChild(langBadge);
    }

    // Continue Watching progress bar if saved progress exists
    if (normalized.progressPct > 0) {
      const track = document.createElement("div");
      track.className = "card-progress-track";
      const fill = document.createElement("div");
      fill.className = "card-progress-fill";
      fill.style.width = `${Math.min(100, Math.max(4, Math.round(normalized.progressPct)))}%`;
      track.appendChild(fill);
      posterWrap.appendChild(track);
    }

    const info = document.createElement("div");
    info.className = "card-info";

    const title = document.createElement("div");
    title.className = "card-title";
    title.textContent = getTitle(normalized);

    const meta = document.createElement("div");
    meta.className = "card-meta";
    const year = rawDate ? rawDate.slice(0, 4) : "TBA";
    const firstGenreId = Array.isArray(normalized.genre_ids) && normalized.genre_ids.length
      ? normalized.genre_ids[0]
      : Array.isArray(normalized.genres) && normalized.genres.length
        ? normalized.genres[0].id
        : null;
    const genreName = firstGenreId && GENRE_MAP[firstGenreId] ? GENRE_MAP[firstGenreId] : "";

    if (mediaType === "tv" && normalized.season && normalized.episode) {
      meta.textContent = `S${normalized.season} E${normalized.episode} • ${normalized.completed ? "Watched" : "Series"}`;
    } else {
      meta.textContent = [year, genreName || (mediaType === "tv" ? "Series" : "Movie")].filter(Boolean).join(" • ");
    }

    info.append(title, meta);
    card.append(posterWrap, info);
    card.addEventListener("click", () => openPlayer(normalized));
    return card;
  }

  async function showHomeRows() {
    homeRowsEl.style.display = "flex";
    catalogSection.style.display = "none";

    if (homeRowsLoaded) return;
    homeRowsEl.innerHTML = "";

    const rowNodes = HOME_ROWS.map((row) => {
      const section = document.createElement("div");
      section.className = "home-row";

      const head = document.createElement("div");
      head.className = "home-row-head";

      const h2 = document.createElement("h2");
      h2.className = "section-title";
      h2.textContent = row.title;

      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "home-row-more";
      moreBtn.textContent = "See All →";
      moreBtn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
        resetFilterSelects();
        const cleanParams = row.params.replace(/&?sort_by=[^&]+/, "");
        loadCatalog(row.seeAllEndpoint, cleanParams, 1, false, row.title, row.type);
        window.scrollTo({ top: 380, behavior: "smooth" });
      });

      head.append(h2, moreBtn);

      const strip = document.createElement("div");
      strip.className = "strip";
      for (let i = 0; i < 6; i++) {
        const sk = document.createElement("div");
        sk.className = "skeleton";
        sk.style.minWidth = "150px";
        strip.appendChild(sk);
      }

      section.append(head, strip);
      homeRowsEl.appendChild(section);
      return { row, strip, section };
    });

    await Promise.allSettled(
      rowNodes.map(async ({ row, strip, section }) => {
        try {
          const data = await apiFetch(row.endpoint, row.params ? `${row.params}&page=1` : "page=1");
          const seen = new Set();
          const items = (data.results || []).filter((item) => {
            if (!item || item.media_type === "person") return false;
            const k = `${getMediaType(item, row.type)}:${item.id}`;
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          });
          strip.innerHTML = "";
          if (!items.length) {
            section.style.display = "none";
            return;
          }
          const frag = document.createDocumentFragment();
          items.forEach((item) => frag.appendChild(createCard(item, row.type)));
          strip.appendChild(frag);
        } catch (_) {
          section.style.display = "none";
        }
      })
    );

    homeRowsLoaded = true;
  }

  function resetFilterSelects() {
    if (sortSelect) sortSelect.value = "popularity.desc";
    if (yearSelect) yearSelect.value = "";
    if (genreSelect) genreSelect.value = "";
    if (langSelect) langSelect.value = "";
    if (countrySelect) countrySelect.value = "";
  }

  function buildActiveParams(page) {
    const params = new URLSearchParams(currentBaseParams || "");

    const sortVal = sortSelect ? sortSelect.value : "";
    const yearVal = yearSelect ? yearSelect.value : "";
    const genreVal = genreSelect ? genreSelect.value : "";
    const langVal = langSelect ? langSelect.value : "";
    const countryVal = countrySelect ? countrySelect.value : "";

    if (currentEndpoint === "/discover/movie") {
      if (sortVal) params.set("sort_by", sortVal);
      if (sortVal === "vote_average.desc" && !params.has("vote_count.gte")) {
        params.set("vote_count.gte", "50");
      }
      if (yearVal) params.set("primary_release_year", yearVal);
      if (genreVal) {
        const prev = params.get("with_genres");
        params.set("with_genres", prev && !prev.split(",").includes(genreVal) ? `${prev},${genreVal}` : genreVal);
      }
      if (langVal) params.set("with_original_language", langVal);
      if (countryVal) params.set("with_origin_country", countryVal);
    } else if (currentEndpoint === "/discover/tv") {
      if (sortVal) {
        const tvSort =
          sortVal === "primary_release_date.desc"
            ? "first_air_date.desc"
            : sortVal === "primary_release_date.asc"
              ? "first_air_date.asc"
              : sortVal;
        params.set("sort_by", tvSort);
      }
      if (sortVal === "vote_average.desc" && !params.has("vote_count.gte")) {
        params.set("vote_count.gte", "30");
      }
      if (yearVal) params.set("first_air_date_year", yearVal);
      if (genreVal) {
        const prev = params.get("with_genres");
        params.set("with_genres", prev && !prev.split(",").includes(genreVal) ? `${prev},${genreVal}` : genreVal);
      }
      if (langVal) params.set("with_original_language", langVal);
      if (countryVal) params.set("with_origin_country", countryVal);
    }

    params.set("page", String(page));
    return params.toString();
  }

  function showCatalogError(message, retryFn) {
    if (!catalogErrorWrap) return;
    catalogErrorWrap.innerHTML = "";
    catalogErrorWrap.style.display = "flex";
    const msg = document.createElement("span");
    msg.textContent = message;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-primary";
    btn.textContent = "↻ Retry";
    btn.addEventListener("click", () => {
      catalogErrorWrap.style.display = "none";
      retryFn();
    });
    catalogErrorWrap.append(msg, btn);
  }

  function clearCatalogError() {
    if (catalogErrorWrap) {
      catalogErrorWrap.style.display = "none";
      catalogErrorWrap.innerHTML = "";
    }
  }

  async function loadCatalog(endpoint, baseParams = "", page = 1, append = false, heading = "", mediaType = "movie") {
    if (append && isLoadingCatalog) return;

    homeRowsEl.style.display = "none";
    catalogSection.style.display = "block";
    clearCatalogError();

    if (!append) {
      if (catalogAbortCtrl) catalogAbortCtrl.abort();
      catalogAbortCtrl = new AbortController();
      renderedGridKeys = new Set();
    }

    currentEndpoint = endpoint;
    currentBaseParams = baseParams;
    currentCatalogType = mediaType;
    currentPage = page;
    if (heading) gridHeading.textContent = heading;

    const isSearchOrPerson = endpoint === "/search/multi" || endpoint.startsWith("/person/");
    if (filtersWrap) filtersWrap.style.display = isSearchOrPerson ? "none" : "flex";

    isLoadingCatalog = true;
    if (!append) {
      renderSkeletons(12);
      loadMoreBtn.style.display = "none";
    } else {
      loadMoreBtn.disabled = true;
      loadMoreBtn.textContent = "Loading more...";
    }

    try {
      const data = await apiFetch(endpoint, buildActiveParams(page), {
        signal: catalogAbortCtrl ? catalogAbortCtrl.signal : undefined
      });

      // TMDB /person/{id}/combined_credits returns .cast/.crew instead of .results
      let rawList = Array.isArray(data.results) ? data.results : [];
      if (!rawList.length && Array.isArray(data.cast)) {
        rawList = [...data.cast].sort((a, b) => Number(b.popularity || 0) - Number(a.popularity || 0));
      }

      totalPages = Math.min(Number(data.total_pages) || 1, 500);
      if (!append) grid.innerHTML = "";

      const frag = document.createDocumentFragment();
      let addedCount = 0;

      // In search mode, also surface matching actors at top of page 1
      if (endpoint === "/search/multi" && page === 1) {
        const people = rawList.filter((item) => item.media_type === "person").slice(0, 6);
        if (people.length) {
          const stripWrap = document.createElement("div");
          stripWrap.className = "search-actors-row";
          stripWrap.innerHTML = '<div class="search-actors-label">Actors &amp; People</div>';
          const actorsList = document.createElement("div");
          actorsList.className = "search-actors-chips";
          people.forEach((p) => {
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "actor-chip";
            const img = document.createElement("img");
            img.alt = p.name || "";
            img.src = p.profile_path
              ? `${PROFILE_BASE}${p.profile_path}`
              : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'%3E%3Crect width='80' height='80' fill='%231b1e2e'/%3E%3Ccircle cx='40' cy='30' r='14' fill='%23333b56'/%3E%3Cpath d='M16 74c4-16 14-24 24-24s20 8 24 24' fill='%23333b56'/%3E%3C/svg%3E";
            const span = document.createElement("span");
            span.textContent = p.name || "Actor";
            chip.append(img, span);
            chip.addEventListener("click", () => {
              loadCatalog(`/person/${p.id}/combined_credits`, "", 1, false, `Filmography: ${p.name}`, "movie");
            });
            actorsList.appendChild(chip);
          });
          stripWrap.appendChild(actorsList);
          grid.appendChild(stripWrap);
        }
      }

      rawList.forEach((item) => {
        if (!item || item.media_type === "person") return;
        const mType = getMediaType(item, mediaType);
        const dedupKey = `${mType}:${item.id}`;
        if (renderedGridKeys.has(dedupKey)) return;
        renderedGridKeys.add(dedupKey);
        frag.appendChild(createCard(item, mType));
        addedCount += 1;
      });

      if (addedCount === 0 && !append) {
        grid.innerHTML = '<p style="color:#98a0b8; grid-column:1/-1;">No titles matched your filter. Try clearing year, genre, or language.</p>';
        loadMoreBtn.style.display = "none";
        return;
      }

      grid.appendChild(frag);
      const hasMore = currentPage < totalPages && !endpoint.startsWith("/person/");
      loadMoreBtn.style.display = hasMore ? "inline-flex" : "none";
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = hasMore ? `Load More (Page ${currentPage} of ${totalPages})` : "All Loaded";
    } catch (err) {
      if (err && err.name === "AbortError") return;
      if (!append) grid.innerHTML = "";
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = "Load More";
      showCatalogError(
        `Failed to load page ${page}: ${err && err.message ? err.message : "Network error"}`,
        () => loadCatalog(endpoint, baseParams, page, append, heading, mediaType)
      );
    } finally {
      isLoadingCatalog = false;
    }
  }

  // Infinite scroll observer (progressive page loading respecting TMDB pagination)
  if ("IntersectionObserver" in window && infiniteSentinel) {
    const scrollObs = new IntersectionObserver(
      (entries) => {
        const hit = entries.some((e) => e.isIntersecting);
        if (
          hit &&
          !isLoadingCatalog &&
          catalogSection.style.display !== "none" &&
          playerSection.style.display !== "block" &&
          currentPage < totalPages &&
          loadMoreBtn.style.display !== "none"
        ) {
          loadCatalog(currentEndpoint, currentBaseParams, currentPage + 1, true, "", currentCatalogType);
        }
      },
      { rootMargin: "320px 0px" }
    );
    scrollObs.observe(infiniteSentinel);
  }

  function applyFilters() {
    syncBrowseUrl({
      sort: sortSelect && sortSelect.value !== "popularity.desc" ? sortSelect.value : null,
      year: yearSelect ? yearSelect.value || null : null,
      genre: genreSelect ? genreSelect.value || null : null,
      lang: langSelect ? langSelect.value || null : null,
      country: countrySelect ? countrySelect.value || null : null
    });
    const discoverEndpoint = currentCatalogType === "tv" ? "/discover/tv" : "/discover/movie";
    loadCatalog(discoverEndpoint, currentBaseParams, 1, false, "", currentCatalogType);
  }

  [sortSelect, yearSelect, genreSelect, langSelect, countrySelect].forEach((sel) => {
    if (sel) sel.addEventListener("change", applyFilters);
  });

  // =====================================================
  // UPGRADED LIVE SEARCH (Movies + TV + Actors, Upcoming Included)
  // =====================================================
  searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim();
    searchClear.classList.toggle("show", q.length > 0);
    clearTimeout(searchDebounce);

    if (q.length < 2 || /^(tv:)?\d+$/i.test(q)) {
      searchDropdown.classList.remove("open");
      return;
    }

    searchDebounce = setTimeout(async () => {
      searchDropdown.innerHTML = '<div class="search-state">Searching catalog...</div>';
      searchDropdown.classList.add("open");

      try {
        const data = await apiFetch("/search/multi", `query=${encodeURIComponent(q)}&page=1`);
        const raw = data.results || [];
        const seen = new Set();
        const movies = [];
        const shows = [];
        const actors = [];

        raw.forEach((item) => {
          if (!item || !item.id) return;
          const k = `${item.media_type}:${item.id}`;
          if (seen.has(k)) return;
          seen.add(k);
          if (item.media_type === "movie" && movies.length < 4) movies.push(item);
          else if (item.media_type === "tv" && shows.length < 4) shows.push(item);
          else if (item.media_type === "person" && actors.length < 3) actors.push(item);
        });

        if (!movies.length && !shows.length && !actors.length) {
          searchDropdown.innerHTML = `<div class="search-state">No matches for "${q}". Press Enter to run full search.</div>`;
          return;
        }

        searchDropdown.innerHTML = "";
        const appendGroup = (label, list, kind) => {
          if (!list.length) return;
          const gHead = document.createElement("div");
          gHead.className = "search-group-head";
          gHead.textContent = label;
          searchDropdown.appendChild(gHead);

          list.forEach((m) => {
            const row = document.createElement("div");
            row.className = "search-item";

            const img = document.createElement("img");
            img.alt = "";
            const path = kind === "person" ? m.profile_path : m.poster_path;
            img.src = path
              ? `${kind === "person" ? PROFILE_BASE : IMG_BASE}${path}`
              : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%231b1e2e'/%3E%3Ctext x='50%25' y='50%25' fill='%2398a0b8' font-family='sans-serif' font-size='20' text-anchor='middle' dy='.35em'%3ENo Image%3C/text%3E%3C/svg%3E";

            const textWrap = document.createElement("div");
            const titleEl = document.createElement("div");
            titleEl.className = "search-item-title";
            titleEl.textContent = kind === "person" ? m.name : getTitle(m);

            const metaEl = document.createElement("div");
            metaEl.className = "search-item-meta";
            if (kind === "person") {
              metaEl.textContent = m.known_for_department || "Actor / Crew";
            } else {
              const rawDate = getDate(m);
              const yr = rawDate ? rawDate.slice(0, 4) : "TBA";
              const up = isUpcomingDate(rawDate) ? "UPCOMING" : "";
              const rt = m.vote_average ? `★ ${Number(m.vote_average).toFixed(1)}` : "";
              const lang = m.original_language ? (LANG_MAP[m.original_language] || m.original_language.toUpperCase()) : "";
              metaEl.textContent = [up || (kind === "tv" ? "Series" : "Movie"), yr, lang, rt].filter(Boolean).join(" • ");
            }

            textWrap.append(titleEl, metaEl);
            row.append(img, textWrap);

            row.addEventListener("click", () => {
              searchDropdown.classList.remove("open");
              if (kind === "person") {
                heroSection.style.display = "none";
                document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
                loadCatalog(`/person/${m.id}/combined_credits`, "", 1, false, `Filmography: ${m.name}`, "movie");
              } else {
                openPlayer(m);
              }
            });
            searchDropdown.appendChild(row);
          });
        };

        appendGroup("Movies", movies, "movie");
        appendGroup("TV & Anime Series", shows, "tv");
        appendGroup("Actors & People", actors, "person");
      } catch (_) {
        searchDropdown.innerHTML = '<div class="search-state">Search failed. Press Enter to retry.</div>';
      }
    }, 300);
  });

  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    searchClear.classList.remove("show");
    searchDropdown.classList.remove("open");
    searchInput.focus();
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) searchDropdown.classList.remove("open");
  });

  searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    searchDropdown.classList.remove("open");
    if (!q) return;

    if (/^tv:\d+$/i.test(q)) {
      const id = Number(q.slice(3));
      openPlayer({ id, media_type: "tv", name: `Series #${id}` });
      return;
    }
    if (/^\d+$/.test(q)) {
      openPlayer({ id: Number(q), media_type: "movie", title: `Movie #${q}` });
      return;
    }

    heroSection.style.display = "none";
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    syncBrowseUrl({ q, cat: null, sort: null, year: null, genre: null, lang: null, country: null });
    loadCatalog("/search/multi", `query=${encodeURIComponent(q)}`, 1, false, `Search: "${q}"`, "movie");
  });

  // =====================================================
  // CLEAN URLS & VISUAL EPISODE CARDS
  // =====================================================
  const PAGE_ID = (document.body && document.body.dataset && document.body.dataset.page) || "home";
  const ORIGIN_KEY = "fx_player_origin_v1";

  function getDefaultPagePath() {
    if (PAGE_ID === "movies") return "/movies";
    if (PAGE_ID === "tv") return "/tv";
    if (PAGE_ID === "anime") return "/anime";
    if (PAGE_ID === "my-list") return "/my-list";
    return "/";
  }

  function rememberOriginPath() {
    const curPath = window.location.pathname;
    if (!/^\/(movie|tv)\//.test(curPath)) {
      try {
        sessionStorage.setItem(ORIGIN_KEY, curPath + window.location.search);
      } catch (_) {}
    }
  }

  function syncBrowseUrl(patch = {}) {
    if (playerSection && playerSection.style.display === "block") return;
    if (/^\/(movie|tv)\//.test(window.location.pathname)) return;
    try {
      const url = new URL(window.location.href);
      Object.keys(patch).forEach((k) => {
        const v = patch[k];
        if (v === null || v === undefined || v === "") url.searchParams.delete(k);
        else url.searchParams.set(k, String(v));
      });
      history.replaceState(null, "", url.pathname + (url.search || "") + (url.hash || ""));
    } catch (_) {}
  }

  function syncUrlState() {
    rememberOriginPath();
    const newPath =
      currentMediaType === "tv"
        ? `/tv/${currentItem.id}/${currentSeason}/${currentEpisode}`
        : `/movie/${currentItem.id}`;
    history.replaceState(null, "", newPath);
  }

  function updateEpisodeNavButtons() {
    if (!prevEpBtn || !nextEpBtn || !currentSeasons.length) return;
    const sIdx = currentSeasons.findIndex((s) => s.season_number === currentSeason);
    const seasonObj = currentSeasons[sIdx] || currentSeasons[0];
    const maxEp = (seasonObj && seasonObj.episode_count) || 1;

    prevEpBtn.disabled = sIdx <= 0 && currentEpisode <= 1;
    nextEpBtn.disabled = sIdx >= currentSeasons.length - 1 && currentEpisode >= maxEp;
  }

  function highlightActiveEpisodeCard() {
    if (!episodeGrid) return;
    episodeGrid.querySelectorAll(".ep-card").forEach((card) => {
      const active = Number(card.dataset.ep) === currentEpisode;
      card.classList.toggle("active", active);
      if (active) card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }

  function renderSeasonDropdown() {
    if (!seasonSelect) return;
    seasonSelect.innerHTML = "";
    currentSeasons.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.season_number;
      opt.textContent = s.name || `Season ${s.season_number}`;
      if (s.season_number === currentSeason) opt.selected = true;
      seasonSelect.appendChild(opt);
    });
  }

  async function renderEpisodeCards(tvId, seasonNum, fallbackCount = 1) {
    if (!episodeGrid) return;

    const fallbackBackdrop = currentItem && currentItem.backdrop_path
      ? `${STILL_BASE}${currentItem.backdrop_path}`
      : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 169'%3E%3Crect width='300' height='169' fill='%23141724'/%3E%3Ctext x='50%25' y='50%25' fill='%2398a0b8' font-family='sans-serif' font-size='16' text-anchor='middle' dy='.35em'%3EEpisode%3C/text%3E%3C/svg%3E";

    const drawCards = (episodes) => {
      currentSeasonEpisodes = episodes;
      episodeGrid.innerHTML = "";
      const frag = document.createDocumentFragment();
      episodes.forEach((ep) => {
        const epNum = ep.episode_number;
        const card = document.createElement("div");
        card.className = "ep-card";
        card.dataset.ep = epNum;
        if (epNum === currentEpisode) card.classList.add("active");

        const thumbWrap = document.createElement("div");
        thumbWrap.className = "ep-thumb-wrap";

        const img = document.createElement("img");
        img.className = "ep-thumb";
        img.loading = "lazy";
        img.decoding = "async";
        img.alt = ep.name || `Episode ${epNum}`;
        img.src = ep.still_path ? `${STILL_BASE}${ep.still_path}` : fallbackBackdrop;

        const badge = document.createElement("span");
        badge.className = "ep-badge";
        badge.textContent = `E${epNum}`;
        thumbWrap.append(img, badge);

        if (window.FlixivoCommunity && window.FlixivoCommunity.isWatched(tvId, seasonNum, epNum)) {
          const w = document.createElement("span");
          w.className = "ep-watched";
          w.textContent = "✓ Watched";
          thumbWrap.appendChild(w);
        }

        if (ep.runtime) {
          const rt = document.createElement("span");
          rt.className = "ep-runtime";
          rt.textContent = `${ep.runtime}m`;
          thumbWrap.appendChild(rt);
        }

        const body = document.createElement("div");
        body.className = "ep-body";

        const title = document.createElement("div");
        title.className = "ep-title";
        title.textContent = ep.name || `Episode ${epNum}`;

        const desc = document.createElement("div");
        desc.className = "ep-overview";
        desc.textContent = ep.overview || "Tap to play this episode.";

        body.append(title, desc);
        card.append(thumbWrap, body);

        card.addEventListener("click", () => {
          if (currentEpisode === epNum) return;
          currentEpisode = epNum;
          playSelectedEpisode();
        });

        frag.appendChild(card);
      });
      episodeGrid.appendChild(frag);
      updateEpisodeNavButtons();
    };

    const placeholderEps = Array.from({ length: Math.max(1, fallbackCount) }, (_, i) => ({
      episode_number: i + 1,
      name: `Episode ${i + 1}`,
      overview: ""
    }));
    drawCards(placeholderEps);

    try {
      const seasonData = await apiFetch(`/tv/${tvId}/season/${seasonNum}`);
      if (currentItem && String(currentItem.id) === String(tvId) && currentSeason === seasonNum) {
        const eps = seasonData.episodes || [];
        if (eps.length) drawCards(eps);
      }
    } catch (_) {
      // Placeholder cards already shown
    }
  }

  function playSelectedEpisode() {
    nowPlayingTitle.textContent = `${getTitle(currentItem)} — S${currentSeason} E${currentEpisode}`;
    syncUrlState();
    saveContinueWatching(currentItem);
    if (window.FlixivoCommunity) {
      window.FlixivoCommunity.markWatched(currentItem.id, currentSeason, currentEpisode);
    }
    highlightActiveEpisodeCard();
    updateEpisodeNavButtons();
    launchAdFreePlayer();
  }

  if (seasonSelect) {
    seasonSelect.addEventListener("change", () => {
      currentSeason = Number(seasonSelect.value) || 1;
      currentEpisode = 1;
      const seasonObj = currentSeasons.find((s) => s.season_number === currentSeason);
      renderEpisodeCards(currentItem.id, currentSeason, seasonObj ? seasonObj.episode_count : 1);
      playSelectedEpisode();
    });
  }

  if (prevEpBtn) {
    prevEpBtn.addEventListener("click", () => {
      if (currentEpisode > 1) {
        currentEpisode--;
        playSelectedEpisode();
      } else {
        const sIdx = currentSeasons.findIndex((s) => s.season_number === currentSeason);
        if (sIdx > 0) {
          const prevSeason = currentSeasons[sIdx - 1];
          currentSeason = prevSeason.season_number;
          currentEpisode = prevSeason.episode_count || 1;
          if (seasonSelect) seasonSelect.value = currentSeason;
          renderEpisodeCards(currentItem.id, currentSeason, currentEpisode);
          playSelectedEpisode();
        }
      }
    });
  }

  if (nextEpBtn) {
    nextEpBtn.addEventListener("click", () => {
      const sIdx = currentSeasons.findIndex((s) => s.season_number === currentSeason);
      const seasonObj = currentSeasons[sIdx];
      const maxEp = (seasonObj && seasonObj.episode_count) || 1;

      if (currentEpisode < maxEp) {
        currentEpisode++;
        playSelectedEpisode();
      } else if (sIdx < currentSeasons.length - 1) {
        const nextSeason = currentSeasons[sIdx + 1];
        currentSeason = nextSeason.season_number;
        currentEpisode = 1;
        if (seasonSelect) seasonSelect.value = currentSeason;
        renderEpisodeCards(currentItem.id, currentSeason, nextSeason.episode_count || 1);
        playSelectedEpisode();
      }
    });
  }

  // =====================================================
  // THEATER PLAYER, REPORT BUTTON, CAST & TRAILERS
  // =====================================================
  function pickTrailerKey(videos) {
    const yt = videos.filter((v) => v.site === "YouTube");
    const trailer =
      yt.find((v) => v.type === "Trailer" && v.official) ||
      yt.find((v) => v.type === "Trailer") ||
      yt[0];
    return trailer ? trailer.key : null;
  }

  function openTrailerModal(youtubeKey) {
    trailerFrame.src = `https://www.youtube.com/embed/${youtubeKey}?autoplay=1&rel=0`;
    trailerModal.classList.add("open");
  }

  function closeTrailerModal() {
    trailerFrame.src = "";
    trailerModal.classList.remove("open");
  }

  if (trailerClose) trailerClose.addEventListener("click", closeTrailerModal);
  if (trailerModal) {
    trailerModal.addEventListener("click", (e) => {
      if (e.target === trailerModal) closeTrailerModal();
    });
  }

  function getSavedResumeEntry(id, mediaType) {
    return getStored("fx_continue").find(
      (m) => String(m.id) === String(id) && (m.media_type || "movie") === mediaType
    );
  }

  async function openPlayer(item) {
    if (playerSection.style.display !== "block") {
      lastBrowseScrollY = window.scrollY;
    }

    currentMediaType = getMediaType(item);
    currentItem = { ...item, media_type: currentMediaType };
    const savedResume = getSavedResumeEntry(item.id, currentMediaType);
    currentSeason = Number(item.season) || (savedResume && savedResume.season) || 1;
    currentEpisode = Number(item.episode) || (savedResume && savedResume.episode) || 1;
    currentSeasons = [];
    currentSeasonEpisodes = [];
    currentTrailerKey = null;

    heroSection.style.display = "none";
    playerSection.style.display = "block";
    if (tvControls) tvControls.style.display = currentMediaType === "tv" ? "flex" : "none";

    const displayTitle = getTitle(currentItem);
    nowPlayingTitle.textContent =
      currentMediaType === "tv"
        ? `${displayTitle} — S${currentSeason} E${currentEpisode}`
        : displayTitle;
    document.title = `${displayTitle} — ${SITE_NAME}`;

    syncUrlState();
    saveContinueWatching(currentItem);
    updateWatchlistButton();

    if (window.FlixivoCommunity) {
      window.FlixivoCommunity.onMediaOpen(currentItem, currentMediaType);
      if (currentMediaType === "tv") {
        window.FlixivoCommunity.markWatched(currentItem.id, currentSeason, currentEpisode);
      }
    }

    launchAdFreePlayer();
    window.scrollTo({ top: 0, behavior: "smooth" });

    movieMeta.textContent = "Loading details...";
    movieGenres.innerHTML = "";
    movieTagline.textContent = "";
    movieOverview.textContent = "";
    trailerBtn.style.display = "none";
    castWrap.style.display = "none";
    similarWrap.style.display = "none";

    try {
      const full = await apiFetch(
        `/${currentMediaType}/${item.id}`,
        "append_to_response=videos,credits,similar"
      );
      currentItem = { ...full, media_type: currentMediaType };
      const fullTitle = getTitle(currentItem);
      nowPlayingTitle.textContent =
        currentMediaType === "tv"
          ? `${fullTitle} — S${currentSeason} E${currentEpisode}`
          : fullTitle;
      document.title = `${fullTitle} — ${SITE_NAME}`;
      saveContinueWatching(currentItem);

      const rawDate = getDate(full);
      const year = rawDate ? rawDate.slice(0, 4) : "TBA";
      const upcomingTag = isUpcomingDate(rawDate) ? `UPCOMING (${rawDate})` : "";
      const lang = full.original_language ? (LANG_MAP[full.original_language] || full.original_language.toUpperCase()) : "";
      const extraInfo =
        currentMediaType === "tv"
          ? `${full.number_of_seasons || 1} Season${(full.number_of_seasons || 1) > 1 ? "s" : ""}`
          : full.runtime
          ? `${Math.floor(full.runtime / 60)}h ${full.runtime % 60}m`
          : "";
      const rating = full.vote_average ? `★ ${Number(full.vote_average).toFixed(1)} (${full.vote_count || 0})` : "";
      movieMeta.textContent = [upcomingTag || year, lang, extraInfo, rating].filter(Boolean).join("  •  ");

      if (currentMediaType === "tv") {
        // Keep all valid seasons including specials if no regular seasons exist
        const validSeasons = (full.seasons || []).filter(
          (s) => s.season_number > 0 && s.episode_count > 0
        );
        currentSeasons = validSeasons.length
          ? validSeasons
          : (full.seasons || []).filter((s) => s.episode_count > 0);
        if (!currentSeasons.length) {
          currentSeasons = [{ season_number: 1, name: "Season 1", episode_count: 1 }];
        }

        if (!currentSeasons.some((s) => s.season_number === currentSeason)) {
          currentSeason = currentSeasons[0].season_number;
        }
        const activeSeasonObj = currentSeasons.find((s) => s.season_number === currentSeason);
        renderSeasonDropdown();
        renderEpisodeCards(
          full.id,
          currentSeason,
          activeSeasonObj ? activeSeasonObj.episode_count : 1
        );
      }

      (full.genres || []).forEach((g) => {
        const chip = document.createElement("span");
        chip.className = "genre-chip";
        chip.textContent = g.name;
        movieGenres.appendChild(chip);
      });

      movieTagline.textContent = full.tagline || "";
      movieOverview.textContent = full.overview || "No description available.";

      currentTrailerKey = pickTrailerKey((full.videos && full.videos.results) || []);
      trailerBtn.style.display = currentTrailerKey ? "inline-flex" : "none";

      const cast = (full.credits && full.credits.cast) || [];
      if (cast.length) {
        castStrip.innerHTML = "";
        cast.slice(0, 14).forEach((person) => {
          const card = document.createElement("div");
          card.className = "cast-card";
          card.style.cursor = "pointer";
          card.title = `View movies & shows with ${person.name}`;

          const avatar = document.createElement("img");
          avatar.className = "cast-avatar";
          avatar.loading = "lazy";
          avatar.alt = person.name || "";
          avatar.src = person.profile_path
            ? `${PROFILE_BASE}${person.profile_path}`
            : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 144 144'%3E%3Crect width='144' height='144' fill='%231b1e2e'/%3E%3Ccircle cx='72' cy='54' r='22' fill='%23333b56'/%3E%3Cpath d='M32 126c6-24 22-36 40-36s34 12 40 36' fill='%23333b56'/%3E%3C/svg%3E";

          const nameEl = document.createElement("div");
          nameEl.className = "cast-name";
          nameEl.textContent = person.name || "";

          const roleEl = document.createElement("div");
          roleEl.className = "cast-role";
          roleEl.textContent = person.character || "";

          card.append(avatar, nameEl, roleEl);
          card.addEventListener("click", () => {
            closePlayerBtn.click();
            loadCatalog(`/person/${person.id}/combined_credits`, "", 1, false, `Filmography: ${person.name}`, "movie");
          });
          castStrip.appendChild(card);
        });
        castWrap.style.display = "block";
      }

      const similar = (full.similar && full.similar.results) || [];
      if (similar.length) {
        similarStrip.innerHTML = "";
        similar.slice(0, 14).forEach((m) => similarStrip.appendChild(createCard(m, currentMediaType)));
        similarWrap.style.display = "block";
      }
    } catch (_) {
      movieMeta.textContent = `TMDB ID: ${item.id}`;
    }
  }

  function getNextEpisodeInfo() {
    const showTitle = getTitle(currentItem);
    const sIdx = currentSeasons.findIndex((s) => s.season_number === currentSeason);
    const seasonObj = currentSeasons[sIdx];
    const maxEp = (seasonObj && seasonObj.episode_count) || 1;
    const fallbackThumb = currentItem && currentItem.backdrop_path ? `${STILL_BASE}${currentItem.backdrop_path}` : "";

    if (currentEpisode < maxEp) {
      const nextNum = currentEpisode + 1;
      const nextEp = currentSeasonEpisodes.find((e) => e.episode_number === nextNum);
      return {
        title: `S${currentSeason} E${nextNum}${nextEp && nextEp.name ? ` · ${nextEp.name}` : ""}`,
        thumb: nextEp && nextEp.still_path ? `${STILL_BASE}${nextEp.still_path}` : fallbackThumb
      };
    }
    if (sIdx >= 0 && sIdx < currentSeasons.length - 1) {
      const nextSeason = currentSeasons[sIdx + 1];
      return {
        title: `${showTitle} — S${nextSeason.season_number} E1`,
        thumb: fallbackThumb
      };
    }
    return { title: `${showTitle} — Next Episode`, thumb: fallbackThumb };
  }

  function launchAdFreePlayer() {
    if (!window.FlixivoPlayer || !currentItem) return;
    const poster = currentItem.backdrop_path ? `${BACKDROP_BASE}${currentItem.backdrop_path}` : "";
    const saved = getSavedResumeEntry(currentItem.id, currentMediaType);
    const startTime =
      saved &&
      !saved.completed &&
      (currentMediaType !== "tv" || (saved.season === currentSeason && saved.episode === currentEpisode))
        ? Number(saved.positionSec || 0)
        : 0;

    window.FlixivoPlayer.open(
      {
        id: currentItem.id,
        mediaType: currentMediaType,
        season: currentSeason,
        episode: currentEpisode,
        title: getTitle(currentItem),
        isUpcoming: isUpcomingDate(getDate(currentItem)),
        poster,
        startTime
      },
      {
        onToast: showToast,
        hasNextEpisode: () => Boolean(nextEpBtn && !nextEpBtn.disabled),
        getNextEpisodeInfo,
        onNextEpisode: () => {
          if (nextEpBtn && !nextEpBtn.disabled) nextEpBtn.click();
        },
        onProgress: (prog) => {
          if (currentItem) saveContinueWatching(currentItem, prog);
        }
      }
    );
  }

  if (reportBtn) {
    reportBtn.addEventListener("click", () => {
      if (!currentItem) return;
      const serverName = (window.FlixivoPlayer && window.FlixivoPlayer.getActiveSourceName()) || "Player";
      if (window.FlixivoCommunity) {
        window.FlixivoCommunity.openRequestModal({
          mode: "report",
          item: currentItem,
          mediaType: currentMediaType,
          serverName,
          season: currentSeason,
          episode: currentEpisode
        });
      }
    });
  }

  function setCinemaMode(on) {
    document.body.classList.toggle("cinema-mode", on);
    if (lightsBtn) {
      lightsBtn.classList.toggle("active", on);
      lightsBtn.textContent = on ? "☀ Lights On" : "Lights Off";
    }
  }

  if (lightsBtn) lightsBtn.addEventListener("click", () => setCinemaMode(!document.body.classList.contains("cinema-mode")));
  if (cinemaBackdrop) cinemaBackdrop.addEventListener("click", () => setCinemaMode(false));
  if (trailerBtn) trailerBtn.addEventListener("click", () => { if (currentTrailerKey) openTrailerModal(currentTrailerKey); });

  function updateWatchlistButton() {
    if (!currentItem || !watchlistBtn) return;
    const saved = isInWatchlist(currentItem.id, currentMediaType);
    watchlistBtn.textContent = saved ? "✓ In My List" : "+ My List";
    watchlistBtn.classList.toggle("active", saved);
  }

  if (watchlistBtn) watchlistBtn.addEventListener("click", () => { if (currentItem) toggleWatchlistItem(currentItem); });

  if (shareBtn) {
    shareBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast("Link copied with preview!");
      } catch (_) {
        showToast("Copy link from address bar");
      }
    });
  }

  closePlayerBtn.addEventListener("click", () => {
    setCinemaMode(false);
    if (window.FlixivoPlayer) window.FlixivoPlayer.destroy();
    playerSection.style.display = "none";
    if (tvControls) tvControls.style.display = "none";
    if (PAGE_ID === "home" && heroItems.length && homeRowsEl.style.display !== "none") {
      heroSection.style.display = "flex";
    }
    document.title = `${SITE_NAME} — Watch Latest Movies & TV Series Online`;

    let returnTarget = getDefaultPagePath();
    try {
      const savedOrigin = sessionStorage.getItem(ORIGIN_KEY);
      if (savedOrigin && savedOrigin.startsWith("/")) {
        returnTarget = savedOrigin;
      }
    } catch (_) {}

    const targetPathOnly = returnTarget.split("?")[0];
    if (targetPathOnly !== getDefaultPagePath()) {
      window.location.href = returnTarget;
      return;
    }
    history.replaceState(null, "", returnTarget);
    if (lastBrowseScrollY > 0) {
      requestAnimationFrame(() => window.scrollTo({ top: lastBrowseScrollY, behavior: "auto" }));
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeTrailerModal();
      setCinemaMode(false);
    }
  });

  // =====================================================
  // CONTINUE WATCHING (With Progress, Position & Sync)
  // =====================================================
  function saveContinueWatching(item, progress = null) {
    const mediaType = getMediaType(item);
    const existingList = getStored("fx_continue");
    const prev = existingList.find(
      (m) => String(m.id) === String(item.id) && (m.media_type || "movie") === mediaType
    );
    const list = existingList.filter(
      (m) => !(String(m.id) === String(item.id) && (m.media_type || "movie") === mediaType)
    );

    const positionSec = progress ? Number(progress.positionSec || 0) : Number((prev && prev.positionSec) || 0);
    const durationSec = progress ? Number(progress.durationSec || 0) : Number((prev && prev.durationSec) || 0);
    const completed = progress ? Boolean(progress.completed) : Boolean(prev && prev.completed);
    const progressPct = durationSec > 0 ? Math.min(100, Math.round((positionSec / durationSec) * 100)) : (prev ? prev.progressPct || 0 : 0);

    const entry = {
      id: item.id,
      media_type: mediaType,
      title: getTitle(item),
      poster_path: item.poster_path || (prev && prev.poster_path) || null,
      release_date: getDate(item) || (prev && prev.release_date) || "",
      original_language: item.original_language || (prev && prev.original_language) || "",
      vote_average: item.vote_average || (prev && prev.vote_average) || 0,
      positionSec,
      durationSec,
      progressPct,
      completed,
      lastWatchedAt: Date.now()
    };

    if (mediaType === "tv") {
      entry.season = currentSeason;
      entry.episode = currentEpisode;
    }

    list.unshift(entry);
    setStored("fx_continue", list.slice(0, 24));
    renderContinueWatching();
  }

  function renderContinueWatching() {
    if (!continueSection || !continueStrip) return;
    const list = getStored("fx_continue");
    if (!list.length) {
      continueSection.style.display = "none";
      return;
    }
    continueStrip.innerHTML = "";
    const frag = document.createDocumentFragment();
    list.forEach((m) => frag.appendChild(createCard(m, m.media_type || "movie")));
    continueStrip.appendChild(frag);
    continueSection.style.display = "block";
  }

  if (clearHistoryBtn) {
    clearHistoryBtn.addEventListener("click", () => {
      setStored("fx_continue", []);
      renderContinueWatching();
      showToast("Watch history cleared");
    });
  }

  // =====================================================
  // CATEGORY TABS & NAVIGATION
  // =====================================================
  function renderWatchlistView() {
    heroSection.style.display = "none";
    homeRowsEl.style.display = "none";
    catalogSection.style.display = "block";
    if (filtersWrap) filtersWrap.style.display = "none";
    gridHeading.textContent = "My Saved List";
    loadMoreBtn.style.display = "none";
    clearCatalogError();

    const saved = getStored("fx_watchlist");
    grid.innerHTML = "";
    if (!saved.length) {
      grid.innerHTML = '<p style="color:#98a0b8; grid-column:1/-1;">Your list is empty. Tap + on any poster to save it.</p>';
      return;
    }
    const frag = document.createDocumentFragment();
    saved.forEach((m) => frag.appendChild(createCard(m, m.media_type || "movie")));
    grid.appendChild(frag);
  }

  function getTabKey(btn) {
    if (!btn) return "";
    if (btn.dataset.mode) return btn.dataset.mode;
    return `${btn.dataset.endpoint || ""}|${btn.dataset.params || ""}`;
  }

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", (ev) => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      const isUserClick = Boolean(ev && ev.isTrusted);
      const tabKey = getTabKey(btn);

      if (btn.dataset.mode === "watchlist") {
        if (isUserClick) syncBrowseUrl({ cat: "watchlist", q: null, sort: null, year: null, genre: null, lang: null, country: null });
        renderWatchlistView();
        return;
      }

      if (PAGE_ID === "home" && playerSection.style.display !== "block" && heroItems.length) {
        heroSection.style.display = "flex";
      }

      if (btn.dataset.mode === "home") {
        if (isUserClick) syncBrowseUrl({ cat: null, q: null, sort: null, year: null, genre: null, lang: null, country: null });
        showHomeRows();
        return;
      }

      if (isUserClick) {
        resetFilterSelects();
        syncBrowseUrl({ cat: tabKey, q: null, sort: null, year: null, genre: null, lang: null, country: null });
      }

      loadCatalog(
        btn.dataset.endpoint,
        btn.dataset.params || "",
        1,
        false,
        btn.dataset.label || btn.textContent,
        btn.dataset.type || "movie"
      );
    });
  });

  if (loadMoreBtn) {
    loadMoreBtn.addEventListener("click", () => {
      loadCatalog(currentEndpoint, currentBaseParams, currentPage + 1, true, "", currentCatalogType);
    });
  }

  const logoBtnEl = document.getElementById("logo-btn");
  if (logoBtnEl && PAGE_ID === "home") {
    logoBtnEl.addEventListener("click", () => {
      try { sessionStorage.removeItem(ORIGIN_KEY); } catch (_) {}
      closePlayerBtn.click();
      syncBrowseUrl({ cat: null, q: null, sort: null, year: null, genre: null, lang: null, country: null });
      const homeTab = document.querySelector('.tab[data-mode="home"]');
      if (homeTab) homeTab.click();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  window.addEventListener("scroll", () => {
    if (backToTop) backToTop.classList.toggle("show", window.scrollY > 500);
  }, { passive: true });

  if (backToTop) {
    backToTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  }

  window.FlixivoApp = {
    openPlayer,
    refreshSyncedViews: () => {
      renderContinueWatching();
      if (currentItem) updateWatchlistButton();
      updateHeroWatchlistBtn();
    }
  };

  // =====================================================
  // BOOT
  // =====================================================
  populateYears();
  renderContinueWatching();
  loadHero();
  showHomeRows();

  const path = window.location.pathname;
  const movieMatch = path.match(/^\/movie\/(\d+)/);
  const tvMatch = path.match(/^\/tv\/(\d+)(?:\/(\d+)\/(\d+))?/);
  const params = new URLSearchParams(window.location.search);

  if (tvMatch) {
    openPlayer({
      id: Number(tvMatch[1]),
      media_type: "tv",
      name: `Loading Series #${tvMatch[1]}...`,
      season: Number(tvMatch[2]) || 1,
      episode: Number(tvMatch[3]) || 1
    });
  } else if (movieMatch) {
    openPlayer({
      id: Number(movieMatch[1]),
      media_type: "movie",
      title: `Loading Movie #${movieMatch[1]}...`
    });
  } else if (params.get("tv") && /^\d+$/.test(params.get("tv"))) {
    openPlayer({
      id: Number(params.get("tv")),
      media_type: "tv",
      name: `Loading Series #${params.get("tv")}...`,
      season: Number(params.get("s")) || 1,
      episode: Number(params.get("e")) || 1
    });
  } else if (params.get("movie") && /^\d+$/.test(params.get("movie"))) {
    openPlayer({
      id: Number(params.get("movie")),
      media_type: "movie",
      title: `Loading Movie #${params.get("movie")}...`
    });
  } else if (params.get("q")) {
    const q = params.get("q").trim();
    if (q) {
      searchInput.value = q;
      searchInput.dataset.fxRestored = "1";
      searchClear.classList.add("show");
      heroSection.style.display = "none";
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      loadCatalog("/search/multi", `query=${encodeURIComponent(q)}`, 1, false, `Search: "${q}"`, "movie");
    }
  } else if (params.get("cat")) {
    const catKey = params.get("cat");
    if (params.get("sort") && sortSelect) sortSelect.value = params.get("sort");
    if (params.get("year") && yearSelect) yearSelect.value = params.get("year");
    if (params.get("genre") && genreSelect) genreSelect.value = params.get("genre");
    if (params.get("lang") && langSelect) langSelect.value = params.get("lang");
    if (params.get("country") && countrySelect) countrySelect.value = params.get("country");
    const targetBtn = Array.from(document.querySelectorAll(".tab")).find((b) => getTabKey(b) === catKey);
    if (targetBtn) targetBtn.click();
  }
})();
