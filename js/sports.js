(() => {
  "use strict";

  // Put matchora.pro first since it is actively serving the JSON feed
  const MATCHORA_HOSTS = [
    "https://matchora.pro",
    "https://matchora.st",
    "https://matchora.link",
    "https://matchora.cyou",
    "https://pecufa.cyou",
    "https://donani.cyou",
    "https://r1.zocatuc.cyou",
    "https://r2.zocatuc.cyou",
    "https://r3.zocatuc.cyou",
    "https://r4.zocatuc.cyou",
    "https://r5.zocatuc.cyou"
  ];

  const TREND8_API = "https://trendy448.st/api";

  const state = {
    activeHost: MATCHORA_HOSTS[0],
    useProxy: false,
    tab: "matchora-live",
    sportFilter: "all",
    searchQuery: "",
    gridMode: false,
    items: [],
    currentModal: null
  };

  const els = {
    section: document.getElementById("sports-section"),
    list: document.getElementById("sp-list"),
    counter: document.getElementById("sp-live-counter"),
    tabs: document.getElementById("sp-tabs"),
    chips: document.getElementById("sp-sport-chips"),
    search: document.getElementById("sp-search-input"),
    toggleView: document.getElementById("sp-toggle-view"),
    refreshBtn: document.getElementById("sp-refresh-btn"),
    scrollPrev: document.getElementById("sp-scroll-prev"),
    scrollNext: document.getElementById("sp-scroll-next"),
    navBtn: document.getElementById("nav-sports-btn"),
    mobileBtn: document.getElementById("mobile-sports-btn"),
    modal: document.getElementById("sp-modal"),
    modalBadge: document.getElementById("sp-modal-badge"),
    modalLeague: document.getElementById("sp-modal-league"),
    modalTitle: document.getElementById("sp-modal-title"),
    mirrorSelect: document.getElementById("sp-mirror-select"),
    reloadBtn: document.getElementById("sp-reload-stream"),
    closeBtn: document.getElementById("sp-modal-close"),
    iframe: document.getElementById("sp-iframe"),
    channelsHeading: document.getElementById("sp-channels-heading"),
    channelsGrid: document.getElementById("sp-channels-grid")
  };

  if (!els.section || !els.list) return;

  // Helpers
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function initials(name) {
    const clean = String(name || "SP").replace(/[^a-zA-Z0-9\s]/g, "").trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (!parts.length) return "SP";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function formatKickoff(ts, isMs = false) {
    if (!ts) return "TBA";
    const d = new Date(isMs ? Number(ts) : Number(ts) * 1000);
    if (Number.isNaN(d.getTime())) return "TBA";

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const dayDiff = Math.round((startOfTarget - startOfToday) / 86400000);

    const timeStr = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    if (dayDiff === 0) return `Today · ${timeStr}`;
    if (dayDiff === 1) return `Tmrw · ${timeStr}`;
    const dateStr = d.toLocaleDateString([], { month: "short", day: "numeric" });
    return `${dateStr} · ${timeStr}`;
  }

  function extractList(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];
    return payload.events || payload.matches || payload.replays || payload.items || payload.data || [];
  }

  function rewriteMirrorUrl(url) {
    if (!url || !state.activeHost) return url || "";
    try {
      const u = new URL(url);
      const isMatchora = MATCHORA_HOSTS.some(h => new URL(h).host === u.host);
      return isMatchora ? `${state.activeHost}${u.pathname}${u.search}` : url;
    } catch {
      return url;
    }
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return JSON.parse(text);
    } finally {
      clearTimeout(timer);
    }
  }

  // Real JSON fetch across Matchora mirrors + optional Vercel /api/sports proxy fallback
  async function fetchMatchoraJson(path) {
    if (state.useProxy) {
      return fetchJsonWithTimeout(`/api/sports?provider=matchora&path=${encodeURIComponent(path)}`, 7000);
    }

    const orderedHosts = [
      state.activeHost,
      ...MATCHORA_HOSTS.filter(h => h !== state.activeHost)
    ];

    // Try top 3 mirrors directly first (fast path)
    for (const host of orderedHosts.slice(0, 3)) {
      try {
        const data = await fetchJsonWithTimeout(`${host}${path}`, 4000);
        state.activeHost = host;
        populateMirrorSelect();
        return data;
      } catch (_) {
        // try next mirror
      }
    }

    // Try Vercel serverless proxy if deployed (bypasses ISP blocks & CORS)
    try {
      const data = await fetchJsonWithTimeout(
        `/api/sports?provider=matchora&path=${encodeURIComponent(path)}`,
        6500
      );
      state.useProxy = true;
      return data;
    } catch (_) {
      // Proxy not deployed or failed; try remaining backup mirrors
    }

    for (const host of orderedHosts.slice(3)) {
      try {
        const data = await fetchJsonWithTimeout(`${host}${path}`, 4000);
        state.activeHost = host;
        populateMirrorSelect();
        return data;
      } catch (_) {
        // continue
      }
    }

    throw new Error("All Matchora mirrors unreachable");
  }

  async function fetchTrend8Json(path) {
    try {
      return await fetchJsonWithTimeout(`${TREND8_API}${path}`, 4500);
    } catch (_) {
      return fetchJsonWithTimeout(
        `/api/sports?provider=trend8&path=${encodeURIComponent(`/api${path}`)}`,
        6500
      );
    }
  }

  function populateMirrorSelect() {
    els.mirrorSelect.innerHTML = MATCHORA_HOSTS.map((h, i) => {
      const label = h.replace("https://", "");
      return `<option value="${esc(h)}" ${h === state.activeHost ? "selected" : ""}>Mirror ${i + 1} (${esc(label)})</option>`;
    }).join("");
  }

  function showSkeletons() {
    els.list.innerHTML = Array(5).fill('<div class="sp-skeleton"></div>').join("");
  }

  function mapMatchoraEvent(m, isReplay = false) {
    const channels = Array.isArray(m.channels) ? m.channels : [];
    const hasTwoTeams = Boolean(m.home && m.away);
    return {
      provider: isReplay ? "matchora-replay" : "matchora",
      id: String(m.id),
      home: m.home || "",
      away: m.away || "",
      hasTwoTeams,
      title: hasTwoTeams ? `${m.home} vs ${m.away}` : (m.home || m.title || "Live Event"),
      sport: (m.sport || "Sports").toLowerCase(),
      league: m.league || m.sport || "Live Sports",
      homeBadge: rewriteMirrorUrl(m.home_badge),
      awayBadge: rewriteMirrorUrl(m.away_badge),
      leagueBadge: rewriteMirrorUrl(m.league_badge),
      kickoff: Number(m.kickoff || 0),
      live: Boolean(m.live) || String(m.status || "").toUpperCase() === "LIVE",
      minute: m.minute,
      score: m.score,
      channelCount: Number(m.channel_count || channels.length || 0),
      channels,
      watching: Number(m.watching || 0),
      isReplay,
      raw: m
    };
  }

  // Load data for active tab
  async function loadTab(tab, silent = false) {
    state.tab = tab;
    if (!silent) {
      els.counter.textContent = "Loading...";
      showSkeletons();
    }

    try {
      if (tab === "trend8-live" || tab === "trend8-today") {
        const endpoint = tab === "trend8-live" ? "/matches/live" : "/matches/all-today";
        const payload = await fetchTrend8Json(endpoint);
        const raw = extractList(payload);
        state.items = raw.map(m => ({
          provider: "trend8",
          id: String(m.id),
          hasTwoTeams: false,
          title: m.title || "Live Event",
          sport: (m.category || "Sports").toLowerCase(),
          league: (m.league || m.category || "Sports").toUpperCase(),
          dateMs: Number(m.date || 0),
          live: tab === "trend8-live" || (m.date && Date.now() >= Number(m.date)),
          popular: Boolean(m.popular),
          sources: Array.isArray(m.sources) ? m.sources : [],
          watchUrl: m.watch_url || m.embed_url || "",
          raw: m
        }));
      } else {
        const isReplay = tab === "matchora-replays";
        let endpoint = "/api/v1/live";
        if (tab === "matchora-today") endpoint = "/api/v1/schedule?watchable=1";
        if (isReplay) endpoint = "/api/v1/replays";

        let payload = await fetchMatchoraJson(endpoint);
        let raw = extractList(payload);

        // If Live Now has 0 matches, automatically load Today's schedule instead
        if (tab === "matchora-live" && raw.length === 0 && !silent) {
          const todayBtn = els.tabs.querySelector('[data-sp-tab="matchora-today"]');
          if (todayBtn) setActiveTabUI(todayBtn);
          state.tab = "matchora-today";
          payload = await fetchMatchoraJson("/api/v1/schedule?watchable=1");
          raw = extractList(payload);
        }

        state.items = raw
          .map(m => mapMatchoraEvent(m, isReplay))
          .sort((a, b) => {
            if (isReplay) return 0;
            // Live games first, then highest watching count, then earliest kickoff
            if (a.live !== b.live) return a.live ? -1 : 1;
            if (a.live && b.live) return b.watching - a.watching;
            return a.kickoff - b.kickoff;
          });
      }

      updateCounter();
      buildSportChips();
      renderCards();
    } catch (err) {
      console.error("[Flixivo Sports] Load error:", err);

      // Auto-fallback from Matchora to Trend8 on first load if Matchora is blocked
      if (tab === "matchora-live" && !silent) {
        const s2Btn = els.tabs.querySelector('[data-sp-tab="trend8-today"]');
        if (s2Btn) {
          setActiveTabUI(s2Btn);
          return loadTab("trend8-today", false);
        }
      }

      if (!silent) {
        els.counter.textContent = "Server busy";
        els.list.innerHTML = `<div class="sp-empty">Could not reach this sports feed from your network. Switch to <strong>Server 2</strong> or click <strong>Refresh</strong>.</div>`;
      }
    }
  }

  function updateCounter() {
    const liveCount = state.items.filter(i => i.live).length;
    if (state.tab === "matchora-replays") {
      els.counter.textContent = `${state.items.length} Replays`;
    } else if (liveCount > 0) {
      els.counter.textContent = `${liveCount} Live · ${state.items.length} Matches`;
    } else {
      els.counter.textContent = `${state.items.length} Upcoming`;
    }
  }

  function buildSportChips() {
    const counts = new Map();
    state.items.forEach(item => {
      const key = item.sport || "other";
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    // Keep Cricket & Soccer near the front when present
    const priority = ["cricket", "soccer", "football", "basketball", "fighting", "ice hockey"];
    const sorted = [...counts.entries()].sort((a, b) => {
      const pa = priority.indexOf(a[0]);
      const pb = priority.indexOf(b[0]);
      if (pa !== -1 || pb !== -1) {
        return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
      }
      return b[1] - a[1];
    }).slice(0, 8);

    if (state.sportFilter !== "all" && !counts.has(state.sportFilter)) {
      state.sportFilter = "all";
    }

    els.chips.innerHTML = [
      `<button type="button" class="sp-chip ${state.sportFilter === "all" ? "active" : ""}" data-sport="all">All (${state.items.length})</button>`,
      ...sorted.map(([sport, cnt]) => {
        const label = sport.replace(/\b\w/g, c => c.toUpperCase());
        return `<button type="button" class="sp-chip ${state.sportFilter === sport ? "active" : ""}" data-sport="${esc(sport)}">${esc(label)} (${cnt})</button>`;
      })
    ].join("");
  }

  function getFilteredItems() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.items.filter(item => {
      if (state.sportFilter !== "all" && item.sport !== state.sportFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.league.toLowerCase().includes(q) ||
        item.sport.toLowerCase().includes(q)
      );
    });
  }

  function renderCrest(src, name) {
    const ini = initials(name);
    if (!src) return `<div class="sp-crest">${ini}</div>`;
    return `<div class="sp-crest"><img src="${esc(src)}" alt="${esc(name)}" loading="lazy" onerror="this.parentElement.textContent='${ini}'"></div>`;
  }

  function renderCards() {
    const filtered = getFilteredItems();

    if (!filtered.length) {
      els.list.innerHTML = `<div class="sp-empty">No matches found for this filter. Try another sport chip or tab.</div>`;
      return;
    }

    els.list.innerHTML = filtered.map((m, idx) => {
      const statusHtml = m.isReplay
        ? `<span class="sp-status-pill replay">REPLAY</span>`
        : m.live
          ? `<span class="sp-status-pill live"><span class="sp-dot"></span> LIVE${m.minute ? ` ${esc(m.minute)}'` : ""}</span>`
          : `<span class="sp-status-pill">${esc(m.provider === "trend8" ? formatKickoff(m.dateMs, true) : formatKickoff(m.kickoff, false))}</span>`;

      // Single-title event card (Trend8, Darts, AEW/UFC, etc.)
      if (!m.hasTwoTeams) {
        const srcCount = m.provider === "trend8" ? m.sources.length : m.channelCount;
        const footLeft = srcCount
          ? `${srcCount} ${m.provider === "trend8" ? "stream" : "ch"}${srcCount > 1 && m.provider === "trend8" ? "s" : ""}${m.watching ? ` · ${m.watching} watching` : ""}`
          : "HD Stream";

        return `
          <article class="sp-card" data-idx="${idx}">
            <div class="sp-card-top">
              <div class="sp-league-wrap">
                ${m.leagueBadge ? `<img class="sp-league-icon" src="${esc(m.leagueBadge)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
                <span class="sp-league-name">${esc(m.league)}</span>
              </div>
              ${statusHtml}
            </div>
            <div class="sp-event-title">${esc(m.title)}</div>
            <div class="sp-card-foot">
              <span>${esc(footLeft)}</span>
              <span class="sp-watch-cta">▶ Watch</span>
            </div>
          </article>
        `;
      }

      const scoreText = m.score ? esc(m.score) : "VS";
      const scoreClass = m.score ? "sp-score-box" : "sp-score-box vs";
      const infoText = m.channelCount
        ? `${m.channelCount} ch${m.watching ? ` · ${m.watching} watching` : ""}`
        : m.sport.toUpperCase();

      return `
        <article class="sp-card" data-idx="${idx}" data-match-id="${esc(m.id)}">
          <div class="sp-card-top">
            <div class="sp-league-wrap">
              ${m.leagueBadge ? `<img class="sp-league-icon" src="${esc(m.leagueBadge)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
              <span class="sp-league-name">${esc(m.league)}</span>
            </div>
            ${statusHtml}
          </div>
          <div class="sp-matchup">
            <div class="sp-team">
              ${renderCrest(m.homeBadge, m.home)}
              <span class="sp-team-name">${esc(m.home)}</span>
            </div>
            <div class="sp-center-score">
              <span class="${scoreClass}">${scoreText}</span>
            </div>
            <div class="sp-team">
              ${renderCrest(m.awayBadge, m.away)}
              <span class="sp-team-name">${esc(m.away)}</span>
            </div>
          </div>
          <div class="sp-card-foot">
            <span>${esc(infoText)}</span>
            <span class="sp-watch-cta">▶ Watch</span>
          </div>
        </article>
      `;
    }).join("");

    els.list.querySelectorAll(".sp-card").forEach(card => {
      card.addEventListener("click", () => {
        const match = filtered[Number(card.dataset.idx)];
        if (match) openSportsModal(match);
      });
    });
  }

  function renderMatchoraChannels(rawChannels, embedPath) {
    const channels = (Array.isArray(rawChannels) ? rawChannels : [])
      .filter(ch => !ch.dead)
      .sort((a, b) => {
        const playDiff = Number(Boolean(b.playing)) - Number(Boolean(a.playing));
        if (playDiff !== 0) return playDiff;
        return Number(b.watching || 0) - Number(a.watching || 0);
      });

    if (!channels.length) {
      els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Auto Best Channel</button>`;
      return;
    }

    const activeCh = state.currentModal?.activeCh || "";
    els.channelsGrid.innerHTML = [
      `<button type="button" class="sp-ch-btn ${!activeCh ? "active" : ""}" data-ch="">Auto Select</button>`,
      ...channels.map(ch => `
        <button type="button" class="sp-ch-btn ${activeCh === String(ch.id) ? "active" : ""}" data-ch="${esc(ch.id)}">
          ${ch.playing ? `<span class="sp-ch-online" title="Active stream"></span>` : ""}
          <span>${esc(ch.country || "📺")} ${esc(ch.name || "Channel")}</span>
          ${ch.quality ? `<span class="sp-ch-q">${esc(ch.quality)}</span>` : ""}
          ${ch.lang && ch.lang !== "Other" ? `<span style="opacity:0.7;">· ${esc(ch.lang)}</span>` : ""}
        </button>
      `)
    ].join("");

    els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        const chId = btn.dataset.ch;
        state.currentModal.activeCh = chId || null;
        const host = els.mirrorSelect.value || state.activeHost;
        const nextUrl = chId
          ? `${host}${embedPath}?ch=${encodeURIComponent(chId)}`
          : `${host}${embedPath}`;
        state.currentModal.currentUrl = nextUrl;
        els.iframe.src = nextUrl;
      });
    });
  }

  async function openSportsModal(match) {
    els.modal.classList.add("open");
    document.body.style.overflow = "hidden";

    els.modalLeague.textContent = match.league || "Live Sports";
    els.modalTitle.textContent = match.title;
    els.modalBadge.style.display = match.live ? "inline-flex" : "none";

    // Server 2 (Trend8)
    if (match.provider === "trend8") {
      els.mirrorSelect.style.display = "none";
      els.channelsHeading.textContent = "Available Sources (Server 2)";
      const baseWatchUrl = match.watchUrl;
      state.currentModal = { provider: "trend8", match, currentUrl: baseWatchUrl };
      els.iframe.src = baseWatchUrl;

      const sources = match.sources || [];
      if (!sources.length) {
        els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Stream</button>`;
        return;
      }

      els.channelsGrid.innerHTML = sources.map((s, i) => `
        <button type="button" class="sp-ch-btn ${i === 0 ? "active" : ""}" data-src-idx="${i}">
          <span class="sp-ch-online"></span>
          <span>${esc(s.source || "Stream")} #${esc(s.streamNo || 1)}</span>
          ${s.hd ? `<span class="sp-ch-q">HD</span>` : ""}
          ${s.language ? `<span style="opacity:0.75;">· ${esc(s.language)}</span>` : ""}
        </button>
      `).join("");

      els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach(btn => {
        btn.addEventListener("click", () => {
          els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach(b => b.classList.remove("active"));
          btn.classList.add("active");
          const s = sources[Number(btn.dataset.srcIdx)];
          const sep = baseWatchUrl.includes("?") ? "&" : "?";
          const nextUrl = `${baseWatchUrl}${sep}source=${encodeURIComponent(s.source)}&stream=${encodeURIComponent(s.streamNo || 1)}`;
          state.currentModal.currentUrl = nextUrl;
          els.iframe.src = nextUrl;
        });
      });
      return;
    }

    // Server 1 (Matchora)
    const host = state.activeHost;
    populateMirrorSelect();
    els.mirrorSelect.style.display = "inline-block";
    els.mirrorSelect.value = host;
    els.channelsHeading.textContent = match.isReplay ? "Recorded Channels" : "Broadcast Channels (Server 1)";

    const embedPath = match.isReplay ? `/embed/replay/${match.id}` : `/embed/match/${match.id}`;
    const apiPath = match.isReplay ? `/api/v1/replays/${match.id}` : `/api/v1/events/${match.id}`;

    state.currentModal = {
      provider: match.provider,
      id: match.id,
      embedPath,
      activeCh: null,
      currentUrl: `${host}${embedPath}`
    };
    els.iframe.src = state.currentModal.currentUrl;

    // Render channels immediately if already included in the schedule payload
    if (match.channels && match.channels.length) {
      renderMatchoraChannels(match.channels, embedPath);
    } else {
      els.channelsGrid.innerHTML = `<span style="color:#8f99b3;font-size:12.5px;">Loading channels...</span>`;
    }

    // Refresh latest live status & channels in background
    try {
      const detail = await fetchMatchoraJson(apiPath);
      if (!state.currentModal || state.currentModal.id !== match.id) return;
      if (detail.home && detail.away) {
        els.modalTitle.textContent = `${detail.home} vs ${detail.away}${detail.score ? ` (${detail.score})` : ""}`;
      }
      if (Array.isArray(detail.channels) && detail.channels.length) {
        renderMatchoraChannels(detail.channels, embedPath);
      }
    } catch (_) {
      if (!match.channels || !match.channels.length) {
        els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Embed Active</button>`;
      }
    }
  }

  function closeSportsModal() {
    els.modal.classList.remove("open");
    els.iframe.src = "";
    state.currentModal = null;
    document.body.style.overflow = "";
  }

  function setActiveTabUI(btn) {
    els.tabs.querySelectorAll(".sp-tab").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
  }

  function scrollToSports() {
    els.section.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Event listeners
  els.tabs.addEventListener("click", e => {
    const btn = e.target.closest(".sp-tab");
    if (!btn) return;
    setActiveTabUI(btn);
    state.sportFilter = "all";
    loadTab(btn.dataset.spTab);
  });

  els.chips.addEventListener("click", e => {
    const chip = e.target.closest(".sp-chip");
    if (!chip) return;
    state.sportFilter = chip.dataset.sport;
    els.chips.querySelectorAll(".sp-chip").forEach(c => c.classList.remove("active"));
    chip.classList.add("active");
    renderCards();
  });

  els.search.addEventListener("input", e => {
    state.searchQuery = e.target.value;
    renderCards();
  });

  els.toggleView.addEventListener("click", () => {
    state.gridMode = !state.gridMode;
    els.list.classList.toggle("sp-grid-mode", state.gridMode);
    els.toggleView.classList.toggle("active", state.gridMode);
    els.toggleView.textContent = state.gridMode ? "Strip View" : "View All";
  });

  els.refreshBtn.addEventListener("click", () => loadTab(state.tab, false));
  els.scrollPrev.addEventListener("click", () => els.list.scrollBy({ left: -620, behavior: "smooth" }));
  els.scrollNext.addEventListener("click", () => els.list.scrollBy({ left: 620, behavior: "smooth" }));

  if (els.navBtn) els.navBtn.addEventListener("click", scrollToSports);
  if (els.mobileBtn) els.mobileBtn.addEventListener("click", scrollToSports);

  els.mirrorSelect.addEventListener("change", () => {
    const newHost = els.mirrorSelect.value;
    state.activeHost = newHost;
    if (state.currentModal && state.currentModal.provider !== "trend8") {
      const { embedPath, activeCh } = state.currentModal;
      const nextUrl = activeCh
        ? `${newHost}${embedPath}?ch=${encodeURIComponent(activeCh)}`
        : `${newHost}${embedPath}`;
      state.currentModal.currentUrl = nextUrl;
      els.iframe.src = nextUrl;
    }
  });

  els.reloadBtn.addEventListener("click", () => {
    if (!state.currentModal || !state.currentModal.currentUrl) return;
    els.iframe.src = "";
    setTimeout(() => {
      if (state.currentModal) els.iframe.src = state.currentModal.currentUrl;
    }, 120);
  });

  els.closeBtn.addEventListener("click", closeSportsModal);
  els.modal.addEventListener("click", e => {
    if (e.target === els.modal) closeSportsModal();
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && els.modal.classList.contains("open")) {
      closeSportsModal();
    }
  });

  setInterval(() => {
    if (document.visibilityState === "visible" && state.tab !== "matchora-replays") {
      loadTab(state.tab, true);
    }
  }, 60000);

  populateMirrorSelect();
  loadTab("matchora-live", false);
})();
