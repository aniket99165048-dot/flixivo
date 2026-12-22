(() => {
  "use strict";

  const MATCHORA_HOSTS = [
    "https://matchora.st",
    "https://matchora.pro",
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
    activeHost: null,
    hostPromise: null,
    tab: "matchora-live",
    sportFilter: "all",
    searchQuery: "",
    gridMode: false,
    items: [],
    currentModal: null // { provider, id, embedPath, activeCh, match }
  };

  // DOM refs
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
    const parts = String(name || "?").trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }

  function formatTime(ts, isMs = false) {
    if (!ts) return "TBA";
    const d = new Date(isMs ? Number(ts) : Number(ts) * 1000);
    if (Number.isNaN(d.getTime())) return "TBA";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function extractList(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];
    return payload.events || payload.matches || payload.replays || payload.items || payload.data || [];
  }

  // Rewrite blocked badge domains (e.g., matchora.st -> active working mirror)
  function rewriteMirrorUrl(url) {
    if (!url || !state.activeHost) return url || "";
    try {
      const u = new URL(url);
      const isMatchora = MATCHORA_HOSTS.some(h => new URL(h).host === u.host);
      if (isMatchora) {
        return `${state.activeHost}${u.pathname}${u.search}`;
      }
      return url;
    } catch {
      return url;
    }
  }

  // Parallel priority mirror probe (same fast strategy as Matchora's failover script)
  function resolveMatchoraHost() {
    if (state.activeHost) return Promise.resolve(state.activeHost);
    if (state.hostPromise) return state.hostPromise;

    state.hostPromise = new Promise(resolve => {
      const ok = new Array(MATCHORA_HOSTS.length);
      let done = false;
      const last = MATCHORA_HOSTS.length - 1;

      const finish = host => {
        if (done) return;
        done = true;
        state.activeHost = host;
        populateMirrorSelect();
        resolve(host);
      };

      const pick = () => {
        for (let i = 0; i < last; i++) {
          if (ok[i] === true) return finish(MATCHORA_HOSTS[i]);
          if (ok[i] === undefined) return;
        }
        finish(MATCHORA_HOSTS[last]);
      };

      const mark = (idx, val) => {
        if (ok[idx] === undefined) {
          ok[idx] = val;
          pick();
        }
      };

      MATCHORA_HOSTS.slice(0, last).forEach((host, idx) => {
        const timer = setTimeout(() => mark(idx, false), 4000);
        fetch(`${host}/front-health`, { mode: "no-cors", cache: "no-store" })
          .then(() => { clearTimeout(timer); mark(idx, true); })
          .catch(() => { clearTimeout(timer); mark(idx, false); });
      });
    });

    return state.hostPromise;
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

  // Fetch data for active tab
  async function loadTab(tab, silent = false) {
    state.tab = tab;
    if (!silent) showSkeletons();

    try {
      if (tab === "trend8-live" || tab === "trend8-today") {
        const endpoint = tab === "trend8-live" ? "/matches/live" : "/matches/all-today";
        const res = await fetch(`${TREND8_API}${endpoint}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = extractList(await res.json());
        state.items = raw.map(m => ({
          provider: "trend8",
          id: String(m.id),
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
        const host = await resolveMatchoraHost();
        let endpoint = "/api/v1/live";
        if (tab === "matchora-today") endpoint = "/api/v1/schedule?watchable=1";
        if (tab === "matchora-replays") endpoint = "/api/v1/replays";

        const res = await fetch(`${host}${endpoint}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = extractList(await res.json());
        const isReplay = tab === "matchora-replays";

        state.items = raw.map(m => ({
          provider: isReplay ? "matchora-replay" : "matchora",
          id: String(m.id),
          home: m.home || "",
          away: m.away || "",
          title: m.home && m.away ? `${m.home} vs ${m.away}` : (m.title || "Match"),
          sport: (m.sport || "Sports").toLowerCase(),
          league: m.league || m.sport || "Live Sports",
          homeBadge: rewriteMirrorUrl(m.home_badge),
          awayBadge: rewriteMirrorUrl(m.away_badge),
          leagueBadge: rewriteMirrorUrl(m.league_badge),
          kickoff: Number(m.kickoff || 0),
          live: Boolean(m.live),
          minute: m.minute,
          score: m.score,
          channelCount: Number(m.channel_count || (Array.isArray(m.channels) ? m.channels.length : 0)),
          watching: Number(m.watching || 0),
          isReplay,
          raw: m
        }));

        // If Live Now is empty, automatically fall back to Today's Matches on first load
        if (tab === "matchora-live" && state.items.length === 0 && !silent) {
          const todayBtn = els.tabs.querySelector('[data-sp-tab="matchora-today"]');
          if (todayBtn) {
            setActiveTabUI(todayBtn);
            return loadTab("matchora-today", false);
          }
        }
      }

      updateCounter();
      buildSportChips();
      renderCards();
    } catch (err) {
      console.error("[Flixivo Sports] Load error:", err);
      if (!silent) {
        els.counter.textContent = "Feed busy";
        els.list.innerHTML = `<div class="sp-empty">Could not load this server right now. Try switching to <strong>Server 2</strong> or click Refresh.</div>`;
      }
    }
  }

  function updateCounter() {
    const liveCount = state.items.filter(i => i.live).length;
    if (state.tab === "matchora-replays") {
      els.counter.textContent = `${state.items.length} Replays`;
    } else if (liveCount > 0) {
      els.counter.textContent = `${liveCount} Live · ${state.items.length} Total`;
    } else {
      els.counter.textContent = `${state.items.length} Matches`;
    }
  }

  function buildSportChips() {
    const counts = new Map();
    state.items.forEach(item => {
      const key = item.sport || "other";
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    if (state.sportFilter !== "all" && !counts.has(state.sportFilter)) {
      state.sportFilter = "all";
    }

    els.chips.innerHTML = [
      `<button type="button" class="sp-chip ${state.sportFilter === "all" ? "active" : ""}" data-sport="all">All (${state.items.length})</button>`,
      ...sorted.map(([sport, cnt]) => {
        const label = sport.charAt(0).toUpperCase() + sport.slice(1);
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
    if (!src) return `<div class="sp-crest">${esc(initials(name))}</div>`;
    return `<div class="sp-crest"><img src="${esc(src)}" alt="${esc(name)}" loading="lazy" onerror="this.parentElement.textContent='${esc(initials(name))}'"></div>`;
  }

  function renderCards() {
    const filtered = getFilteredItems();

    if (!filtered.length) {
      els.list.innerHTML = `<div class="sp-empty">No matches match your current filter. Try another tab or clear the search box.</div>`;
      return;
    }

    els.list.innerHTML = filtered.map((m, idx) => {
      const statusHtml = m.isReplay
        ? `<span class="sp-status-pill replay">REPLAY</span>`
        : m.live
          ? `<span class="sp-status-pill live"><span class="sp-dot"></span> LIVE${m.minute ? ` ${esc(m.minute)}'` : ""}</span>`
          : `<span class="sp-status-pill">${esc(m.provider === "trend8" ? formatTime(m.dateMs, true) : formatTime(m.kickoff, false))}</span>`;

      if (m.provider === "trend8" || (!m.home && !m.away)) {
        const srcCount = m.sources ? m.sources.length : m.channelCount;
        return `
          <article class="sp-card" data-idx="${idx}">
            <div class="sp-card-top">
              <div class="sp-league-wrap">
                <span class="sp-league-name">${esc(m.league)}</span>
              </div>
              ${statusHtml}
            </div>
            <div class="sp-event-title">${esc(m.title)}</div>
            <div class="sp-card-foot">
              <span>${srcCount ? `${srcCount} stream${srcCount > 1 ? "s" : ""}` : "HD Stream"}</span>
              <span class="sp-watch-cta">▶ Watch</span>
            </div>
          </article>
        `;
      }

      const scoreText = m.score ? esc(m.score) : "VS";
      const scoreClass = m.score ? "sp-score-box" : "sp-score-box vs";
      const infoText = m.channelCount
        ? `${m.channelCount} ch${m.watching ? ` · ${m.watching} watching` : ""}`
        : (m.sport ? m.sport.toUpperCase() : "HD");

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

  // Open Modal & Load Stream
  async function openSportsModal(match) {
    els.modal.classList.add("open");
    document.body.style.overflow = "hidden";

    els.modalLeague.textContent = match.league || "Live Sports";
    els.modalTitle.textContent = match.title;
    els.modalBadge.style.display = match.live ? "inline-flex" : "none";
    els.channelsGrid.innerHTML = `<span style="color:#8f99b3;font-size:12.5px;">Loading channels...</span>`;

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

    // Matchora Live / Schedule / Replay
    const host = await resolveMatchoraHost();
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

    try {
      const res = await fetch(`${host}${apiPath}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const detail = await res.json();

      if (detail.home && detail.away) {
        els.modalTitle.textContent = `${detail.home} vs ${detail.away}${detail.score ? ` (${detail.score})` : ""}`;
      }

      const rawChannels = Array.isArray(detail.channels) ? detail.channels : [];
      const channels = rawChannels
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

      els.channelsGrid.innerHTML = [
        `<button type="button" class="sp-ch-btn active" data-ch="">Auto Select</button>`,
        ...channels.map(ch => `
          <button type="button" class="sp-ch-btn" data-ch="${esc(ch.id)}">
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
          const activeHost = els.mirrorSelect.value || state.activeHost;
          const nextUrl = chId
            ? `${activeHost}${embedPath}?ch=${encodeURIComponent(chId)}`
            : `${activeHost}${embedPath}`;
          state.currentModal.currentUrl = nextUrl;
          els.iframe.src = nextUrl;
        });
      });
    } catch (err) {
      console.error("[Flixivo Sports] Event detail error:", err);
      els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Embed Active</button>`;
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

  // Event Listeners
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

  els.scrollPrev.addEventListener("click", () => {
    els.list.scrollBy({ left: -620, behavior: "smooth" });
  });
  els.scrollNext.addEventListener("click", () => {
    els.list.scrollBy({ left: 620, behavior: "smooth" });
  });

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

  // Auto-refresh every 60s (matches Trend8 cache window and keeps Matchora scores fresh)
  setInterval(() => {
    if (document.visibilityState === "visible" && state.tab !== "matchora-replays") {
      loadTab(state.tab, true);
    }
  }, 60000);

  // Boot
  loadTab("matchora-live", false);
})();
