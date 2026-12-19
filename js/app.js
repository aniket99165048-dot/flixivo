(() => {
  "use strict";

  // =====================================================
  // CONFIG — Edit your settings & add servers here
  // =====================================================
  const SITE_NAME = "Flixivo";
  const TELEGRAM_URL = "https://t.me/YOUR_CHANNEL";
  const ENABLE_PREPLAY_AD = false;    // Change to true when your 300x250 ad code is pasted
  const ENABLE_ANTI_DEVTOOLS = true;  // Set to false temporarily if you need to debug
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
    //   getUrl: (id) => `https://YOUR-EMBED-DOMAIN/movie/${id}`, //   sandbox: false // } ];  // ===================================================== // ANTI-INSPECT / F12 DETERRENT // ===================================================== if (ENABLE_ANTI_DEVTOOLS) { document.addEventListener("contextmenu", (e) => e.preventDefault());  document.addEventListener("keydown", (e) => { const key = e.key.toUpperCase(); const ctrlOrCmd = e.ctrlKey \vert{}\vert{} e.metaKey; if ( e.key === "F12" \vert{}\vert{} (ctrlOrCmd && e.shiftKey && ["I", "J", "C"].includes(key)) \vert{}\vert{} (ctrlOrCmd && ["U", "S"].includes(key)) ) { e.preventDefault(); return false; } });  setInterval(() => { const start = performance.now(); debugger; if (performance.now() - start > 120) { document.body.innerHTML = '<div style="height:100vh;display:flex;align-items:center;justify-content:center;background:#08090e;color:#e50914;font-family:sans-serif;text-align:center;padding:20px;"><h2>Developer Tools are disabled on Flixivo. Please close DevTools and refresh.</h2></div>'; } }, 1500); }  // ===================================================== // DOM REFERENCES // ===================================================== document.getElementById("telegram-link").href = TELEGRAM_URL;  const heroSection = document.getElementById("hero-section"); const heroBg = document.getElementById("hero-bg"); const heroTitle = document.getElementById("hero-title"); const heroMeta = document.getElementById("hero-meta"); const heroOverview = document.getElementById("hero-overview"); const heroPlay = document.getElementById("hero-play"); const heroTrailer = document.getElementById("hero-trailer"); const heroWatchlist = document.getElementById("hero-watchlist"); const heroDots = document.getElementById("hero-dots");  const searchForm = document.getElementById("search-form"); const searchInput = document.getElementById("search-input"); const searchClear = document.getElementById("search-clear"); const searchDropdown = document.getElementById("search-dropdown");  const cinemaBackdrop = document.getElementById("cinema-backdrop"); const playerSection = document.getElementById("player-section"); const nowPlayingTitle = document.getElementById("now-playing-title"); const lightsBtn = document.getElementById("lights-btn"); const trailerBtn = document.getElementById("trailer-btn"); const watchlistBtn = document.getElementById("watchlist-btn"); const shareBtn = document.getElementById("share-btn"); const closePlayerBtn = document.getElementById("close-player"); const serverBar = document.getElementById("server-bar"); const preplayOverlay = document.getElementById("preplay-ad"); const skipAdBtn = document.getElementById("skip-ad-btn");  const movieMeta = document.getElementById("movie-meta"); const movieGenres = document.getElementById("movie-genres"); const movieTagline = document.getElementById("movie-tagline"); const movieOverview = document.getElementById("movie-overview"); const castWrap = document.getElementById("cast-wrap"); const castStrip = document.getElementById("cast-strip"); const similarWrap = document.getElementById("similar-wrap"); const similarStrip = document.getElementById("similar-strip");  const continueSection = document.getElementById("continue-section"); const continueStrip = document.getElementById("continue-strip"); const clearHistoryBtn = document.getElementById("clear-history-btn");  const grid = document.getElementById("movie-grid"); const gridHeading = document.getElementById("grid-heading"); const filtersWrap = document.getElementById("filters-wrap"); const sortSelect = document.getElementById("sort-select"); const yearSelect = document.getElementById("year-select"); const loadMoreBtn = document.getElementById("load-more");  const trailerModal = document.getElementById("trailer-modal"); const trailerFrame = document.getElementById("trailer-frame"); const trailerClose = document.getElementById("trailer-close"); const toastEl = document.getElementById("toast"); const backToTop = document.getElementById("back-to-top");  let streamFrame = document.getElementById("stream-frame"); let heroMovies = []; let heroIndex = 0; let heroTimer = null;  let currentEndpoint = "/movie/now_playing"; let currentBaseParams = ""; let currentPage = 1; let totalPages = 1; let currentMovie = null; let currentTrailerKey = null; let currentServerIndex = 0; let adTimer = null; let searchDebounce = null; let toastTimer = null;  // ===================================================== // HELPERS // ===================================================== const getStored = (key) => { try { return JSON.parse(localStorage.getItem(key) \vert{}\vert{} "[]"); } catch (e) { return []; } }; const setStored = (key, val) => localStorage.setItem(key, JSON.stringify(val)); const isInWatchlist = (id) => getStored("fx_watchlist").some((m) => m.id === id);  function showToast(msg) { clearTimeout(toastTimer); toastEl.textContent = msg; toastEl.classList.add("show"); toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2200); }  async function apiFetch(endpoint, extraParams = "") { const qs = extraParams ? `&${extraParams}` : "";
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
    const rating = movie.vote_average ? `★ ${movie.vote_average.toFixed(1)}` : ""; heroMeta.textContent = [year, rating, "HD"].filter(Boolean).join("  •  "); heroOverview.textContent = movie.overview \vert{}\vert{} "Stream now on Flixivo.";  Array.from(heroDots.children).forEach((d, i) => d.classList.toggle("active", i === heroIndex)); updateHeroWatchlistBtn(); }  function updateHeroWatchlistBtn() { const movie = heroMovies[heroIndex]; if (!movie) return; const saved = isInWatchlist(movie.id); heroWatchlist.textContent = saved ? "✓ In My List" : "+ My List"; heroWatchlist.classList.toggle("active", saved); }  function startHeroAuto() { clearInterval(heroTimer); heroTimer = setInterval(() => showHeroSlide(heroIndex + 1), 7000); }  heroPlay.addEventListener("click", () => { if (heroMovies[heroIndex]) openPlayer(heroMovies[heroIndex]); });  heroWatchlist.addEventListener("click", () => { if (heroMovies[heroIndex]) toggleWatchlistMovie(heroMovies[heroIndex]); });  heroTrailer.addEventListener("click", async () => { const movie = heroMovies[heroIndex]; if (!movie) return; try { const data = await apiFetch(`/movie/${movie.id}/videos`);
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
    ratingBadge.textContent = movie.vote_average ? `★ ${movie.vote_average.toFixed(1)}` : "HD";  const saveBtn = document.createElement("button"); saveBtn.className = "card-save-btn"; const saved = isInWatchlist(movie.id); if (saved) saveBtn.classList.add("saved"); saveBtn.textContent = saved ? "✓" : "+"; saveBtn.title = "Save to My List"; saveBtn.addEventListener("click", (e) => { e.stopPropagation(); const nowSaved = toggleWatchlistMovie(movie); saveBtn.classList.toggle("saved", nowSaved); saveBtn.textContent = nowSaved ? "✓" : "+"; });  const playOverlay = document.createElement("div"); playOverlay.className = "card-play-overlay"; playOverlay.innerHTML = '<div class="play-circle">▶</div>';  posterWrap.append(img, ratingBadge, saveBtn, playOverlay);  const info = document.createElement("div"); info.className = "card-info";  const title = document.createElement("div"); title.className = "card-title"; title.textContent = movie.title;  const meta = document.createElement("div"); meta.className = "card-meta"; const year = movie.release_date ? movie.release_date.slice(0, 4) : "TBA"; meta.textContent = `${year} • Movie`;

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
      if (sortVal) parts.push(`sort_by=${sortVal}`); if (sortVal === "vote_average.desc") parts.push("vote_count.gte=150"); if (yearVal) parts.push(`primary_release_year=${yearVal}`);
    }
    parts.push(`page=${page}`); return parts.join("&"); }  async function loadMovies(endpoint, baseParams = "", page = 1, append = false, heading = "") { currentEndpoint = endpoint; currentBaseParams = baseParams; currentPage = page; if (heading) gridHeading.textContent = heading;  filtersWrap.style.display = endpoint === "/search/movie" ? "none" : "flex";  if (!append) { renderSkeletons(12); loadMoreBtn.style.display = "none"; }  try { const data = await apiFetch(endpoint, buildActiveParams(page)); totalPages = data.total_pages \vert{}\vert{} 1; if (!append) grid.innerHTML = "";  const results = data.results \vert{}\vert{} []; if (!results.length && !append) { grid.innerHTML = '<p style="color:#98a0b8;">No movies matched your filter.</p>'; return; } results.forEach((m) => grid.appendChild(createCard(m))); loadMoreBtn.style.display = currentPage < totalPages ? "inline-flex" : "none"; } catch (e) { if (!append) { grid.innerHTML = '<p style="color:#ff6b72;">Failed to load movies. Please check your connection.</p>'; } } }  // When Sort or Year changes, automatically query /discover/movie preserving current language/genre function applyFilters() { const endpoint = currentEndpoint === "/discover/movie" ? "/discover/movie" : "/discover/movie"; loadMovies(endpoint, currentBaseParams, 1, false); }  sortSelect.addEventListener("change", applyFilters); yearSelect.addEventListener("change", applyFilters);  // ===================================================== // LIVE SEARCH DROPDOWN // ===================================================== searchInput.addEventListener("input", () => { const q = searchInput.value.trim(); searchClear.classList.toggle("show", q.length > 0); clearTimeout(searchDebounce);  if (q.length < 2 \vert{}\vert{} /^\d+$/.test(q)) { searchDropdown.classList.remove("open"); return; }  searchDebounce = setTimeout(async () => { try { const data = await apiFetch("/search/movie", `query=${encodeURIComponent(q)}&page=1`);
        const items = (data.results || []).slice(0, 6);
        if (!items.length) {
          searchDropdown.classList.remove("open");
          return;
        }
        searchDropdown.innerHTML = "";
        items.forEach((m) => {
          const row = document.createElement("div");
          row.className = "search-item";
          const poster = m.poster_path
            ? `${IMG_BASE}${m.poster_path}`
            : "https://via.placeholder.com/72x108/1b1e2e/98a0b8?text=N/A";
          const yr = m.release_date ? m.release_date.slice(0, 4) : "TBA";
          const rt = m.vote_average ? `★
