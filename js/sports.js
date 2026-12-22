(() => {
  "use strict";

  const API_ORIGIN = "https://sports4u.st";
  const DEFAULT_COUNTRY = "IN";

  const state = {
    tab: "live",
    sportFilter: "all",
    searchQuery: "",
    gridMode: false,
    items: [],
    currentModal: null // { id, slug, title, league, live, embedBase, serverIndex, totalServers, currentUrl }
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
    langSelect: document.getElementById("sp-lang-select"),
    shareBtn: document.getElementById("sp-share-stream"),
    reloadBtn: document.getElementById("sp-reload-stream"),
    closeBtn: document.getElementById("sp-modal-close"),
    iframe: document.getElementById("sp-iframe"),
    channelsHeading: document.getElementById("sp-channels-heading"),
    playerHint: document.getElementById("sp-player-hint"),
    channelsGrid: document.getElementById("sp-channels-grid")
  };

  if (!els.section || !els.list) return;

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

  function toMs(ts) {
    if (!ts) return 0;
    if (typeof ts === "string" && isNaN(Number(ts))) {
      const parsed = Date.parse(ts);
      return Number.isNaN(parsed) ? 0 : parsed;
    }
    const n = Number(ts);
    if (!n) return 0;
    return n < 1e12 ? n * 1000 : n;
  }

  function formatKickoff(ts) {
    const ms = toMs(ts);
    if (!ms) return "TBA";
    const d = new Date(ms);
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

  function absUrl(url) {
    if (!url || typeof url !== "string") return "";
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    if (url.startsWith("//")) return "https:" + url;
    return `${API_ORIGIN}${url.startsWith("/") ? "" : "/"}${url}`;
  }

  function buildEmbedUrl(embedBase, serverIdx = 0) {
    const params = new URLSearchParams();
    const lang = els.langSelect ? els.langSelect.value : "en";
    if (lang) params.set("lang", lang);
    if (DEFAULT_COUNTRY) params.set("country", DEFAULT_COUNTRY);
    params.set("server", String(serverIdx));
    return `${embedBase}?${params.toString()}`;
  }

  async function fetchJson(path, timeoutMs = 6500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${API_ORIGIN}${path}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  function mapEvent(ev, forceLive = false) {
    const comp = Array.isArray(ev.competitors) ? ev.competitors : [];
    const c0 = comp[0] || null;
    const c1 = comp[1] || null;

    const home = c0?.name || c0?.shortName || "";
    const away = c1?.name || c1?.shortName || "";
    const hasTwoTeams = Boolean(home && away);

    const slugOrId = String(ev.slug || ev.id || "");
    const title = ev.name || (hasTwoTeams ? `${home} vs ${away}` : "Live Match");

    const leagueObj = ev.league && typeof ev.league === "object" ? ev.league : null;
    const leagueName = leagueObj?.name || (typeof ev.league === "string" ? ev.league : "") || ev.sport || "Live Sports";
    const leagueBadge = absUrl(leagueObj?.logo || "");

    const statusObj = ev.status && typeof ev.status === "object" ? ev.status : {};
    const statusState = String(statusObj.state || ev.status || "").toLowerCase();
    const isLive = forceLive || ["in", "live", "in_play", "inprogress"].includes(statusState);

    const hasScore =
      c0?.score !== undefined && c0?.score !== null && c0?.score !== "" &&
      c1?.score !== undefined && c1?.score !== null && c1?.score !== "";
    const score = hasScore ? `${c0.score} - ${c1.score}` : "";

    return {
      id: slugOrId,
      slug: slugOrId,
      home,
      away,
      hasTwoTeams,
      title,
      sport: String(ev.sport || "sports").toLowerCase(),
      league: leagueName,
      homeBadge: absUrl(c0?.logo || ""),
      awayBadge: absUrl(c1?.logo || ""),
      leagueBadge,
      kickoffMs: toMs(ev.start || 0),
      live: isLive,
      minute: statusObj.clock || statusObj.detail || "",
      score,
      embedBase: `${API_ORIGIN}/api/embed/event/${encodeURIComponent(slugOrId)}`
    };
  }

  function showSkeletons() {
    els.list.innerHTML = Array(5).fill('<div class="sp-skeleton"></div>').join("");
  }

  async function loadTab(tab, silent = false) {
    state.tab = tab;
    if (!silent) {
      els.counter.textContent = "Loading...";
      showSkeletons();
    }

    try {
      let path = "/api/events/live?view=list";
      if (tab === "today") {
        const now = new Date();
        const pad = (n) => (n < 10 ? "0" : "") + n;
        const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
        path = `/api/events?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(tz)}&limit=500&view=list`;
      }

      const payload = await fetchJson(path);
      const raw = Array.isArray(payload) ? payload : (payload.data || payload.events || []);

      if (tab === "live" && raw.length === 0 && !silent) {
        const todayBtn = els.tabs.querySelector('[data-sp-tab="today"]');
        if (todayBtn) setActiveTabUI(todayBtn);
        return loadTab("today", false);
      }

      state.items = raw
        .map((ev) => mapEvent(ev, tab === "live"))
        .sort((a, b) => {
          if (a.live !== b.live) return a.live ? -1 : 1;
          return a.kickoffMs - b.kickoffMs;
        });

      updateCounter();
      buildSportChips();
      renderCards();
    } catch (err) {
      console.error("[Flixivo Sports] Feed error:", err);
      if (!silent) {
        els.counter.textContent = "Feed busy";
        els.list.innerHTML = `<div class="sp-empty">Could not load matches right now. Click <strong>Refresh</strong> to try again.</div>`;
      }
    }
  }

  function updateCounter() {
    const liveCount = state.items.filter((i) => i.live).length;
    if (liveCount > 0) {
      els.counter.textContent = `${liveCount} Live Now`;
    } else {
      els.counter.textContent = `${state.items.length} Matches Today`;
    }
  }

  function buildSportChips() {
    const counts = new Map();
    state.items.forEach((item) => {
      const key = item.sport || "other";
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const priority = ["cricket", "soccer", "football", "basketball", "hockey", "volleyball", "tennis", "fighting"];
    const sorted = [...counts.entries()]
      .sort((a, b) => {
        const pa = priority.indexOf(a[0]);
        const pb = priority.indexOf(b[0]);
        if (pa !== -1 || pb !== -1) return (pa === -1 ? 99 : pa) - (pb === -1 ? 99 : pb);
        return b[1] - a[1];
      })
      .slice(0, 8);

    if (state.sportFilter !== "all" && !counts.has(state.sportFilter)) {
      state.sportFilter = "all";
    }

    els.chips.innerHTML = [
      `<button type="button" class="sp-chip ${state.sportFilter === "all" ? "active" : ""}" data-sport="all">All (${state.items.length})</button>`,
      ...sorted.map(([sport, cnt]) => {
        const label = sport.replace(/\b\w/g, (c) => c.toUpperCase());
        return `<button type="button" class="sp-chip ${state.sportFilter === sport ? "active" : ""}" data-sport="${esc(sport)}">${esc(label)} (${cnt})</button>`;
      })
    ].join("");
  }

  function getFilteredItems() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.items.filter((item) => {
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
      els.list.innerHTML = `<div class="sp-empty">No matches match your current filter.</div>`;
      return;
    }

    els.list.innerHTML = filtered
      .map((m, idx) => {
        const liveLabel = m.minute ? `LIVE · ${esc(m.minute)}` : "LIVE";
        const statusHtml = m.live
          ? `<span class="sp-status-pill live"><span class="sp-dot"></span> ${liveLabel}</span>`
          : `<span class="sp-status-pill">${esc(formatKickoff(m.kickoffMs))}</span>`;

        if (!m.hasTwoTeams) {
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
                <span>${esc(m.sport.toUpperCase())}</span>
                <span class="sp-watch-cta">▶ Watch</span>
              </div>
            </article>
          `;
        }

        const scoreText = m.score ? esc(m.score) : "VS";
        const scoreClass = m.score ? "sp-score-box" : "sp-score-box vs";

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
              <span>${esc(m.sport.toUpperCase())}</span>
              <span class="sp-watch-cta">▶ Watch</span>
            </div>
          </article>
        `;
      })
      .join("");

    els.list.querySelectorAll(".sp-card").forEach((card) => {
      card.addEventListener("click", () => {
        const match = filtered[Number(card.dataset.idx)];
        if (match) openSportsModal(match);
      });
    });
  }

  function renderServerButtons(total, activeIdx, activeLabel = "") {
    const count = Math.max(1, Math.min(Number(total) || 3, 12));
    els.channelsGrid.innerHTML = Array.from({ length: count }, (_, idx) => {
      const isActive = idx === activeIdx;
      const label = isActive && activeLabel ? activeLabel : `Server ${idx + 1}`;
      return `
        <button type="button" class="sp-ch-btn ${isActive ? "active" : ""}" data-srv="${idx}">
          ${isActive ? `<span class="sp-ch-online"></span>` : ""}
          <span>${esc(label)}</span>
        </button>
      `;
    }).join("");

    els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!state.currentModal) return;
        const srvIdx = Number(btn.dataset.srv);
        const nextUrl = buildEmbedUrl(state.currentModal.embedBase, srvIdx);
        state.currentModal.serverIndex = srvIdx;
        state.currentModal.currentUrl = nextUrl;
        if (els.playerHint) els.playerHint.textContent = `Switching to Server ${srvIdx + 1}...`;
        els.iframe.src = nextUrl;
        renderServerButtons(state.currentModal.totalServers, srvIdx);
      });
    });
  }

  function openSportsModal(match) {
    els.modal.classList.add("open");
    document.body.style.overflow = "hidden";

    // Enforce required iframe rules: no sandbox, strict-origin-when-cross-origin, autoplay/fullscreen/pip
    els.iframe.removeAttribute("sandbox");
    els.iframe.referrerPolicy = "strict-origin-when-cross-origin";
    els.iframe.allow = "autoplay; fullscreen; picture-in-picture";
    els.iframe.allowFullscreen = true;

    els.modalLeague.textContent = match.league || "Live Sports";
    els.modalTitle.textContent = match.title;
    els.modalBadge.style.display = match.live ? "inline-flex" : "none";
    els.channelsHeading.textContent = "Switch Server";
    if (els.playerHint) els.playerHint.textContent = "Loading live stream...";

    const startUrl = buildEmbedUrl(match.embedBase, 0);
    state.currentModal = {
      id: match.id,
      slug: match.slug,
      title: match.title,
      embedBase: match.embedBase,
      serverIndex: 0,
      totalServers: 3,
      currentUrl: startUrl
    };

    if (location.pathname.startsWith("/sports") || location.pathname.startsWith("/live/")) {
      history.replaceState(null, "", `/live/${encodeURIComponent(match.slug)}`);
    }

    els.iframe.src = startUrl;
    renderServerButtons(3, 0);
  }

  function closeSportsModal() {
    els.modal.classList.remove("open");
    els.iframe.src = "";
    state.currentModal = null;
    document.body.style.overflow = "";
    if (location.pathname.startsWith("/live/")) {
      history.replaceState(null, "", "/sports");
    }
  }

  function setActiveTabUI(btn) {
    els.tabs.querySelectorAll(".sp-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }

  function scrollToSports() {
    els.section.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Listen to player status updates via postMessage
  window.addEventListener("message", (e) => {
    if (e.data?.source !== "sports4u-embed") return;
    if (!state.currentModal) return;

    if (e.data.type === "playing") {
      const total = Number(e.data.total) || state.currentModal.totalServers || 3;
      const activeIdx = Math.max(0, (Number(e.data.stream) || 1) - 1);
      state.currentModal.totalServers = total;
      state.currentModal.serverIndex = activeIdx;
      if (els.playerHint) {
        els.playerHint.textContent = `Playing · ${e.data.server || `Server ${activeIdx + 1}`} (${activeIdx + 1}/${total})`;
      }
      renderServerButtons(total, activeIdx, e.data.server || "");
    } else if (e.data.type === "error" && els.playerHint) {
      els.playerHint.textContent = "Stream busy — try another server below.";
    }
  });

  // Event listeners
  els.tabs.addEventListener("click", (e) => {
    const btn = e.target.closest(".sp-tab");
    if (!btn) return;
    setActiveTabUI(btn);
    state.sportFilter = "all";
    loadTab(btn.dataset.spTab);
  });

  els.chips.addEventListener("click", (e) => {
    const chip = e.target.closest(".sp-chip");
    if (!chip) return;
    state.sportFilter = chip.dataset.sport;
    els.chips.querySelectorAll(".sp-chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    renderCards();
  });

  els.search.addEventListener("input", (e) => {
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

  if (els.langSelect) {
    els.langSelect.addEventListener("change", () => {
      if (!state.currentModal) return;
      const nextUrl = buildEmbedUrl(state.currentModal.embedBase, state.currentModal.serverIndex);
      state.currentModal.currentUrl = nextUrl;
      els.iframe.src = nextUrl;
    });
  }

  if (els.shareBtn) {
    els.shareBtn.addEventListener("click", async () => {
      if (!state.currentModal) return;
      const shareUrl = `${location.origin}/live/${encodeURIComponent(state.currentModal.slug)}`;
      try {
        if (navigator.share) {
          await navigator.share({ title: `${state.currentModal.title} — Flixivo`, url: shareUrl });
          return;
        }
        await navigator.clipboard.writeText(shareUrl);
        const orig = els.shareBtn.textContent;
        els.shareBtn.textContent = "Copied!";
        setTimeout(() => { els.shareBtn.textContent = orig; }, 1800);
      } catch (_) {
        prompt("Copy match link:", shareUrl);
      }
    });
  }

  els.reloadBtn.addEventListener("click", () => {
    if (!state.currentModal || !state.currentModal.currentUrl) return;
    els.iframe.src = "";
    setTimeout(() => {
      if (state.currentModal) els.iframe.src = state.currentModal.currentUrl;
    }, 120);
  });

  els.closeBtn.addEventListener("click", closeSportsModal);
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) closeSportsModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && els.modal.classList.contains("open")) {
      closeSportsModal();
    }
  });

  // Auto-refresh live scores every 45s
  setInterval(() => {
    if (document.visibilityState === "visible") {
      loadTab(state.tab, true);
    }
  }, 45000);

  // Boot & support direct /live/<slug> links
  loadTab("live", false).then(() => {
    const direct = location.pathname.match(/^\/live\/([^/]+)/);
    if (!direct) return;
    const slug = decodeURIComponent(direct[1]);
    const found = state.items.find((m) => m.slug === slug);
    openSportsModal(
      found || {
        id: slug,
        slug,
        title: slug.replace(/-\d{4}-\d{2}-\d{2}$/, "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
        league: "Live Sports",
        live: true,
        embedBase: `${API_ORIGIN}/api/embed/event/${encodeURIComponent(slug)}`
      }
    );
  });
})();
