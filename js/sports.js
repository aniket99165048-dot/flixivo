(() => {
  "use strict";

  const S1_HOSTS = [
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
  const S2_HOSTS = [
    "https://trendy448.st",
    "https://streamed.pk",
    "https://streamed.st"
  ];

  const CACHE_PREFIX = "fx_sp_fast_v18:";
  const LIVE_TTL_MS = 90 * 1000;       // 90s instant cache for live tabs
  const SCHED_TTL_MS = 10 * 60 * 1000; // 10m instant cache for 7-day calendar & replays
  const memCache = new Map();

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function toYmd(dateObj) {
    return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
  }

  function getNext7Days() {
    const days = [];
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    for (let i = 0; i < 7; i++) {
      const d = new Date(base.getTime() + i * 86400000);
      const ymd = toYmd(d);
      const dow = i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString([], { weekday: "short" });
      const label = d.toLocaleDateString([], { month: "short", day: "numeric" });
      days.push({ ymd, dow, label, index: i });
    }
    return days;
  }

  const CALENDAR_DAYS = getNext7Days();
  const TODAY_YMD = CALENDAR_DAYS[0].ymd;

  const state = {
    activeS1Host: S1_HOSTS[0],
    activeS2Host: S2_HOSTS[0],
    tab: "s1-live",
    selectedDate: TODAY_YMD,
    sportFilter: "all",
    searchQuery: "",
    gridMode: false,
    items: [],
    currentModal: null,
    requestSeq: 0
  };

  const els = {
    section: document.getElementById("sports-section"),
    list: document.getElementById("sp-list"),
    counter: document.getElementById("sp-live-counter"),
    tabs: document.getElementById("sp-tabs"),
    calendar: document.getElementById("sp-calendar"),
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

  function extractList(payload) {
    if (Array.isArray(payload)) return payload;
    if (!payload || typeof payload !== "object") return [];
    return (
      payload.events ||
      payload.matches ||
      payload.replays ||
      payload.items ||
      payload.data ||
      []
    );
  }

  function rewriteS1Url(url) {
    if (!url || !state.activeS1Host) return url || "";
    try {
      const u = new URL(url);
      const isKnown = S1_HOSTS.some((h) => new URL(h).host === u.host);
      return isKnown ? `${state.activeS1Host}${u.pathname}${u.search}` : url;
    } catch {
      return url;
    }
  }

  function readCache(key, allowStale = false) {
    const now = Date.now();
    const mem = memCache.get(key);
    if (mem && (allowStale || now - mem.ts < mem.ttl)) {
      return mem.items;
    }
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.items)) return null;
      if (allowStale || now - parsed.ts < parsed.ttl) {
        memCache.set(key, parsed);
        return parsed.items;
      }
    } catch (_) {}
    return null;
  }

  function writeCache(key, items, ttl) {
    if (!Array.isArray(items) || !items.length) return;
    const entry = { ts: Date.now(), ttl, items };
    memCache.set(key, entry);
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
    } catch (_) {}
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 4500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      return { data: JSON.parse(text), hostHeader: res.headers.get("X-Sports-Host") || "" };
    } finally {
      clearTimeout(timer);
    }
  }

  function raceAll(promises) {
    if (typeof Promise.any === "function") {
      return Promise.any(promises);
    }
    return new Promise((resolve, reject) => {
      let failed = 0;
      const total = promises.length;
      if (!total) return reject(new Error("Empty race"));
      promises.forEach((p) => {
        Promise.resolve(p).then(resolve, () => {
          failed += 1;
          if (failed === total) reject(new Error("All failed"));
        });
      });
    });
  }

  // Parallel race: direct top mirrors + Vercel parallel proxy race at the SAME time -> sub-second loads
  async function fetchS1Json(path) {
    const ordered = [state.activeS1Host, ...S1_HOSTS.filter((h) => h !== state.activeS1Host)];
    const fastDirect = ordered.slice(0, 4).map((host) =>
      fetchJsonWithTimeout(`${host}${path}`, 4000).then(({ data }) => ({ host, data }))
    );
    const proxyCall = fetchJsonWithTimeout(`/api/sports?s=1&path=${encodeURIComponent(path)}`, 5500)
      .then(({ data, hostHeader }) => ({
        host: S1_HOSTS.includes(hostHeader) ? hostHeader : state.activeS1Host,
        data
      }));

    try {
      const winner = await raceAll([...fastDirect, proxyCall]);
      if (winner.host && S1_HOSTS.includes(winner.host)) {
        state.activeS1Host = winner.host;
        populateMirrorSelect();
      }
      return winner.data;
    } catch (_) {
      // Second wave: remaining backup mirrors in parallel
      const secondWave = ordered.slice(4).map((host) =>
        fetchJsonWithTimeout(`${host}${path}`, 4200).then(({ data }) => ({ host, data }))
      );
      const winner = await raceAll(secondWave);
      state.activeS1Host = winner.host;
      populateMirrorSelect();
      return winner.data;
    }
  }

  // Parallel race across Server 2 mirrors (trendy448 + streamed.pk + proxy)
  async function fetchS2Json(apiPath) {
    const fullPath = apiPath.startsWith("/api/") ? apiPath : `/api${apiPath}`;
    const ordered = [state.activeS2Host, ...S2_HOSTS.filter((h) => h !== state.activeS2Host)];
    const directCalls = ordered.map((host) =>
      fetchJsonWithTimeout(`${host}${fullPath}`, 4000).then(({ data }) => ({ host, data }))
    );
    const proxyCall = fetchJsonWithTimeout(`/api/sports?s=2&path=${encodeURIComponent(fullPath)}`, 5500)
      .then(({ data, hostHeader }) => ({
        host: S2_HOSTS.includes(hostHeader) ? hostHeader : state.activeS2Host,
        data
      }));

    const winner = await raceAll([...directCalls, proxyCall]);
    if (winner.host && S2_HOSTS.includes(winner.host)) {
      state.activeS2Host = winner.host;
    }
    return winner.data;
  }

  function populateMirrorSelect() {
    if (!els.mirrorSelect) return;
    els.mirrorSelect.innerHTML = S1_HOSTS.map((h, i) => {
      return `<option value="${esc(h)}" ${h === state.activeS1Host ? "selected" : ""}>Backup ${i + 1}</option>`;
    }).join("");
  }

  function renderCalendarStrip() {
    if (!els.calendar) return;
    const isDayMode = state.tab === "s1-day";
    els.calendar.innerHTML = CALENDAR_DAYS.map((d) => {
      const isActive = isDayMode && state.selectedDate === d.ymd;
      return `
        <button type="button" class="sp-cal-day ${isActive ? "active" : ""}" data-ymd="${esc(d.ymd)}">
          <span class="sp-cal-dow">${esc(d.dow)}</span>
          <span class="sp-cal-date">${esc(d.label)}</span>
        </button>
      `;
    }).join("");
  }

  function showSkeletons() {
    els.list.innerHTML = Array(5).fill('<div class="sp-skeleton"></div>').join("");
  }

  function mapS1Event(m, isReplay = false) {
    const channels = Array.isArray(m.channels) ? m.channels : [];
    const hasTwoTeams = Boolean(m.home && m.away);
    return {
      provider: isReplay ? "s1-replay" : "s1",
      id: String(m.id),
      home: m.home || "",
      away: m.away || "",
      hasTwoTeams,
      title: hasTwoTeams ? `${m.home} vs ${m.away}` : (m.home || m.title || "Live Event"),
      sport: (m.sport || "sports").toLowerCase(),
      league: m.league || m.sport || "Live Sports",
      homeBadge: rewriteS1Url(m.home_badge),
      awayBadge: rewriteS1Url(m.away_badge),
      leagueBadge: rewriteS1Url(m.league_badge),
      kickoffMs: toMs(m.kickoff || 0),
      live: Boolean(m.live) || String(m.status || "").toUpperCase() === "LIVE",
      minute: m.minute || "",
      score: m.score || "",
      channelCount: Number(m.channel_count || channels.length || 0),
      channels,
      watching: Number(m.watching || 0),
      isReplay
    };
  }

  function mapS2Event(m, isLiveOnly = false) {
    const teams = m.teams && typeof m.teams === "object" ? m.teams : null;
    const home = teams?.home?.name || "";
    const away = teams?.away?.name || "";
    const hasTwoTeams = Boolean(home && away);
    const kickoffMs = toMs(m.date || 0);
    const badgeUrl = (b) => {
      if (!b) return "";
      if (String(b).startsWith("http")) return b;
      return `${state.activeS2Host}/api/images/badge/${encodeURIComponent(b)}.webp`;
    };

    return {
      provider: "s2",
      id: String(m.id),
      home,
      away,
      hasTwoTeams,
      title: m.title || (hasTwoTeams ? `${home} vs ${away}` : "Live Event"),
      sport: (m.category || "sports").toLowerCase(),
      league: (m.league || m.category || "Sports").toUpperCase(),
      homeBadge: badgeUrl(teams?.home?.badge),
      awayBadge: badgeUrl(teams?.away?.badge),
      leagueBadge: "",
      kickoffMs,
      live: isLiveOnly || (kickoffMs > 0 && Date.now() >= kickoffMs && Date.now() - kickoffMs < 4 * 3600 * 1000),
      minute: "",
      score: "",
      sources: Array.isArray(m.sources) ? m.sources : [],
      watchUrl: m.watch_url || m.embed_url || "",
      isReplay: false
    };
  }

  async function fetchTabItems(tab, dateYmd) {
    if (tab === "s2-live" || tab === "s2-today") {
      let endpoint = tab === "s2-live" ? "/matches/live" : "/matches/all-today";
      let payload = await fetchS2Json(endpoint);
      let raw = extractList(payload);
      let isLiveOnly = tab === "s2-live";

      if (tab === "s2-live" && raw.length === 0) {
        payload = await fetchS2Json("/matches/all-today");
        raw = extractList(payload);
        isLiveOnly = false;
      }

      return raw
        .map((m) => mapS2Event(m, isLiveOnly))
        .sort((a, b) => {
          if (a.live !== b.live) return a.live ? -1 : 1;
          return a.kickoffMs - b.kickoffMs;
        });
    }

    const isReplay = tab === "replays";
    if (tab === "s1-day") {
      // Future dates may not have watchable streams yet — fetch full day schedule without watchable=1 if needed
      const isToday = dateYmd === TODAY_YMD;
      let raw = [];
      if (isToday) {
        try {
          raw = extractList(await fetchS1Json(`/api/v1/schedule?date=${encodeURIComponent(dateYmd)}&watchable=1`));
        } catch (_) {}
      }
      if (!raw.length) {
        raw = extractList(await fetchS1Json(`/api/v1/schedule?date=${encodeURIComponent(dateYmd)}`));
      }
      return raw
        .map((m) => mapS1Event(m, false))
        .sort((a, b) => {
          if (a.live !== b.live) return a.live ? -1 : 1;
          return a.kickoffMs - b.kickoffMs;
        });
    }

    const endpoint = isReplay ? "/api/v1/replays" : "/api/v1/live";
    let raw = extractList(await fetchS1Json(endpoint));

    return raw
      .map((m) => mapS1Event(m, isReplay))
      .sort((a, b) => {
        if (isReplay) return 0;
        if (a.live !== b.live) return a.live ? -1 : 1;
        if (a.live && b.live) return b.watching - a.watching;
        return a.kickoffMs - b.kickoffMs;
      });
  }

  async function loadTab(tab, silent = false) {
    const mySeq = ++state.requestSeq;
    state.tab = tab;
    renderCalendarStrip();

    const cacheKey = tab === "s1-day" ? `s1-day:${state.selectedDate}` : tab;
    const ttl = tab === "s1-live" || tab === "s2-live" ? LIVE_TTL_MS : SCHED_TTL_MS;

    // Instant paint from cache if available so switching tabs feels instantaneous
    const cached = readCache(cacheKey, false);
    if (cached && cached.length && !silent) {
      state.items = cached;
      updateCounter();
      buildSportChips();
      renderCards();
    } else if (!silent) {
      els.counter.textContent = "Loading...";
      showSkeletons();
    }

    try {
      let items = await fetchTabItems(tab, state.selectedDate);
      if (mySeq !== state.requestSeq) return; // Ignore stale response from older tab click

      // If Live Now is empty right now, seamlessly show Today's schedule (or Server 2 Today)
      if (tab === "s1-live" && items.length === 0 && !silent) {
        try {
          const todayItems = await fetchTabItems("s1-day", TODAY_YMD);
          if (mySeq !== state.requestSeq) return;
          if (todayItems.length) {
            const dayBtn = els.tabs.querySelector('[data-sp-tab="s1-day"]');
            if (dayBtn) setActiveTabUI(dayBtn);
            state.tab = "s1-day";
            state.selectedDate = TODAY_YMD;
            renderCalendarStrip();
            items = todayItems;
            writeCache(`s1-day:${TODAY_YMD}`, items, SCHED_TTL_MS);
          }
        } catch (_) {}
      }

      if (items.length) {
        writeCache(cacheKey, items, ttl);
      }
      state.items = items;
      updateCounter();
      buildSportChips();
      renderCards();
    } catch (_) {
      if (mySeq !== state.requestSeq) return; // Ignore stale error from older tab click

      // Silent cross-server fallback so user gets working matches instead of an error screen
      if (!silent) {
        if (tab === "s1-live" || (tab === "s1-day" && state.selectedDate === TODAY_YMD)) {
          try {
            const fallbackItems = await fetchTabItems("s2-today", TODAY_YMD);
            if (mySeq !== state.requestSeq) return;
            if (fallbackItems.length) {
              const s2Btn = els.tabs.querySelector('[data-sp-tab="s2-today"]');
              if (s2Btn) setActiveTabUI(s2Btn);
              state.tab = "s2-today";
              renderCalendarStrip();
              writeCache("s2-today", fallbackItems, SCHED_TTL_MS);
              state.items = fallbackItems;
              updateCounter();
              buildSportChips();
              renderCards();
              return;
            }
          } catch (_) {}
        } else if (tab === "s2-live" || tab === "s2-today") {
          try {
            const fallbackItems = await fetchTabItems("s1-live", TODAY_YMD);
            if (mySeq !== state.requestSeq) return;
            if (fallbackItems.length) {
              const s1Btn = els.tabs.querySelector('[data-sp-tab="s1-live"]');
              if (s1Btn) setActiveTabUI(s1Btn);
              state.tab = "s1-live";
              renderCalendarStrip();
              writeCache("s1-live", fallbackItems, LIVE_TTL_MS);
              state.items = fallbackItems;
              updateCounter();
              buildSportChips();
              renderCards();
              return;
            }
          } catch (_) {}
        }

        // Last resort: use stale cache if we ever loaded this tab before
        const stale = readCache(cacheKey, true);
        if (stale && stale.length) {
          state.items = stale;
          updateCounter();
          buildSportChips();
          renderCards();
          return;
        }

        // Clean empty state and reset stale chips
        state.items = [];
        updateCounter();
        buildSportChips();
        els.list.innerHTML = `<div class="sp-empty">No matches available for this date right now. Try <strong>Live Now</strong>, <strong>Today</strong>, or click <strong>Refresh</strong>.</div>`;
      }
    }
  }

  function updateCounter() {
    const liveCount = state.items.filter((i) => i.live).length;
    const activeDay = CALENDAR_DAYS.find((d) => d.ymd === state.selectedDate);
    if (state.tab === "replays") {
      els.counter.textContent = `${state.items.length} Replays`;
    } else if (state.tab === "s1-day") {
      const dayLabel = activeDay ? `${activeDay.dow} (${activeDay.label})` : state.selectedDate;
      els.counter.textContent = `${dayLabel} · ${state.items.length} Matches`;
    } else if (liveCount > 0) {
      els.counter.textContent = `${liveCount} Live · ${state.items.length} Total`;
    } else {
      els.counter.textContent = `${state.items.length} Matches`;
    }
  }

  function buildSportChips() {
    const counts = new Map();
    state.items.forEach((item) => {
      const key = item.sport || "other";
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const priority = ["cricket", "soccer", "football", "basketball", "ice hockey", "fighting", "baseball"];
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
        const label = sport.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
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
      els.list.innerHTML = `<div class="sp-empty">No matches scheduled for this filter. Try another day in the 7-day calendar or switch tabs.</div>`;
      return;
    }

    els.list.innerHTML = filtered
      .map((m, idx) => {
        const liveLabel = m.minute ? `LIVE · ${esc(m.minute)}'` : "LIVE";
        const statusHtml = m.isReplay
          ? `<span class="sp-status-pill replay">REPLAY</span>`
          : m.live
            ? `<span class="sp-status-pill live"><span class="sp-dot"></span> ${liveLabel}</span>`
            : `<span class="sp-status-pill">${esc(formatKickoff(m.kickoffMs))}</span>`;

        if (!m.hasTwoTeams) {
          const srcCount = m.provider === "s2" ? m.sources.length : m.channelCount;
          const footLeft = srcCount
            ? `${srcCount} stream${srcCount > 1 ? "s" : ""}${m.watching ? ` · ${m.watching} watching` : ""}`
            : m.sport.toUpperCase();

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
        const infoText = m.provider === "s2"
          ? `${(m.sources || []).length || 1} stream${(m.sources || []).length > 1 ? "s" : ""}`
          : m.channelCount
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
      })
      .join("");

    els.list.querySelectorAll(".sp-card").forEach((card) => {
      card.addEventListener("click", () => {
        const match = filtered[Number(card.dataset.idx)];
        if (match) openSportsModal(match);
      });
    });
  }

  function renderS1Channels(rawChannels, embedPath) {
    const channels = (Array.isArray(rawChannels) ? rawChannels : [])
      .filter((ch) => !ch.dead)
      .sort((a, b) => {
        const playDiff = Number(Boolean(b.playing)) - Number(Boolean(a.playing));
        if (playDiff !== 0) return playDiff;
        return Number(b.watching || 0) - Number(a.watching || 0);
      });

    if (!channels.length) {
      els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Auto Best Stream</button>`;
      return;
    }

    const activeCh = state.currentModal?.activeCh || "";
    els.channelsGrid.innerHTML = [
      `<button type="button" class="sp-ch-btn ${!activeCh ? "active" : ""}" data-ch="">Auto Select</button>`,
      ...channels.map(
        (ch, idx) => `
        <button type="button" class="sp-ch-btn ${activeCh === String(ch.id) ? "active" : ""}" data-ch="${esc(ch.id)}">
          ${ch.playing ? `<span class="sp-ch-online"></span>` : ""}
          <span>${esc(ch.country || "📺")} ${esc(ch.name || `Stream ${idx + 1}`)}</span>
          ${ch.quality ? `<span class="sp-ch-q">${esc(ch.quality)}</span>` : ""}
          ${ch.lang && ch.lang !== "Other" ? `<span style="opacity:0.7;">· ${esc(ch.lang)}</span>` : ""}
        </button>
      `
      )
    ].join("");

    els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const chId = btn.dataset.ch;
        state.currentModal.activeCh = chId || null;
        const host = els.mirrorSelect.value || state.activeS1Host;
        const nextUrl = chId
          ? `${host}${embedPath}?ch=${encodeURIComponent(chId)}`
          : `${host}${embedPath}`;
        state.currentModal.currentUrl = nextUrl;
        els.iframe.src = nextUrl;
      });
    });
  }

  async function resolveS2Streams(sources) {
    const resolved = [];
    const checks = (sources || []).slice(0, 6).map(async (s) => {
      if (!s || !s.source || !s.id) return;
      try {
        const list = await fetchS2Json(`/streams/${encodeURIComponent(s.source)}/${encodeURIComponent(s.id)}`);
        if (Array.isArray(list)) {
          list.forEach((st) => {
            if (st && st.embedUrl) {
              resolved.push({
                embedUrl: st.embedUrl,
                hd: Boolean(st.hd),
                language: st.language || "",
                streamNo: st.streamNo || 1
              });
            }
          });
        }
      } catch (_) {}
    });
    await Promise.all(checks);
    return resolved;
  }

  async function openSportsModal(match) {
    els.modal.classList.add("open");
    document.body.style.overflow = "hidden";

    els.iframe.removeAttribute("sandbox");
    els.iframe.referrerPolicy = "strict-origin-when-cross-origin";
    els.iframe.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
    els.iframe.allowFullscreen = true;

    els.modalLeague.textContent = match.league || "Live Sports";
    els.modalTitle.textContent = match.title;
    els.modalBadge.style.display = match.live ? "inline-flex" : "none";

    // Server 2 (supports both trendy448 watch_url and streamed.pk /api/streams embedUrl)
    if (match.provider === "s2") {
      els.mirrorSelect.style.display = "none";
      els.channelsHeading.textContent = "Available Streams";
      const baseWatchUrl = match.watchUrl || "";
      const sources = match.sources || [];

      if (baseWatchUrl) {
        state.currentModal = { provider: "s2", id: match.id, match, currentUrl: baseWatchUrl };
        els.iframe.src = baseWatchUrl;

        if (!sources.length) {
          els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Stream</button>`;
          return;
        }

        els.channelsGrid.innerHTML = sources
          .map(
            (s, i) => `
          <button type="button" class="sp-ch-btn ${i === 0 ? "active" : ""}" data-src-idx="${i}">
            <span class="sp-ch-online"></span>
            <span>Stream ${i + 1}</span>
            ${s.hd ? `<span class="sp-ch-q">HD</span>` : ""}
            ${s.language ? `<span style="opacity:0.75;">· ${esc(s.language)}</span>` : ""}
          </button>
        `
          )
          .join("");

        els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((b) => b.classList.remove("active"));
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

      // Resolve embedUrls via /api/streams/{source}/{id}
      state.currentModal = { provider: "s2", id: match.id, match, currentUrl: "" };
      els.iframe.src = "";
      els.channelsGrid.innerHTML = `<span style="color:#8f99b3;font-size:12.5px;">Loading live streams...</span>`;

      const streams = await resolveS2Streams(sources);
      if (!state.currentModal || state.currentModal.id !== match.id) return;

      if (!streams.length) {
        els.channelsGrid.innerHTML = `<span style="color:#fca5a5;font-size:12.5px;">Stream will open closer to kick-off.</span>`;
        return;
      }

      state.currentModal.currentUrl = streams[0].embedUrl;
      els.iframe.src = streams[0].embedUrl;

      els.channelsGrid.innerHTML = streams
        .map(
          (st, i) => `
        <button type="button" class="sp-ch-btn ${i === 0 ? "active" : ""}" data-s2-emb="${i}">
          <span class="sp-ch-online"></span>
          <span>Stream ${i + 1}</span>
          ${st.hd ? `<span class="sp-ch-q">HD</span>` : ""}
          ${st.language ? `<span style="opacity:0.75;">· ${esc(st.language)}</span>` : ""}
        </button>
      `
        )
        .join("");

      els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((b) => b.classList.remove("active"));
          btn.classList.add("active");
          const chosen = streams[Number(btn.dataset.s2Emb)];
          if (!chosen) return;
          state.currentModal.currentUrl = chosen.embedUrl;
          els.iframe.src = chosen.embedUrl;
        });
      });
      return;
    }

    // Server 1 (Live, 7-Day Schedule, Replays)
    const host = state.activeS1Host;
    populateMirrorSelect();
    els.mirrorSelect.style.display = "inline-block";
    els.mirrorSelect.value = host;
    els.channelsHeading.textContent = match.isReplay ? "Recorded Channels" : "Broadcast Channels";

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

    if (match.channels && match.channels.length) {
      renderS1Channels(match.channels, embedPath);
    } else {
      els.channelsGrid.innerHTML = `<span style="color:#8f99b3;font-size:12.5px;">Loading channels...</span>`;
    }

    try {
      const detail = await fetchS1Json(apiPath);
      if (!state.currentModal || state.currentModal.id !== match.id) return;
      if (detail.home && detail.away) {
        els.modalTitle.textContent = `${detail.home} vs ${detail.away}${detail.score ? ` (${detail.score})` : ""}`;
      }
      if (Array.isArray(detail.channels) && detail.channels.length) {
        renderS1Channels(detail.channels, embedPath);
      }
    } catch (_) {
      if (!match.channels || !match.channels.length) {
        els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Stream</button>`;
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
    els.tabs.querySelectorAll(".sp-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }

  function scrollToSports() {
    els.section.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  els.tabs.addEventListener("click", (e) => {
    const btn = e.target.closest(".sp-tab");
    if (!btn) return;
    setActiveTabUI(btn);
    state.sportFilter = "all";
    loadTab(btn.dataset.spTab);
  });

  if (els.calendar) {
    els.calendar.addEventListener("click", (e) => {
      const dayBtn = e.target.closest(".sp-cal-day");
      if (!dayBtn) return;
      state.selectedDate = dayBtn.dataset.ymd;
      state.sportFilter = "all";
      const tabBtn = els.tabs.querySelector('[data-sp-tab="s1-day"]');
      if (tabBtn) setActiveTabUI(tabBtn);
      loadTab("s1-day", false);
    });
  }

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

  els.refreshBtn.addEventListener("click", () => {
    memCache.clear();
    loadTab(state.tab, false);
  });
  els.scrollPrev.addEventListener("click", () => els.list.scrollBy({ left: -620, behavior: "smooth" }));
  els.scrollNext.addEventListener("click", () => els.list.scrollBy({ left: 620, behavior: "smooth" }));

  if (els.navBtn) els.navBtn.addEventListener("click", scrollToSports);
  if (els.mobileBtn) els.mobileBtn.addEventListener("click", scrollToSports);

  els.mirrorSelect.addEventListener("change", () => {
    const newHost = els.mirrorSelect.value;
    state.activeS1Host = newHost;
    if (state.currentModal && state.currentModal.provider.startsWith("s1")) {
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
  els.modal.addEventListener("click", (e) => {
    if (e.target === els.modal) closeSportsModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && els.modal.classList.contains("open")) {
      closeSportsModal();
    }
  });

  setInterval(() => {
    if (document.visibilityState === "visible" && state.tab !== "replays") {
      loadTab(state.tab, true);
    }
  }, 45000);

  populateMirrorSelect();
  renderCalendarStrip();
  loadTab("s1-live", false);
})();
