(() => {
  "use strict";

  const S1_ORIGIN = "https://sports4u.st";
  const S2_HOSTS = [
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
  const S3_API = "https://trendy448.st/api";
  const DEFAULT_COUNTRY = "IN";

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function toYmd(dateObj) {
    return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}`;
  }

  // Generate 7-day rolling calendar starting from Today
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

  const state = {
    activeS2Host: S2_HOSTS[0],
    useS2Proxy: false,
    tab: "s1-live",
    selectedDate: CALENDAR_DAYS[0].ymd,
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
      payload.data ||
      payload.events ||
      payload.matches ||
      payload.replays ||
      payload.items ||
      []
    );
  }

  function absUrl(url, origin) {
    if (!url || typeof url !== "string") return "";
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    if (url.startsWith("//")) return "https:" + url;
    return `${origin}${url.startsWith("/") ? "" : "/"}${url}`;
  }

  function rewriteS2Url(url) {
    if (!url || !state.activeS2Host) return url || "";
    try {
      const u = new URL(url);
      const isKnown = S2_HOSTS.some((h) => new URL(h).host === u.host);
      return isKnown ? `${state.activeS2Host}${u.pathname}${u.search}` : url;
    } catch {
      return url;
    }
  }

  async function fetchJsonWithTimeout(url, timeoutMs = 6000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return JSON.parse(await res.text());
    } finally {
      clearTimeout(timer);
    }
  }

  // Direct browser CORS fetch first (fixes Vercel IP "Server busy"), proxy fallback second
  async function fetchS1Json(path) {
    try {
      return await fetchJsonWithTimeout(`${S1_ORIGIN}${path}`, 5500);
    } catch (_) {
      return fetchJsonWithTimeout(`/api/sports?s=1&path=${encodeURIComponent(path)}`, 7000);
    }
  }

  async function fetchS2Json(path) {
    if (state.useS2Proxy) {
      return fetchJsonWithTimeout(`/api/sports?s=2&path=${encodeURIComponent(path)}`, 7000);
    }

    const ordered = [state.activeS2Host, ...S2_HOSTS.filter((h) => h !== state.activeS2Host)];
    for (const host of ordered.slice(0, 3)) {
      try {
        const data = await fetchJsonWithTimeout(`${host}${path}`, 4200);
        state.activeS2Host = host;
        populateMirrorSelect();
        return data;
      } catch (_) {}
    }

    try {
      const data = await fetchJsonWithTimeout(`/api/sports?s=2&path=${encodeURIComponent(path)}`, 6500);
      state.useS2Proxy = true;
      return data;
    } catch (_) {}

    for (const host of ordered.slice(3)) {
      try {
        const data = await fetchJsonWithTimeout(`${host}${path}`, 4000);
        state.activeS2Host = host;
        populateMirrorSelect();
        return data;
      } catch (_) {}
    }

    throw new Error("Server 2 unreachable");
  }

  async function fetchS3Json(path) {
    try {
      return await fetchJsonWithTimeout(`${S3_API}${path}`, 4800);
    } catch (_) {
      return fetchJsonWithTimeout(`/api/sports?s=3&path=${encodeURIComponent(`/api${path}`)}`, 6500);
    }
  }

  function populateMirrorSelect() {
    if (!els.mirrorSelect) return;
    els.mirrorSelect.innerHTML = S2_HOSTS.map((h, i) => {
      return `<option value="${esc(h)}" ${h === state.activeS2Host ? "selected" : ""}>Backup ${i + 1}</option>`;
    }).join("");
  }

  function renderCalendarStrip() {
    if (!els.calendar) return;
    const isDayMode = state.tab === "s1-day" || state.tab === "s2-day";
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

  // Exact mapper for Server 1 (competitors, league, start, status, slug)
  function mapS1Event(ev, forceLive = false) {
    const comp = Array.isArray(ev.competitors) ? ev.competitors : [];
    const c0 = comp[0] || null;
    const c1 = comp[1] || null;

    const home = c0?.name || c0?.shortName || ev.home_name || (typeof ev.home === "string" ? ev.home : "");
    const away = c1?.name || c1?.shortName || ev.away_name || (typeof ev.away === "string" ? ev.away : "");
    const hasTwoTeams = Boolean(home && away);

    const slugOrId = String(ev.slug || ev.id || "");
    const title = ev.name || ev.title || (hasTwoTeams ? `${home} vs ${away}` : "Live Match");

    const leagueObj = ev.league && typeof ev.league === "object" ? ev.league : null;
    const leagueName = leagueObj?.name || (typeof ev.league === "string" ? ev.league : "") || ev.sport || "Live Sports";
    const leagueBadge = absUrl(leagueObj?.logo || ev.league_logo || "", S1_ORIGIN);

    const statusObj = ev.status && typeof ev.status === "object" ? ev.status : {};
    const statusState = String(statusObj.state || ev.status || "").toLowerCase();
    const isLive =
      forceLive ||
      Boolean(ev.live || ev.is_live) ||
      ["in", "live", "in_play", "inprogress"].includes(statusState);

    const hasScore =
      c0?.score !== undefined && c0?.score !== null && c0?.score !== "" &&
      c1?.score !== undefined && c1?.score !== null && c1?.score !== "";
    const score = hasScore ? `${c0.score} - ${c1.score}` : "";

    return {
      provider: "s1",
      id: slugOrId,
      slug: slugOrId,
      home,
      away,
      hasTwoTeams,
      title,
      sport: String(ev.sport || "sports").toLowerCase(),
      league: leagueName,
      homeBadge: absUrl(c0?.logo || "", S1_ORIGIN),
      awayBadge: absUrl(c1?.logo || "", S1_ORIGIN),
      leagueBadge,
      kickoffMs: toMs(ev.start || ev.start_time || ev.kickoff || 0),
      live: isLive,
      minute: statusObj.clock || statusObj.detail || "",
      score,
      channelCount: 0,
      watching: 0,
      embedBase: `${S1_ORIGIN}/api/embed/event/${encodeURIComponent(slugOrId)}`,
      isReplay: false
    };
  }

  function mapS2Event(m, isReplay = false) {
    const channels = Array.isArray(m.channels) ? m.channels : [];
    const hasTwoTeams = Boolean(m.home && m.away);
    return {
      provider: isReplay ? "s2-replay" : "s2",
      id: String(m.id),
      home: m.home || "",
      away: m.away || "",
      hasTwoTeams,
      title: hasTwoTeams ? `${m.home} vs ${m.away}` : (m.home || m.title || "Live Event"),
      sport: (m.sport || "sports").toLowerCase(),
      league: m.league || m.sport || "Live Sports",
      homeBadge: rewriteS2Url(m.home_badge),
      awayBadge: rewriteS2Url(m.away_badge),
      leagueBadge: rewriteS2Url(m.league_badge),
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

  async function loadTab(tab, silent = false) {
    state.tab = tab;
    renderCalendarStrip();
    if (!silent) {
      els.counter.textContent = "Loading...";
      showSkeletons();
    }

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

    try {
      if (tab === "s1-live") {
        const payload = await fetchS1Json("/api/events/live?view=list");
        const raw = extractList(payload);
        state.items = raw
          .map((ev) => mapS1Event(ev, true))
          .sort((a, b) => a.kickoffMs - b.kickoffMs);
      } else if (tab === "s1-day") {
        // Fetch selected calendar day from Server 1; auto-fallback to Server 2 if empty/busy
        try {
          const path = `/api/events?date=${encodeURIComponent(state.selectedDate)}&tz=${encodeURIComponent(tz)}&limit=500&view=list`;
          const payload = await fetchS1Json(path);
          const raw = extractList(payload);
          state.items = raw
            .map((ev) => mapS1Event(ev, false))
            .sort((a, b) => {
              if (a.live !== b.live) return a.live ? -1 : 1;
              return a.kickoffMs - b.kickoffMs;
            });
        } catch (_) {
          const fallback = await fetchS2Json(`/api/v1/schedule?date=${encodeURIComponent(state.selectedDate)}&watchable=1`);
          state.items = extractList(fallback)
            .map((m) => mapS2Event(m, false))
            .sort((a, b) => {
              if (a.live !== b.live) return a.live ? -1 : 1;
              return a.kickoffMs - b.kickoffMs;
            });
        }
      } else if (tab === "s3-live") {
        // Load live first; if 0 live, automatically show all-today so user never sees an empty wall
        let payload = await fetchS3Json("/matches/live");
        let raw = extractList(payload);
        let isLiveOnly = true;
        if (raw.length === 0) {
          payload = await fetchS3Json("/matches/all-today");
          raw = extractList(payload);
          isLiveOnly = false;
        }
        state.items = raw.map((m) => ({
          provider: "s3",
          id: String(m.id),
          hasTwoTeams: false,
          title: m.title || "Live Event",
          sport: (m.category || "sports").toLowerCase(),
          league: (m.league || m.category || "Sports").toUpperCase(),
          kickoffMs: toMs(m.date || 0),
          live: isLiveOnly || (m.date && Date.now() >= Number(m.date)),
          sources: Array.isArray(m.sources) ? m.sources : [],
          watchUrl: m.watch_url || m.embed_url || "",
          isReplay: false
        }));
      } else {
        const isReplay = tab === "replays";
        let endpoint = "/api/v1/live";
        if (tab === "s2-day") {
          endpoint = `/api/v1/schedule?date=${encodeURIComponent(state.selectedDate)}&watchable=1`;
        }
        if (isReplay) endpoint = "/api/v1/replays";

        let payload = await fetchS2Json(endpoint);
        let raw = extractList(payload);

        if (tab === "s2-live" && raw.length === 0 && !silent) {
          const dayBtn = els.tabs.querySelector('[data-sp-tab="s2-day"]');
          if (dayBtn) setActiveTabUI(dayBtn);
          state.tab = "s2-day";
          renderCalendarStrip();
          payload = await fetchS2Json(`/api/v1/schedule?date=${encodeURIComponent(state.selectedDate)}&watchable=1`);
          raw = extractList(payload);
        }

        state.items = raw
          .map((m) => mapS2Event(m, isReplay))
          .sort((a, b) => {
            if (isReplay) return 0;
            if (a.live !== b.live) return a.live ? -1 : 1;
            if (a.live && b.live) return b.watching - a.watching;
            return a.kickoffMs - b.kickoffMs;
          });
      }

      updateCounter();
      buildSportChips();
      renderCards();
    } catch (_) {
      if (tab === "s1-live" && !silent) {
        const s2Btn = els.tabs.querySelector('[data-sp-tab="s2-live"]');
        if (s2Btn) {
          setActiveTabUI(s2Btn);
          return loadTab("s2-live", false);
        }
      }

      if (!silent) {
        els.counter.textContent = "Server busy";
        els.list.innerHTML = `<div class="sp-empty">Could not load this server right now. Switch tabs or pick another date above.</div>`;
      }
    }
  }

  function updateCounter() {
    const liveCount = state.items.filter((i) => i.live).length;
    const activeDay = CALENDAR_DAYS.find((d) => d.ymd === state.selectedDate);
    if (state.tab === "replays") {
      els.counter.textContent = `${state.items.length} Replays`;
    } else if (state.tab === "s1-day" || state.tab === "s2-day") {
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

    const priority = ["cricket", "soccer", "football", "basketball", "hockey", "ice hockey", "volleyball", "fighting"];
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
      els.list.innerHTML = `<div class="sp-empty">No matches scheduled for this filter. Try another day in the 7-day calendar or switch servers.</div>`;
      return;
    }

    els.list.innerHTML = filtered
      .map((m, idx) => {
        const liveLabel = m.minute ? `LIVE · ${esc(m.minute)}` : "LIVE";
        const statusHtml = m.isReplay
          ? `<span class="sp-status-pill replay">REPLAY</span>`
          : m.live
            ? `<span class="sp-status-pill live"><span class="sp-dot"></span> ${liveLabel}</span>`
            : `<span class="sp-status-pill">${esc(formatKickoff(m.kickoffMs))}</span>`;

        if (!m.hasTwoTeams) {
          const srcCount = m.provider === "s3" ? m.sources.length : m.channelCount;
          const footLeft = srcCount ? `${srcCount} streams` : m.sport.toUpperCase();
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
      })
      .join("");

    els.list.querySelectorAll(".sp-card").forEach((card) => {
      card.addEventListener("click", () => {
        const match = filtered[Number(card.dataset.idx)];
        if (match) openSportsModal(match);
      });
    });
  }

  function renderS1ServerButtons(total, activeIdx, activeLabel = "") {
    const count = Math.max(1, Math.min(Number(total) || 3, 12));
    els.channelsGrid.innerHTML = Array.from({ length: count }, (_, idx) => {
      const isActive = idx === activeIdx;
      const label = isActive && activeLabel ? activeLabel : `Server ${idx + 1}`;
      return `
        <button type="button" class="sp-ch-btn ${isActive ? "active" : ""}" data-s1-srv="${idx}">
          ${isActive ? `<span class="sp-ch-online"></span>` : ""}
          <span>${esc(label)}</span>
        </button>
      `;
    }).join("");

    els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const srvIdx = Number(btn.dataset.s1Srv);
        if (!state.currentModal || state.currentModal.provider !== "s1") return;
        const nextUrl = `${state.currentModal.embedBase}?lang=en&country=${DEFAULT_COUNTRY}&server=${srvIdx}`;
        state.currentModal.serverIndex = srvIdx;
        state.currentModal.currentUrl = nextUrl;
        els.iframe.src = nextUrl;
        renderS1ServerButtons(state.currentModal.totalServers || count, srvIdx);
      });
    });
  }

  function renderS2Channels(rawChannels, embedPath) {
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
        const host = els.mirrorSelect.value || state.activeS2Host;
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

    // Required iframe rules for smooth cross-origin embed playback
    els.iframe.removeAttribute("sandbox");
    els.iframe.referrerPolicy = "strict-origin-when-cross-origin";
    els.iframe.allow = "autoplay; fullscreen; picture-in-picture";
    els.iframe.allowFullscreen = true;

    els.modalLeague.textContent = match.league || "Live Sports";
    els.modalTitle.textContent = match.title;
    els.modalBadge.style.display = match.live ? "inline-flex" : "none";

    // Server 1
    if (match.provider === "s1") {
      els.mirrorSelect.style.display = "none";
      els.channelsHeading.textContent = "Switch Server";
      const startUrl = `${match.embedBase}?lang=en&country=${DEFAULT_COUNTRY}&server=0`;
      state.currentModal = {
        provider: "s1",
        id: match.id,
        embedBase: match.embedBase,
        serverIndex: 0,
        totalServers: 3,
        currentUrl: startUrl
      };
      els.iframe.src = startUrl;
      renderS1ServerButtons(3, 0);
      return;
    }

    // Server 3
    if (match.provider === "s3") {
      els.mirrorSelect.style.display = "none";
      els.channelsHeading.textContent = "Available Streams";
      const baseWatchUrl = match.watchUrl;
      state.currentModal = { provider: "s3", match, currentUrl: baseWatchUrl };
      els.iframe.src = baseWatchUrl;

      const sources = match.sources || [];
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

    // Server 2
    const host = state.activeS2Host;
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
      renderS2Channels(match.channels, embedPath);
    } else {
      els.channelsGrid.innerHTML = `<span style="color:#8f99b3;font-size:12.5px;">Loading channels...</span>`;
    }

    try {
      const detail = await fetchS2Json(apiPath);
      if (!state.currentModal || state.currentModal.id !== match.id) return;
      if (detail.home && detail.away) {
        els.modalTitle.textContent = `${detail.home} vs ${detail.away}${detail.score ? ` (${detail.score})` : ""}`;
      }
      if (Array.isArray(detail.channels) && detail.channels.length) {
        renderS2Channels(detail.channels, embedPath);
      }
    } catch (_) {
      if (!match.channels || !match.channels.length) {
        els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Stream</button>`;
      }
    }
  }

  window.addEventListener("message", (e) => {
    if (e.data?.source !== "sports4u-embed") return;
    if (!state.currentModal || state.currentModal.provider !== "s1") return;
    if (e.data.type === "playing") {
      const total = Number(e.data.total) || state.currentModal.totalServers || 3;
      const activeIdx = Math.max(0, (Number(e.data.stream) || 1) - 1);
      state.currentModal.totalServers = total;
      state.currentModal.serverIndex = activeIdx;
      renderS1ServerButtons(total, activeIdx, e.data.server || "");
    }
  });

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

  // Tab clicks
  els.tabs.addEventListener("click", (e) => {
    const btn = e.target.closest(".sp-tab");
    if (!btn) return;
    setActiveTabUI(btn);
    state.sportFilter = "all";
    loadTab(btn.dataset.spTab);
  });

  // 7-Day Calendar clicks
  if (els.calendar) {
    els.calendar.addEventListener("click", (e) => {
      const dayBtn = e.target.closest(".sp-cal-day");
      if (!dayBtn) return;
      state.selectedDate = dayBtn.dataset.ymd;
      state.sportFilter = "all";

      // If currently on Server 2, stay on Server 2 Calendar; otherwise open 7-Day Schedule
      const targetTab = state.tab.startsWith("s2") ? "s2-day" : "s1-day";
      const tabBtn = els.tabs.querySelector(`[data-sp-tab="${targetTab}"]`);
      if (tabBtn) setActiveTabUI(tabBtn);
      loadTab(targetTab, false);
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

  els.refreshBtn.addEventListener("click", () => loadTab(state.tab, false));
  els.scrollPrev.addEventListener("click", () => els.list.scrollBy({ left: -620, behavior: "smooth" }));
  els.scrollNext.addEventListener("click", () => els.list.scrollBy({ left: 620, behavior: "smooth" }));

  if (els.navBtn) els.navBtn.addEventListener("click", scrollToSports);
  if (els.mobileBtn) els.mobileBtn.addEventListener("click", scrollToSports);

  els.mirrorSelect.addEventListener("change", () => {
    const newHost = els.mirrorSelect.value;
    state.activeS2Host = newHost;
    if (state.currentModal && state.currentModal.provider.startsWith("s2")) {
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
  }, 60000);

  populateMirrorSelect();
  renderCalendarStrip();
  loadTab("s1-live", false);
})();
