(() => {
  "use strict";

  // =====================================================
  // CONFIG — Edit your settings & add servers here
  // =====================================================
  const SITE_NAME = "Flixivo";
  const TELEGRAM_URL = "https://t.me/flixivo_vercel";
  const ENABLE_PREPLAY_AD = false;   // Change to true after pasting your 300x250 ad code
  const ENABLE_ANTI_DEVTOOLS = true; // Set to false temporarily if you need to debug
  const IMG_BASE = "https://image.tmdb.org/t/p/w500";
  const BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";
  const PROFILE_BASE = "https://image.tmdb.org/t/p/w185";

  const EMBED_SERVERS = [
    {
      name: "Server 1 (VidBolt)",
      getUrl: (id) => `https://vidbolt.st/movie/${id}`,
      sandbox: false
    }
    // Add Server 2 here anytime:
    // {
    //   name: "Server 2 (Backup)",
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
          '<div style="height:100vh;display:flex;align-items:center;justify-content:center;background:#08090e;color:#e50914;font-family:sans-serif;text-align:center;padding:20px;"><h2>Developer Tools are disabled on Flixivo. Please close DevTools and refresh.</h2></div>';
      }
    }, 1500);
  }

  // =====================================================
  // DOM REFERENCES
  // =====================================================
  document.getElementById("telegram-link").href = TELEGRAM_URL;

  const heroSection = document.getElementById("hero-section");
  const heroBg = document.getElementById("hero-bg");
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
  const preplayOverlay = document.getElementById("preplay-ad");
  const skipAdBtn = document.getElementById("skip-ad-btn");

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
  let heroMovies = [];
  let heroIndex = 0;
  let heroTimer = null;

  let currentEndpoint = "/movie/now_playing";
  let currentBaseParams = "";
  let currentPage = 1;
  let totalPages = 1;
  let currentMovie = null;
  let currentTrailerKey = null;
  let currentServerIndex = 0;
  let adTimer = null;
  let searchDebounce = null;
  let toastTimer = null;

  // =====================================================
  // HELPERS
  // =====================================================
  const getStored = (key) => {
    try {
      return JSON.parse(localStorage.getItem(key) || "[]");
    } catch (e) {
      return [];
    }
  };

  const setStored = (key, val) => localStorage.setItem(key, JSON.stringify(val));
  const isInWatchlist = (id) => getStored("fx_watchlist").some((m) => m.id === id);

  function showToast(msg) {
    clearTimeout(toastTimer);
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200);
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

  function toggleWatchlistMovie(movie) {
    let list = getStored("fx_watchlist");
    const exists = list.some((m) => m.id === movie.id);
    if (exists) {
      list = list.filter((m) => m.id !== movie.id);
      showToast("Removed from My List");
    } else {
      list.unshift({
        id: movie.id,
        title: movie.title,
        poster_path: movie.poster_path || null,
        backdrop_path: movie.backdrop_path || null,
        release_date: movie.release_date || "",
        vote_average: movie.vote_average || 0
      });
      showToast("Added to My List");
    }
    setStored("fx_watchlist", list);
    if (currentMovie && currentMovie.id === movie.id) updateWatchlistButton();
    if (heroMovies[heroIndex] && heroMovies[heroIndex].id === movie.id) updateHeroWatchlistBtn();
    return !exists;
  }

  // =====================================================
  // HERO CAROUSEL
  // =====================================================
  async function loadHero() {
    try {
      const data = await apiFetch("/trending/movie/day");
      heroMovies = (data.results || []).filter((m) => m.backdrop_path).slice(0, 6);
      if (!heroMovies.length) {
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
    heroMovies.forEach((_, idx) => {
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
    heroIndex = (idx + heroMovies.length) % heroMovies.length;
    const movie = heroMovies[heroIndex];
    heroBg.style.backgroundImage = `url(${BACKDROP_BASE}${movie.backdrop_path})`;
    heroTitle.textContent = movie.title;
    const year = movie.release_date ? movie.release_date.slice(0, 4) : "";
    const rating = movie.vote_average ? `★ ${movie.vote_average.toFixed(1)}` : "";
    heroMeta.textContent = [year, rating, "HD"].filter(Boolean).join("  •  ");
    heroOverview.textContent = movie.overview || "Stream now on Flixivo.";

    Array.from(heroDots.children).forEach((d, i) => d.classList.toggle("active", i === heroIndex));
    updateHeroWatchlistBtn();
  }

  function updateHeroWatchlistBtn() {
    const movie = heroMovies[heroIndex];
    if (!movie) return;
    const saved = isInWatchlist(movie.id);
    heroWatchlist.textContent = saved ? "✓ In My List" : "+ My List";
    heroWatchlist.classList.toggle("active", saved);
  }

  function startHeroAuto() {
    clearInterval(heroTimer);
    heroTimer = setInterval(() => showHeroSlide(heroIndex + 1), 7000);
  }

  heroPlay.addEventListener("click", () => {
    if (heroMovies[heroIndex]) openPlayer(heroMovies[heroIndex]);
  });

  heroWatchlist.addEventListener("click", () => {
    if (heroMovies[heroIndex]) toggleWatchlistMovie(heroMovies[heroIndex]);
  });

  heroTrailer.addEventListener("click", async () => {
    const movie = heroMovies[heroIndex];
    if (!movie) return;
    try {
      const data = await apiFetch(`/movie/${movie.id}/videos`);
      const key = pickTrailerKey(data.results || []);
      if (key) openTrailerModal(key);
      else showToast("No trailer available for this movie");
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
  // MOVIE CARDS & CATALOG
  // =====================================================
  function createCard(movie) {
    const card = document.createElement("div");
    card.className = "card";

    const posterWrap = document.createElement("div");
    posterWrap.className = "poster-wrap";

    const img = document.createElement("img");
    img.className = "poster";
    img.loading = "lazy";
    img.alt = movie.title || "Movie";
    img.src = movie.poster_path
      ? `${IMG_BASE}${movie.poster_path}`
      : "https://via.placeholder.com/300x450/1b1e2e/98a0b8?text=No+Poster";

    const ratingBadge = document.createElement("span");
    ratingBadge.className = "rating-badge";
    ratingBadge.textContent = movie.vote_average ? `★ ${movie.vote_average.toFixed(1)}` : "HD";

    const saveBtn = document.createElement("button");
    saveBtn.className = "card-save-btn";
    const saved = isInWatchlist(movie.id);
    if (saved) saveBtn.classList.add("saved");
    saveBtn.textContent = saved ? "✓" : "+";
    saveBtn.title = "Save to My List";
    saveBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const nowSaved = toggleWatchlistMovie(movie);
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
    title.textContent = movie.title;

    const meta = document.createElement("div");
    meta.className = "card-meta";
    const year = movie.release_date ? movie.release_date.slice(0, 4) : "TBA";
    meta.textContent = `${year} • Movie`;

    info.append(title, meta);
    card.append(posterWrap, info);
    card.addEventListener("click", () => openPlayer(movie));
    return card;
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
    }
    parts.push(`page=${page}`);
    return parts.join("&");
  }

  async function loadMovies(endpoint, baseParams = "", page = 1, append = false, heading = "") {
    currentEndpoint = endpoint;
    currentBaseParams = baseParams;
    currentPage = page;
    if (heading) gridHeading.textContent = heading;

    filtersWrap.style.display = endpoint === "/search/movie" ? "none" : "flex";

    if (!append) {
      renderSkeletons(12);
      loadMoreBtn.style.display = "none";
    }

    try {
      const data = await apiFetch(endpoint, buildActiveParams(page));
      totalPages = data.total_pages || 1;
      if (!append) grid.innerHTML = "";

      const results = data.results || [];
      if (!results.length && !append) {
        grid.innerHTML = '<p style="color:#98a0b8;">No movies matched your filter.</p>';
        return;
      }
      results.forEach((m) => grid.appendChild(createCard(m)));
      loadMoreBtn.style.display = currentPage < totalPages ? "inline-flex" : "none";
    } catch (e) {
      if (!append) {
        grid.innerHTML = '<p style="color:#ff6b72;">Failed to load movies. Please check your connection.</p>';
      }
    }
  }

  function applyFilters() {
    loadMovies("/discover/movie", currentBaseParams, 1, false);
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

    if (q.length < 2 || /^\d+$/.test(q)) {
      searchDropdown.classList.remove("open");
      return;
    }

    searchDebounce = setTimeout(async () => {
      try {
        const data = await apiFetch("/search/movie", `query=${encodeURIComponent(q)}&page=1`);
        const items = (data.results || []).slice(0, 6);
        if (!items.length) {
          searchDropdown.classList.remove("open");
          return;
        }
        searchDropdown.innerHTML = "";
        items.forEach((m) => {
          const row = document.createElement("div");
          row.className = "search-item";

          const img = document.createElement("img");
          img.alt = "";
          img.src = m.poster_path
            ? `${IMG_BASE}${m.poster_path}`
            : "https://via.placeholder.com/72x108/1b1e2e/98a0b8?text=N/A";

          const textWrap = document.createElement("div");

          const titleEl = document.createElement("div");
          titleEl.className = "search-item-title";
          titleEl.textContent = m.title;

          const metaEl = document.createElement("div");
          metaEl.className = "search-item-meta";
          const yr = m.release_date ? m.release_date.slice(0, 4) : "TBA";
          const rt = m.vote_average ? `★ ${m.vote_average.toFixed(1)}` : "";
          metaEl.textContent = rt ? `${yr} • ${rt}` : yr;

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

    if (/^\d+$/.test(q)) {
      openPlayer({ id: Number(q), title: `Movie #${q}` });
      return;
    }

    heroSection.style.display = "none";
    document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
    loadMovies("/search/movie", `query=${encodeURIComponent(q)}`, 1, false, `Search: "${q}"`);
  });

  // =====================================================
  // THEATER PLAYER, CAST, TRAILERS & LIGHTS OFF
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
    currentTrailerKey = null;
    heroSection.style.display = "none";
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
    movieGenres.innerHTML = "";
    movieTagline.textContent = "";
    movieOverview.textContent = "";
    trailerBtn.style.display = "none";
    castWrap.style.display = "none";
    similarWrap.style.display = "none";

    try {
      const full = await apiFetch(`/movie/${movie.id}`, "append_to_response=videos,credits,similar");
      currentMovie = full;
      nowPlayingTitle.textContent = full.title;
      document.title = `${full.title} — ${SITE_NAME}`;

      const year = full.release_date ? full.release_date.slice(0, 4) : "TBA";
      const runtime = full.runtime ? `${Math.floor(full.runtime / 60)}h ${full.runtime % 60}m` : "";
      const rating = full.vote_average ? `★ ${full.vote_average.toFixed(1)} (${full.vote_count || 0})` : "";
      movieMeta.textContent = [year, runtime, rating].filter(Boolean).join("  •  ");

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
          const item = document.createElement("div");
          item.className = "cast-card";

          const avatar = document.createElement("img");
          avatar.className = "cast-avatar";
          avatar.loading = "lazy";
          avatar.alt = person.name || "";
          avatar.src = person.profile_path
            ? `${PROFILE_BASE}${person.profile_path}`
            : "https://via.placeholder.com/144x144/1b1e2e/98a0b8?text=?";

          const nameEl = document.createElement("div");
          nameEl.className = "cast-name";
          nameEl.textContent = person.name || "";

          const roleEl = document.createElement("div");
          roleEl.className = "cast-role";
          roleEl.textContent = person.character || "";

          item.append(avatar, nameEl, roleEl);
          castStrip.appendChild(item);
        });
        castWrap.style.display = "block";
      }

      const similar = (full.similar && full.similar.results) || [];
      if (similar.length) {
        similarStrip.innerHTML = "";
        similar.slice(0, 12).forEach((m) => similarStrip.appendChild(createCard(m)));
        similarWrap.style.display = "block";
      }
    } catch (e) {
      movieMeta.textContent = `TMDB ID: ${movie.id}`;
    }
  }

  function loadServer(index) {
    currentServerIndex = index;
    const server = EMBED_SERVERS[index];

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
      btn.className = "server-btn";
      btn.textContent = server.name;
      if (idx === currentServerIndex) btn.classList.add("active");
      btn.addEventListener("click", () => {
        preplayOverlay.classList.remove("show");
        loadServer(idx);
        showToast(`Switched to ${server.name}`);
      });
      serverBar.appendChild(btn);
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
    if (!currentMovie) return;
    const saved = isInWatchlist(currentMovie.id);
    watchlistBtn.textContent = saved ? "✓ In My List" : "+ My List";
    watchlistBtn.classList.toggle("active", saved);
  }

  watchlistBtn.addEventListener("click", () => {
    if (currentMovie) toggleWatchlistMovie(currentMovie);
  });

  shareBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast("Movie link copied to clipboard!");
    } catch (e) {
      showToast("Copy link from address bar");
    }
  });

  closePlayerBtn.addEventListener("click", () => {
    clearInterval(adTimer);
    setCinemaMode(false);
    preplayOverlay.classList.remove("show");
    streamFrame.src = "about:blank";
    playerSection.style.display = "none";
    if (heroMovies.length) heroSection.style.display = "flex";
    document.title = `${SITE_NAME} — Watch Latest Movies Online`;
    const url = new URL(window.location);
    url.searchParams.delete("movie");
    history.replaceState(null, "", url);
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
  function saveContinueWatching(movie) {
    let list = getStored("fx_continue").filter((m) => m.id !== movie.id);
    list.unshift({
      id: movie.id,
      title: movie.title,
      poster_path: movie.poster_path || null,
      release_date: movie.release_date || "",
      vote_average: movie.vote_average || 0
    });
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
    list.forEach((m) => continueStrip.appendChild(createCard(m)));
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
    filtersWrap.style.display = "none";
    gridHeading.textContent = "My Saved List";
    loadMoreBtn.style.display = "none";
    const saved = getStored("fx_watchlist");
    grid.innerHTML = "";
    if (!saved.length) {
      grid.innerHTML = '<p style="color:#98a0b8;">Your list is empty. Tap + on any movie poster to save it.</p>';
      return;
    }
    saved.forEach((m) => grid.appendChild(createCard(m)));
  }

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      if (btn.dataset.mode === "watchlist") {
        renderWatchlistView();
        return;
      }

      if (playerSection.style.display !== "block" && heroMovies.length) {
        heroSection.style.display = "flex";
      }
      yearSelect.value = "";
      sortSelect.value = "popularity.desc";
      loadMovies(
        btn.dataset.endpoint,
        btn.dataset.params || "",
        1,
        false,
        btn.dataset.label || btn.textContent
      );
    });
  });

  document.querySelectorAll(".mobile-nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".mobile-nav-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const action = btn.dataset.action;

      if (action === "home") {
        closePlayerBtn.click();
        document.querySelector('.tab[data-endpoint="/movie/now_playing"]').click();
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (action === "trending") {
        document.querySelector('.tab[data-endpoint="/trending/movie/week"]').click();
        window.scrollTo({ top: 380, behavior: "smooth" });
      } else if (action === "search") {
        window.scrollTo({ top: 0, behavior: "smooth" });
        setTimeout(() => searchInput.focus(), 200);
      } else if (action === "watchlist") {
        document.querySelector('.tab[data-mode="watchlist"]').click();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    });
  });

  loadMoreBtn.addEventListener("click", () => {
    loadMovies(currentEndpoint, currentBaseParams, currentPage + 1, true);
  });

  document.getElementById("logo-btn").addEventListener("click", () => {
    closePlayerBtn.click();
    document.querySelector(".tab").click();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  window.addEventListener("scroll", () => {
    backToTop.classList.toggle("show", window.scrollY > 500);
  });

  backToTop.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  // =====================================================
  // BOOT
  // =====================================================
  populateYears();
  renderContinueWatching();
  loadHero();
  loadMovies("/movie/now_playing", "", 1, false, "Latest Releases");

  const sharedId = new URLSearchParams(window.location.search).get("movie");
  if (sharedId && /^\d+$/.test(sharedId)) {
    openPlayer({ id: Number(sharedId), title: `Loading Movie #${sharedId}...` });
  }
})();
