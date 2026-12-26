(() => {
  "use strict";

  // =====================================================
  // CONFIG
  // =====================================================
  const SITE_NAME = "Flixivo";
  const TELEGRAM_URL = "https://t.me/flixivo_vercel";
  const ENABLE_PREPLAY_AD = false;
  const IMG_BASE = "https://image.tmdb.org/t/p/w342";
  const STILL_BASE = "https://image.tmdb.org/t/p/w300";
  const BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";
  const PROFILE_BASE = "https://image.tmdb.org/t/p/w185";

  const CINEZO_PARAMS =
    "color=6f63ff&fontsize=20&opacity=0.5&primarycolor=e8b86d&secondarycolor=0a0a12&iconcolor=ffffff";

  // Section 1: Direct HLS Servers (ArtPlayer + HLS.js — Zero Popups)
  const HLS_SERVERS = [
    {
      name: "Server 1",
      hlsProvider: "vidbolt",
      label: "VidBolt HLS (Multi-Audio)"
    },
    {
      name: "Server 2 (4K)",
      hlsProvider: "cinezo",
      label: "Cinezo / Punkflix HLS (4K)"
    },
    {
      name: "Server 3",
      hlsProvider: "omss",
      label: "MediaMash HLS (Filmo/VOE)"
    },
    {
      name: "Auto HLS",
      hlsProvider: "auto",
      label: "Auto-select fastest verified HLS"
    }
  ];

  // Section 2: Embed Servers (Iframe Backups)
  const EMBED_SERVERS = [
    {
      name: "Server 1",
      getUrl: (id, type = "movie", s = 1, e = 1) =>
        type === "tv"
          ? `https://vidbolt.st/tv/${id}/${s}/${e}`
          : `https://vidbolt.st/movie/${id}`,
      sandbox: false
    },
    {
      name: "Server 2",
      getUrl: (id, type = "movie", s = 1, e = 1) =>
        type === "tv"
          ? `https://www.vidy.st/tv/${id}/${s}/${e}`
          : `https://www.vidy.st/movie/${id}`,
      sandbox: false
    },
    {
      name: "Server 3",
      getUrl: (id, type = "movie", s = 1, e = 1) =>
        type === "tv"
          ? `https://vidrock.net/tv/${id}/${s}/${e}`
          : `https://vidrock.net/movie/${id}`,
      sandbox: false
    },
    {
      name: "Server 4",
      getUrl: (id, type = "movie", s = 1, e = 1) =>
        type === "tv"
          ? `https://player.cinezo.live/embed/tv/${id}/${s}/${e}?${CINEZO_PARAMS}`
          : `https://player.cinezo.live/embed/movie/${id}?${CINEZO_PARAMS}`,
      sandbox: false
    },
    {
      name: "Server 5",
      getUrl: (id, type = "movie", s = 1, e = 1) =>
        type === "tv"
          ? `https://player.vidmario.net/embed/tv/${id}/${s}/${e}`
          : `https://player.vidmario.net/embed/movie/${id}`,
      sandbox: false
    },
    {
      name: "Server 6 (4K)",
      getUrl: (id, type = "movie", s = 1, e = 1) =>
        type === "tv"
          ? `https://vidfast.pro/tv/${id}/${s}/${e}`
          : `https://vidfast.pro/movie/${id}`,
      sandbox: false
    },
    {
      name: "Server 7 (4K)",
      getUrl: (id, type = "movie", s = 1, e = 1) =>
        type === "tv"
          ? `https://vidqueen.st/embed/tv/${id}/${s}/${e}`
          : `https://vidqueen.st/embed/movie/${id}`,
      sandbox: false
    }
  ];

  const HOME_ROWS = [
    { title: "Trending Today", endpoint: "/trending/all/day", params: "", type: "movie", seeAllEndpoint: "/trending/movie/week" },
    { title: "Latest Releases", endpoint: "/movie/now_playing", params: "", type: "movie", seeAllEndpoint: "/movie/now_playing" },
    { title: "Hindi Movies", endpoint: "/discover/movie", params: "with_original_language=hi&sort_by=popularity.desc", type: "movie", seeAllEndpoint: "/discover/movie" },
    { title: "South Indian Movies", endpoint: "/discover/movie", params: "with_original_language=ta|te|ml|kn&sort_by=popularity.desc", type: "movie", seeAllEndpoint: "/discover/movie" },
    { title: "Top TV Series", endpoint: "/trending/tv/week", params: "", type: "tv", seeAllEndpoint: "/trending/tv/week" },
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
  const tgLinkEl = document.getElementById("telegram-link"); if (tgLinkEl) tgLinkEl.href = TELEGRAM_URL;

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
  const serverBar = document.getElementById("server-bar");
  const reportBtn = document.getElementById("report-btn");
  const preplayOverlay = document.getElementById("preplay-ad");
  const skipAdBtn = document.getElementById("skip-ad-btn");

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
  const loadMoreBtn = document.getElementById("load-more");

  const trailerModal = document.getElementById("trailer-modal");
  const trailerFrame = document.getElementById("trailer-frame");
  const trailerClose = document.getElementById("trailer-close");
  const toastEl = document.getElementById("toast");
  const backToTop = document.getElementById("back-to-top");

  let streamFrame = document.getElementById("stream-frame");
  const customPlayerRoot = document.getElementById("custom-player-root");
  let heroItems = [];
  let heroIndex = 0;
  let heroTimer = null;
  let homeRowsLoaded = false;

  let currentEndpoint = "/movie/now_playing";
  let currentBaseParams = "";
  let currentCatalogType = "movie";
  let currentPage = 1;
  let totalPages = 1;

  let currentItem = null;
  let currentMediaType = "movie";
  let currentSeason = 1;
  let currentEpisode = 1;
  let currentSeasons = [];
  let currentTrailerKey = null;

  // Smart Server Memory from localStorage (Two Sections: "hls" & "embed")
  let savedMode = localStorage.getItem("fx_player_mode");
  let currentPlayerMode = savedMode === "embed" ? "embed" : "hls";

  let savedHlsIdx = Number(localStorage.getItem("fx_hls_server") || "0");
  let currentHlsIndex =
    Number.isInteger(savedHlsIdx) && savedHlsIdx >= 0 && savedHlsIdx < HLS_SERVERS.length
      ? savedHlsIdx
      : 0;

  let savedEmbedIdx = Number(localStorage.getItem("fx_embed_server") || "0");
  let currentEmbedIndex =
    Number.isInteger(savedEmbedIdx) && savedEmbedIdx >= 0 && savedEmbedIdx < EMBED_SERVERS.length
      ? savedEmbedIdx
      : 0;

  let sandboxEnabled = localStorage.getItem("fx_sandbox") === "1";
  let hlsPlaybackSession = 0;

  let adTimer = null;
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

  const getTitle = (item) => item.title || item.name || `Title #${item.id}`;
  const getDate = (item) => item.release_date || item.first_air_date || "";

  const getStored = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || "[]");
    } catch (e) {
      return [];
    }
  };

  const setStored = (key, val) => {
    localStorage.setItem(key, JSON.stringify(val));
    if (window.FlixivoCommunity) window.FlixivoCommunity.pushSync();
  };

  const isInWatchlist = (id, mediaType = "movie") =>
    getStored("fx_watchlist").some(
      (m) => m.id === id && (m.media_type || "movie") === mediaType
    );

  function showToast(msg) {
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2400);
  }

  async function apiFetch(endpoint, extraParams = "") {
    const qs = extraParams ? `&${extraParams}` : "";
    const res = await fetch(`/api/tmdb?endpoint=${encodeURIComponent(endpoint)}${qs}`);
    if (!res.ok) throw new Error("API Error");
    return res.json();
  }

  function populateYears() {
    const currentYear = new Date().getFullYear();
    for (let y = currentYear; y >= 1985; y--) {
      const opt = document.createElement("option");
      opt.value = y;
      opt.textContent = y;
      yearSelect.appendChild(opt);
    }
  }

  function renderSkeletons(count = 12) {
    grid.innerHTML = "";
    for (let i = 0; i < count; i++) {
      const sk = document.createElement("div");
      sk.className = "skeleton";
      grid.appendChild(sk);
    }
  }

  function toggleWatchlistItem(item) {
    const mediaType = getMediaType(item);
    let list = getStored("fx_watchlist");
    const exists = list.some(
      (m) => m.id === item.id && (m.media_type || "movie") === mediaType
    );

    if (exists) {
      list = list.filter(
        (m) => !(m.id === item.id && (m.media_type || "movie") === mediaType)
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
        vote_average: item.vote_average || 0
      });
      showToast("Added to My List");
    }

    setStored("fx_watchlist", list);
    if (currentItem && currentItem.id === item.id && currentMediaType === mediaType) {
      updateWatchlistButton();
    }
    const heroActive = heroItems[heroIndex];
    if (heroActive && heroActive.id === item.id && getMediaType(heroActive) === mediaType) {
      updateHeroWatchlistBtn();
    }
    return !exists;
  }

  // =====================================================
  // HERO CAROUSEL
  // =====================================================
  async function loadHero() {
    try {
      const data = await apiFetch("/trending/all/day");
      heroItems = (data.results || [])
        .filter((m) => (m.media_type === "movie" || m.media_type === "tv") && m.backdrop_path)
        .slice(0, 6);
      if (!heroItems.length) {
        heroSection.style.display = "none";
        return;
      }
      renderHeroDots();
      showHeroSlide(0);
      startHeroAuto();
    } catch (e) {
      heroSection.style.display = "none";
    }
  }

  function renderHeroDots() {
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
    heroIndex = (idx + heroItems.length) % heroItems.length;
    const item = heroItems[heroIndex];
    const type = getMediaType(item);

    heroBg.style.backgroundImage = `url(${BACKDROP_BASE}${item.backdrop_path})`;
    if (heroBadge) heroBadge.textContent = type === "tv" ? "Trending Series" : "Featured Trending";
    heroTitle.textContent = getTitle(item);
    const year = getDate(item) ? getDate(item).slice(0, 4) : "";
    const rating = item.vote_average ? `★ ${item.vote_average.toFixed(1)}` : "";
    const label = type === "tv" ? "TV Series" : "Movie";
    heroMeta.textContent = [year, rating, label, "HD"].filter(Boolean).join("  •  ");
    heroOverview.textContent = item.overview || "Stream now on Flixivo.";

    Array.from(heroDots.children).forEach((d, i) => d.classList.toggle("active", i === heroIndex));
    updateHeroWatchlistBtn();
  }

  function updateHeroWatchlistBtn() {
    const item = heroItems[heroIndex];
    if (!item) return;
    const saved = isInWatchlist(item.id, getMediaType(item));
    heroWatchlist.textContent = saved ? "✓ In My List" : "+ My List";
    heroWatchlist.classList.toggle("active", saved);
  }

  function startHeroAuto() {
    clearInterval(heroTimer);
    heroTimer = setInterval(() => showHeroSlide(heroIndex + 1), 7000);
  }

  heroPlay.addEventListener("click", () => {
    if (heroItems[heroIndex]) openPlayer(heroItems[heroIndex]);
  });

  heroWatchlist.addEventListener("click", () => {
    if (heroItems[heroIndex]) toggleWatchlistItem(heroItems[heroIndex]);
  });

  heroTrailer.addEventListener("click", async () => {
    const item = heroItems[heroIndex];
    if (!item) return;
    const type = getMediaType(item);
    try {
      const data = await apiFetch(`/${type}/${item.id}/videos`);
      const key = pickTrailerKey(data.results || []);
      if (key) openTrailerModal(key);
      else showToast("No trailer available");
    } catch (e) {
      showToast("Could not load trailer");
    }
  });

  document.getElementById("hero-prev").addEventListener("click", () => {
    showHeroSlide(heroIndex - 1);
    startHeroAuto();
  });

  document.getElementById("hero-next").addEventListener("click", () => {
    showHeroSlide(heroIndex + 1);
    startHeroAuto();
  });

  // =====================================================
  // CARDS, NETFLIX HOME ROWS & CATALOG GRID
  // =====================================================
  function createCard(item, fallbackType = "movie") {
    const mediaType = getMediaType(item, fallbackType);
    const normalized = { ...item, media_type: mediaType };

    const card = document.createElement("div");
    card.className = "card";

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

    const ratingBadge = document.createElement("span");
    ratingBadge.className = "rating-badge";
    ratingBadge.textContent = normalized.vote_average
      ? `★ ${normalized.vote_average.toFixed(1)}`
      : "HD";

    const saveBtn = document.createElement("button");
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

    const info = document.createElement("div");
    info.className = "card-info";

    const title = document.createElement("div");
    title.className = "card-title";
    title.textContent = getTitle(normalized);

    const meta = document.createElement("div");
    meta.className = "card-meta";
    const year = getDate(normalized) ? getDate(normalized).slice(0, 4) : "TBA";
    if (mediaType === "tv" && normalized.season && normalized.episode) {
      meta.textContent = `S${normalized.season} E${normalized.episode} • Series`;
    } else {
      meta.textContent = `${year} • ${mediaType === "tv" ? "Series" : "Movie"}`;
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
      moreBtn.className = "home-row-more";
      moreBtn.textContent = "See All →";
      moreBtn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
        yearSelect.value = "";
        sortSelect.value = "popularity.desc";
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
          const items = (data.results || [])
            .filter((item) => item.media_type !== "person")
            .slice(0, 14);
          strip.innerHTML = "";
          if (!items.length) {
            section.style.display = "none";
            return;
          }
          items.forEach((item) => strip.appendChild(createCard(item, row.type)));
        } catch (e) {
          section.style.display = "none";
        }
      })
    );

    homeRowsLoaded = true;
  }

  function buildActiveParams(page) {
    const parts = [];
    if (currentBaseParams) parts.push(currentBaseParams);

    const sortVal = sortSelect.value;
    const yearVal = yearSelect.value;

    if (currentEndpoint === "/discover/movie") {
      if (sortVal) parts.push(`sort_by=${sortVal}`);
      if (sortVal === "vote_average.desc") parts.push("vote_count.gte=150");
      if (yearVal) parts.push(`primary_release_year=${yearVal}`);
    } else if (currentEndpoint === "/discover/tv") {
      if (sortVal) {
        const tvSort = sortVal === "primary_release_date.desc" ? "first_air_date.desc" : sortVal;
        parts.push(`sort_by=${tvSort}`);
      }
      if (sortVal === "vote_average.desc") parts.push("vote_count.gte=100");
      if (yearVal) parts.push(`first_air_date_year=${yearVal}`);
    }

    parts.push(`page=${page}`);
    return parts.join("&");
  }

  async function loadCatalog(endpoint, baseParams = "", page = 1, append = false, heading = "", mediaType = "movie") {
    homeRowsEl.style.display = "none";
    catalogSection.style.display = "block";

    currentEndpoint = endpoint;
    currentBaseParams = baseParams;
    currentCatalogType = mediaType;
    currentPage = page;
    if (heading) gridHeading.textContent = heading;

    filtersWrap.style.display = endpoint === "/search/multi" ? "none" : "flex";

    if (!append) {
      renderSkeletons(12);
      loadMoreBtn.style.display = "none";
    }

    try {
      const data = await apiFetch(endpoint, buildActiveParams(page));
      totalPages = data.total_pages || 1;
      if (!append) grid.innerHTML = "";

      const results = (data.results || []).filter((item) => item.media_type !== "person");
      if (!results.length && !append) {
        grid.innerHTML = '<p style="color:#98a0b8;">No titles matched your filter.</p>';
        return;
      }

      results.forEach((m) => grid.appendChild(createCard(m, mediaType)));
      loadMoreBtn.style.display = currentPage < totalPages ? "inline-flex" : "none";
    } catch (e) {
      if (!append) {
        grid.innerHTML = '<p style="color:#ff6b72;">Failed to load titles. Please check your connection.</p>';
      }
    }
  }

  function applyFilters() {
    syncBrowseUrl({
      sort: sortSelect.value !== "popularity.desc" ? sortSelect.value : null,
      year: yearSelect.value || null
    });
    const discoverEndpoint = currentCatalogType === "tv" ? "/discover/tv" : "/discover/movie";
    loadCatalog(discoverEndpoint, currentBaseParams, 1, false, "", currentCatalogType);
  }

  sortSelect.addEventListener("change", applyFilters);
  yearSelect.addEventListener("change", applyFilters);

  // =====================================================
  // LIVE SEARCH DROPDOWN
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
      try {
        const data = await apiFetch("/search/multi", `query=${encodeURIComponent(q)}&page=1`);
        const items = (data.results || [])
          .filter((m) => m.media_type === "movie" || m.media_type === "tv")
          .slice(0, 7);

        if (!items.length) {
          searchDropdown.classList.remove("open");
          return;
        }

        searchDropdown.innerHTML = "";
        items.forEach((m) => {
          const type = getMediaType(m);
          const row = document.createElement("div");
          row.className = "search-item";

          const img = document.createElement("img");
          img.alt = "";
          img.src = m.poster_path
            ? `${IMG_BASE}${m.poster_path}`
            : "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 450'%3E%3Crect width='300' height='450' fill='%231b1e2e'/%3E%3Ctext x='50%25' y='50%25' fill='%2398a0b8' font-family='sans-serif' font-size='20' text-anchor='middle' dy='.35em'%3ENo Poster%3C/text%3E%3C/svg%3E";

          const textWrap = document.createElement("div");

          const titleEl = document.createElement("div");
          titleEl.className = "search-item-title";
          titleEl.textContent = getTitle(m);

          const metaEl = document.createElement("div");
          metaEl.className = "search-item-meta";
          const yr = getDate(m) ? getDate(m).slice(0, 4) : "TBA";
          const rt = m.vote_average ? `★ ${m.vote_average.toFixed(1)}` : "";
          const badge = type === "tv" ? "Series" : "Movie";
          metaEl.textContent = [badge, yr, rt].filter(Boolean).join(" • ");

          textWrap.append(titleEl, metaEl);
          row.append(img, textWrap);

          row.addEventListener("click", () => {
            searchDropdown.classList.remove("open");
            openPlayer(m);
          });
          searchDropdown.appendChild(row);
        });

        searchDropdown.classList.add("open");
      } catch (e) {
        searchDropdown.classList.remove("open");
      }
    }, 350);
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
    syncBrowseUrl({ q, cat: null, sort: null, year: null });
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
      episodeGrid.innerHTML = "";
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

        episodeGrid.appendChild(card);
      });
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
      if (currentItem && currentItem.id === tvId && currentSeason === seasonNum) {
        const eps = seasonData.episodes || [];
        if (eps.length) drawCards(eps);
      }
    } catch (e) {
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
    loadActiveSource();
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

  trailerClose.addEventListener("click", closeTrailerModal);
  trailerModal.addEventListener("click", (e) => {
    if (e.target === trailerModal) closeTrailerModal();
  });

  function showPreplayAd(onComplete) {
    clearInterval(adTimer);
    if (window.FlixivoCustomPlayer) window.FlixivoCustomPlayer.destroy();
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
        skipAdBtn.textContent = "Continue Watching ▶";
      } else {
        skipAdBtn.textContent = `Skip Ad in ${sec}s`;
      }
    }, 1000);

    skipAdBtn.onclick = () => {
      preplayOverlay.classList.remove("show");
      onComplete();
    };
  }

  async function openPlayer(item) {
    currentMediaType = getMediaType(item);
    currentItem = { ...item, media_type: currentMediaType };
    currentSeason = Number(item.season) || 1;
    currentEpisode = Number(item.episode) || 1;
    currentSeasons = [];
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
    renderServerButtons();

    if (window.FlixivoCommunity) {
      window.FlixivoCommunity.onMediaOpen(currentItem, currentMediaType);
      if (currentMediaType === "tv") {
        window.FlixivoCommunity.markWatched(currentItem.id, currentSeason, currentEpisode);
      }
    }

    if (ENABLE_PREPLAY_AD) {
      showPreplayAd(() => loadActiveSource());
    } else {
      preplayOverlay.classList.remove("show");
      loadActiveSource();
    }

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

      const year = getDate(full) ? getDate(full).slice(0, 4) : "TBA";
      const extraInfo =
        currentMediaType === "tv"
          ? `${full.number_of_seasons || 1} Season${(full.number_of_seasons || 1) > 1 ? "s" : ""}`
          : full.runtime
          ? `${Math.floor(full.runtime / 60)}h ${full.runtime % 60}m`
          : "";
      const rating = full.vote_average ? `★ ${full.vote_average.toFixed(1)} (${full.vote_count || 0})` : "";
      movieMeta.textContent = [year, extraInfo, rating].filter(Boolean).join("  •  ");

      if (currentMediaType === "tv") {
        const validSeasons = (full.seasons || []).filter(
          (s) => s.season_number > 0 && s.episode_count > 0
        );
        currentSeasons = validSeasons.length
          ? validSeasons
          : [{ season_number: 1, name: "Season 1", episode_count: 1 }];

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
        cast.slice(0, 12).forEach((person) => {
          const card = document.createElement("div");
          card.className = "cast-card";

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
          castStrip.appendChild(card);
        });
        castWrap.style.display = "block";
      }

      const similar = (full.similar && full.similar.results) || [];
      if (similar.length) {
        similarStrip.innerHTML = "";
        similar.slice(0, 12).forEach((m) => similarStrip.appendChild(createCard(m, currentMediaType)));
        similarWrap.style.display = "block";
      }
    } catch (e) {
      movieMeta.textContent = `TMDB ID: ${item.id}`;
    }
  }

  function loadActiveSource() {
    if (currentPlayerMode === "hls" && customPlayerRoot && window.FlixivoCustomPlayer) {
      hlsPlaybackSession++;
      loadDirectHlsPlayer(currentHlsIndex, {
        session: hlsPlaybackSession,
        tried: new Set(),
        autoFailover: true,
      });
    } else {
      loadEmbedServer(currentEmbedIndex);
    }
  }

  function showHlsUnavailable(index, reason) {
    const server = HLS_SERVERS[index] || HLS_SERVERS[0];
    if (!customPlayerRoot || !window.FlixivoCustomPlayer) return;

    const buttons = [
      {
        label: "Retry HLS",
        primary: true,
        onClick: () => {
          hlsPlaybackSession++;
          loadDirectHlsPlayer(index, {
            session: hlsPlaybackSession,
            tried: new Set(),
            autoFailover: false,
          });
        },
      },
      {
        label: `Switch to Embed (${EMBED_SERVERS[currentEmbedIndex].name})`,
        onClick: () => {
          currentPlayerMode = "embed";
          localStorage.setItem("fx_player_mode", "embed");
          loadEmbedServer(currentEmbedIndex);
          showToast(`Switched to Embed • ${EMBED_SERVERS[currentEmbedIndex].name}`);
        },
      },
    ];

    if (window.FlixivoCommunity && currentItem) {
      buttons.push({
        label: "Report Missing",
        onClick: () => {
          window.FlixivoCommunity.openRequestModal({
            mode: "report",
            item: currentItem,
            mediaType: currentMediaType,
            serverName: `HLS • ${server.name}`,
          });
        },
      });
    }

    window.FlixivoCustomPlayer.showNoStream(customPlayerRoot, {
      titleText: "No HLS Stream Available",
      subText:
        reason ||
        `No playable HLS stream was found on ${server.name}. You can switch to the Embed section below.`,
      buttons,
    });
  }

  function loadDirectHlsPlayer(index = currentHlsIndex, opts = {}) {
    currentPlayerMode = "hls";
    currentHlsIndex = index;
    const server = HLS_SERVERS[index] || HLS_SERVERS[0];
    const session = opts.session || ++hlsPlaybackSession;
    const tried = opts.tried || new Set();
    const autoFailover = Boolean(opts.autoFailover);
    tried.add(index);

    if (streamFrame) {
      streamFrame.src = "about:blank";
      streamFrame.style.display = "none";
    }
    if (!currentItem || !customPlayerRoot || !window.FlixivoCustomPlayer) return;

    customPlayerRoot.style.display = "block";
    renderServerButtons();

    const posterUrl = currentItem.backdrop_path
      ? `${BACKDROP_BASE}${currentItem.backdrop_path}`
      : "";

    window.FlixivoCustomPlayer.mount({
      container: customPlayerRoot,
      type: currentMediaType,
      id: currentItem.id,
      season: currentSeason,
      episode: currentEpisode,
      provider: server.hlsProvider || "auto",
      title: getTitle(currentItem),
      poster: posterUrl,
      onSourcesReady: ({ sources, current }) => {
        if (session !== hlsPlaybackSession) return;
        showToast(`HLS • ${server.name}: ${current.name} (${sources.length} checked)`);
      },
      onAllFailed: () => {
        if (session !== hlsPlaybackSession) return;

        // Auto-failover across remaining HLS servers first
        if (autoFailover) {
          const nextIdx = HLS_SERVERS.findIndex(
            (s, i) => !tried.has(i) && s.hlsProvider !== "auto"
          );
          if (nextIdx !== -1) {
            showToast(`HLS ${server.name} unavailable — trying ${HLS_SERVERS[nextIdx].name}...`);
            loadDirectHlsPlayer(nextIdx, { session, tried, autoFailover: true });
            return;
          }
          showHlsUnavailable(
            index,
            "No direct HLS stream found on HLS servers. Use an Embed server below to play immediately."
          );
          return;
        }

        showHlsUnavailable(
          index,
          `HLS ${server.name} has no stream for this title right now.`
        );
      },
    });
  }

  function loadEmbedServer(index = currentEmbedIndex) {
    hlsPlaybackSession++;
    currentPlayerMode = "embed";
    currentEmbedIndex = index;
    const server = EMBED_SERVERS[index] || EMBED_SERVERS[0];

    if (window.FlixivoCustomPlayer) window.FlixivoCustomPlayer.destroy();
    if (customPlayerRoot) {
      customPlayerRoot.style.display = "none";
      customPlayerRoot.innerHTML = "";
    }

    const freshFrame = document.createElement("iframe");
    freshFrame.id = "stream-frame";
    freshFrame.style.display = "block";
    freshFrame.setAttribute("frameborder", "0");
    freshFrame.allowFullscreen = true;
    freshFrame.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
    freshFrame.referrerPolicy = "no-referrer";
    if (server.sandbox || sandboxEnabled) {
      freshFrame.setAttribute(
        "sandbox",
        "allow-scripts allow-same-origin allow-forms allow-presentation"
      );
    }
    freshFrame.src = server.getUrl(
      currentItem.id,
      currentMediaType,
      currentSeason,
      currentEpisode
    );

    if (streamFrame) {
      streamFrame.replaceWith(freshFrame);
    }
    streamFrame = freshFrame;
    renderServerButtons();
  }

  function renderServerButtons() {
    serverBar.innerHTML = "";

    // --- Section 1: HLS ---
    const hlsSection = document.createElement("div");
    hlsSection.className = "server-section server-section-hls" + (currentPlayerMode === "hls" ? " is-active-section" : "");

    const hlsLabel = document.createElement("span");
    hlsLabel.className = "server-section-label hls-label";
    hlsLabel.textContent = "⚡ HLS";
    hlsSection.appendChild(hlsLabel);

    const hlsBtnsWrap = document.createElement("div");
    hlsBtnsWrap.className = "server-section-btns";

    HLS_SERVERS.forEach((server, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "server-btn hls-server-btn";
      btn.textContent = server.name;
      btn.title = server.label || server.name;
      if (currentPlayerMode === "hls" && idx === currentHlsIndex) {
        btn.classList.add("active");
      }
      btn.addEventListener("click", () => {
        preplayOverlay.classList.remove("show");
        currentPlayerMode = "hls";
        currentHlsIndex = idx;
        localStorage.setItem("fx_player_mode", "hls");
        localStorage.setItem("fx_hls_server", String(idx));
        hlsPlaybackSession++;
        loadDirectHlsPlayer(idx, {
          session: hlsPlaybackSession,
          tried: new Set(),
          autoFailover: false,
        });
        showToast(`Switched to HLS • ${server.name}`);
      });
      hlsBtnsWrap.appendChild(btn);
    });

    hlsSection.appendChild(hlsBtnsWrap);
    serverBar.appendChild(hlsSection);

    // --- Section 2: Embed ---
    const embedSection = document.createElement("div");
    embedSection.className = "server-section server-section-embed" + (currentPlayerMode === "embed" ? " is-active-section" : "");

    const embedLabel = document.createElement("span");
    embedLabel.className = "server-section-label embed-label";
    embedLabel.textContent = "Embed";
    embedSection.appendChild(embedLabel);

    const embedBtnsWrap = document.createElement("div");
    embedBtnsWrap.className = "server-section-btns";

    EMBED_SERVERS.forEach((server, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "server-btn embed-server-btn";
      btn.textContent = server.name;
      if (currentPlayerMode === "embed" && idx === currentEmbedIndex) {
        btn.classList.add("active");
      }
      btn.addEventListener("click", () => {
        preplayOverlay.classList.remove("show");
        currentPlayerMode = "embed";
        currentEmbedIndex = idx;
        localStorage.setItem("fx_player_mode", "embed");
        localStorage.setItem("fx_embed_server", String(idx));
        loadEmbedServer(idx);
        showToast(`Switched to Embed • ${server.name}`);
      });
      embedBtnsWrap.appendChild(btn);
    });

    const sbBtn = document.createElement("button");
    sbBtn.type = "button";
    sbBtn.className = "server-btn sandbox-toggle-btn" + (sandboxEnabled ? " active" : "");
    sbBtn.textContent = sandboxEnabled ? "🛡 Block Redirects: ON" : "🛡 Block Redirects: OFF";
    sbBtn.title = "Blocks popup redirects on embed servers (turn OFF if an embed refuses to load)";
    sbBtn.addEventListener("click", () => {
      sandboxEnabled = !sandboxEnabled;
      localStorage.setItem("fx_sandbox", sandboxEnabled ? "1" : "0");
      if (currentPlayerMode === "embed") {
        loadEmbedServer(currentEmbedIndex);
      } else {
        renderServerButtons();
      }
      showToast(sandboxEnabled ? "Redirect blocker enabled for Embeds" : "Redirect blocker disabled");
    });
    embedBtnsWrap.appendChild(sbBtn);

    embedSection.appendChild(embedBtnsWrap);
    serverBar.appendChild(embedSection);
  }

  if (reportBtn) {
    reportBtn.addEventListener("click", () => {
      if (!currentItem) return;
      const serverName =
        currentPlayerMode === "hls"
          ? `HLS • ${(HLS_SERVERS[currentHlsIndex] || HLS_SERVERS[0]).name}`
          : `Embed • ${(EMBED_SERVERS[currentEmbedIndex] || EMBED_SERVERS[0]).name}`;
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
    lightsBtn.classList.toggle("active", on);
    lightsBtn.textContent = on ? "☀ Lights On" : "💡 Lights Off";
  }

  lightsBtn.addEventListener("click", () => {
    setCinemaMode(!document.body.classList.contains("cinema-mode"));
  });

  cinemaBackdrop.addEventListener("click", () => setCinemaMode(false));

  trailerBtn.addEventListener("click", () => {
    if (currentTrailerKey) openTrailerModal(currentTrailerKey);
  });

  function updateWatchlistButton() {
    if (!currentItem) return;
    const saved = isInWatchlist(currentItem.id, currentMediaType);
    watchlistBtn.textContent = saved ? "✓ In My List" : "+ My List";
    watchlistBtn.classList.toggle("active", saved);
  }

  watchlistBtn.addEventListener("click", () => {
    if (currentItem) toggleWatchlistItem(currentItem);
  });

  shareBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Link copied with preview!");
    } catch (e) {
      showToast("Copy link from address bar");
    }
  });

  closePlayerBtn.addEventListener("click", () => {
    clearInterval(adTimer);
    setCinemaMode(false);
    preplayOverlay.classList.remove("show");
    if (window.FlixivoCustomPlayer) window.FlixivoCustomPlayer.destroy();
    if (customPlayerRoot) {
      customPlayerRoot.style.display = "none";
      customPlayerRoot.innerHTML = "";
    }
    if (streamFrame) {
      streamFrame.style.display = "none";
      streamFrame.src = "about:blank";
    }
    playerSection.style.display = "none";
    if (tvControls) tvControls.style.display = "none";
    if (PAGE_ID === "home" && heroItems.length) heroSection.style.display = "flex";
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
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeTrailerModal();
      setCinemaMode(false);
    }
  });

  // =====================================================
  // CONTINUE WATCHING
  // =====================================================
  function saveContinueWatching(item) {
    const mediaType = getMediaType(item);
    let list = getStored("fx_continue").filter(
      (m) => !(m.id === item.id && (m.media_type || "movie") === mediaType)
    );
    const entry = {
      id: item.id,
      media_type: mediaType,
      title: getTitle(item),
      poster_path: item.poster_path || null,
      release_date: getDate(item),
      vote_average: item.vote_average || 0
    };
    if (mediaType === "tv") {
      entry.season = currentSeason;
      entry.episode = currentEpisode;
    }
    list.unshift(entry);
    setStored("fx_continue", list.slice(0, 12));
    renderContinueWatching();
  }

  function renderContinueWatching() {
    const list = getStored("fx_continue");
    if (!list.length) {
      continueSection.style.display = "none";
      return;
    }
    continueStrip.innerHTML = "";
    list.forEach((m) => continueStrip.appendChild(createCard(m, m.media_type || "movie")));
    continueSection.style.display = "block";
  }

  clearHistoryBtn.addEventListener("click", () => {
    setStored("fx_continue", []);
    renderContinueWatching();
    showToast("Watch history cleared");
  });

  // =====================================================
  // CATEGORY TABS & MOBILE NAVIGATION
  // =====================================================
  function renderWatchlistView() {
    heroSection.style.display = "none";
    homeRowsEl.style.display = "none";
    catalogSection.style.display = "block";
    filtersWrap.style.display = "none";
    gridHeading.textContent = "My Saved List";
    loadMoreBtn.style.display = "none";

    const saved = getStored("fx_watchlist");
    grid.innerHTML = "";
    if (!saved.length) {
      grid.innerHTML = '<p style="color:#98a0b8;">Your list is empty. Tap + on any poster to save it.</p>';
      return;
    }
    saved.forEach((m) => grid.appendChild(createCard(m, m.media_type || "movie")));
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
        if (isUserClick) syncBrowseUrl({ cat: "watchlist", q: null, sort: null, year: null });
        renderWatchlistView();
        return;
      }

      if (PAGE_ID === "home" && playerSection.style.display !== "block" && heroItems.length) {
        heroSection.style.display = "flex";
      }

      if (btn.dataset.mode === "home") {
        if (isUserClick) syncBrowseUrl({ cat: null, q: null, sort: null, year: null });
        showHomeRows();
        return;
      }

      if (isUserClick) {
        yearSelect.value = "";
        sortSelect.value = "popularity.desc";
        syncBrowseUrl({ cat: tabKey, q: null, sort: null, year: null });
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

  document.querySelectorAll(".mobile-nav-btn").forEach((btn) => {
    const action = btn.dataset.action;
    if (!action) return;
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mobile-nav-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      if (action === "home") {
        closePlayerBtn.click();
        { const _t = document.querySelector('.tab[data-mode="home"]'); if (_t) _t.click(); }
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (action === "trending") {
        { const _t = document.querySelector('.tab[data-endpoint="/trending/movie/week"]'); if (_t) _t.click(); }
        window.scrollTo({ top: 380, behavior: "smooth" });
      } else if (action === "search") {
        window.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => searchInput.focus(), 200);
      } else if (action === "watchlist") {
        { const _t = document.querySelector('.tab[data-mode="watchlist"]'); if (_t) _t.click(); }
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  });

  loadMoreBtn.addEventListener("click", () => {
    loadCatalog(currentEndpoint, currentBaseParams, currentPage + 1, true, "", currentCatalogType);
  });

  const logoBtnEl = document.getElementById("logo-btn");
  if (logoBtnEl && PAGE_ID === "home") {
    logoBtnEl.addEventListener("click", () => {
      try { sessionStorage.removeItem(ORIGIN_KEY); } catch (_) {}
      closePlayerBtn.click();
      syncBrowseUrl({ cat: null, q: null, sort: null, year: null });
      { const _t = document.querySelector('.tab[data-mode="home"]'); if (_t) _t.click(); }
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  window.addEventListener("scroll", () => {
    backToTop.classList.toggle("show", window.scrollY > 500);
  });

  backToTop.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  window.FlixivoApp = {
    openPlayer,
    refreshSyncedViews: () => {
      renderContinueWatching();
      if (currentItem) updateWatchlistButton();
      updateHeroWatchlistBtn();
    }
  };

  // =====================================================
  // BOOT (Supports /movie/ID, /tv/ID/S/E, and ?movie= / ?tv=)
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
    if (params.get("sort")) sortSelect.value = params.get("sort");
    if (params.get("year")) yearSelect.value = params.get("year");
    const targetBtn = Array.from(document.querySelectorAll(".tab")).find((b) => getTabKey(b) === catKey);
    if (targetBtn) {
      targetBtn.click();
    }
  }
})();
