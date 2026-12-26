(() => {
  "use strict";

  const PAGE_NAME = (document.body && document.body.dataset && document.body.dataset.page) || "home";
  // Do not run background sports polling on pages where #sports-section is hidden
  if (PAGE_NAME !== "home" && PAGE_NAME !== "sports") return;

  const S1_HOSTS = [
    "https://matchora.pro",
    "https://matchora.st"
  ];
  const S1_LABELS = ["Main", "Backup 1"];
  const S2_API = "https://trendy448.st/api";
  const STORAGE_KEY = "fx_sp_state_v2";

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
  const validTabs = new Set(["s1-live", "s1-day", "s2-live", "s2-today", "replays"]);
  const validDates = new Set(CALENDAR_DAYS.map((d) => d.ymd));

  function readStorageJson(store, key) {
    try {
      const raw = store.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function loadSavedState() {
    const sess = readStorageJson(sessionStorage, STORAGE_KEY);
    if (sess && typeof sess === "object") return sess;
    const loc = readStorageJson(localStorage, STORAGE_KEY);
    if (loc && typeof loc === "object") return loc;
    return {};
  }

  function persistState(patch = {}) {
    try {
      const prev = loadSavedState();
      const next = Object.assign({}, prev, {
        tab: state.tab,
        selectedDate: state.selectedDate,
        sportFilter: state.sportFilter,
        activeS1Host: state.activeS1Host,
        savedAt: Date.now()
      }, patch);
      const serialized = JSON.stringify(next);
      sessionStorage.setItem(STORAGE_KEY, serialized);
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch (_) {}
  }

  // Parse URL params + optional clean /sports/match/:sp/:id route
  const initUrlParams = new URLSearchParams(window.location.search);
  const pathMatchRoute = window.location.pathname.match(/^\/sports\/match\/([^/]+)\/([^/]+)/);
  const urlMatchId = initUrlParams.get("match") || (pathMatchRoute ? decodeURIComponent(pathMatchRoute[2]) : null);
  const urlProvider = initUrlParams.get("sp") || (pathMatchRoute ? decodeURIComponent(pathMatchRoute[1]) : null);
  const urlTab = initUrlParams.get("tab");
  const urlDate = initUrlParams.get("date");
  const urlCh = initUrlParams.get("ch");
  const urlSrc = initUrlParams.get("src");
  const urlSport = initUrlParams.get("sport");

  const savedInit = loadSavedState();

  const initialTab =
    validTabs.has(urlTab)
      ? urlTab
      : validTabs.has(savedInit.tab)
        ? savedInit.tab
        : urlProvider === "s2"
          ? "s2-live"
          : urlProvider === "s1-replay"
            ? "replays"
            : "s1-live";

  const initialDate =
    validDates.has(urlDate)
      ? urlDate
      : validDates.has(savedInit.selectedDate)
        ? savedInit.selectedDate
        : CALENDAR_DAYS[0].ymd;

  const state = {
    activeS1Host: S1_HOSTS.includes(savedInit.activeS1Host) ? savedInit.activeS1Host : S1_HOSTS[0],
    useS1Proxy: false,
    tab: initialTab,
    selectedDate: initialDate,
    sportFilter: urlSport || savedInit.sportFilter || "all",
    searchQuery: "",
    gridMode: false,
    items: [],
    esdMatches: [],
    esdClockOffsetSec: 0,
    currentModal: null,
    pendingMatchRestore: Boolean(urlMatchId)
  };

  // Smooth second-level anchors for matches that provide minute-only updates
  const minuteAnchors = new Map();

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

  // Sync initial gridMode with HTML class (sports.html starts in sp-grid-mode)
  state.gridMode = els.list.classList.contains("sp-grid-mode") || PAGE_NAME === "sports";
  els.list.classList.toggle("sp-grid-mode", state.gridMode);
  if (els.toggleView) {
    els.toggleView.classList.toggle("active", state.gridMode);
    els.toggleView.textContent = state.gridMode ? "Strip View" : "View All";
  }

  function esc(str) {
    return String(str == null ? "" : str)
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

  // Format match date & time strictly in viewer's local device timezone
  function formatDeviceDateTime(ts) {
    const ms = toMs(ts);
    if (!ms) return "TBA";
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return "TBA";

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const dayDiff = Math.round((startOfTarget - startOfToday) / 86400000);

    const timeStr = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    if (dayDiff === 0) return `Today · ${timeStr}`;
    if (dayDiff === 1) return `Tmrw · ${timeStr}`;
    const dateStr = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return `${dateStr} · ${timeStr}`;
  }

  // =========================================================
  // EASYSOCERDATA MATCHING + LIVE MM:SS SECOND TIMER (e.g. 8:30)
  // =========================================================
  function normalizeTeamName(name) {
    return String(name || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\b(fc|cf|sc|ac|afc|club|fk|sk|bk|nk|cd|ud|sd|rc|ca|sv|tsv|vfb|vfl|ssc|as|us|ss|rcd|real|sporting|atletico|de|la|el|the)\b/g, " ")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function teamNamesMatch(a, b) {
    const na = normalizeTeamName(a);
    const nb = normalizeTeamName(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true;
    const ta = new Set(na.split(" ").filter((w) => w.length >= 3));
    const tb = new Set(nb.split(" ").filter((w) => w.length >= 3));
    if (!ta.size || !tb.size) return false;
    let overlap = 0;
    ta.forEach((w) => {
      if (tb.has(w)) overlap++;
    });
    return overlap >= Math.min(ta.size, tb.size);
  }

  function splitTeamsFromTitle(title) {
    const parts = String(title || "").split(/\s+(?:vs\.?|v\.?|-|–)\s+/i);
    if (parts.length >= 2) {
      return { home: parts[0].trim(), away: parts[1].trim() };
    }
    return { home: "", away: "" };
  }

  function isSoccerItem(item) {
    const sp = (item.sport || "").toLowerCase();
    return sp === "soccer" || sp === "football" || sp === "futbol";
  }

  function findEsdMatch(item) {
    if (!state.esdMatches.length || !isSoccerItem(item)) return null;
    let home = item.home;
    let away = item.away;
    if (!home || !away) {
      const split = splitTeamsFromTitle(item.title);
      home = split.home;
      away = split.away;
    }
    if (!home || !away) return null;

    for (const ev of state.esdMatches) {
      const direct = teamNamesMatch(home, ev.home) && teamNamesMatch(away, ev.away);
      const swapped = !direct && teamNamesMatch(home, ev.away) && teamNamesMatch(away, ev.home);
      if (direct || swapped) {
        return { ev, swapped };
      }
    }
    return null;
  }

  function formatMmSsFromTotalSec(totalSec, initialSec = 0) {
    const safeSec = Math.max(0, Math.floor(totalSec));
    const halfCap = initialSec < 2700 ? 2700 : initialSec < 5400 ? 5400 : initialSec < 6300 ? 6300 : 7200;

    if (safeSec > halfCap) {
      const extraSec = safeSec - halfCap;
      const capMin = Math.floor(halfCap / 60);
      const eMin = Math.floor(extraSec / 60);
      const eSec = pad2(extraSec % 60);
      return `${capMin}:00+${eMin}:${eSec}`;
    }

    const mins = Math.floor(safeSec / 60);
    const secs = pad2(safeSec % 60);
    return `${mins}:${secs}`;
  }

  function parseMinuteToSec(rawMin) {
    if (rawMin === null || rawMin === undefined || rawMin === "") return null;
    const s = String(rawMin).trim();
    const mmss = s.match(/^(\d{1,3}):(\d{1,2})$/);
    if (mmss) return Number(mmss[1]) * 60 + Number(mmss[2]);
    const plus = s.match(/^(\d{1,3})\s*\+\s*(\d{1,2})/);
    if (plus) return (Number(plus[1]) + Number(plus[2])) * 60;
    const mOnly = s.match(/^(\d{1,3})/);
    if (mOnly) return Number(mOnly[1]) * 60;
    return null;
  }

  function formatLiveTimer(item) {
    if (!item || item.isReplay) return "";

    const esd = item.esd;
    if (esd) {
      const stType = (esd.statusType || "").toLowerCase();
      const stDesc = (esd.statusDesc || "").toLowerCase();

      if (stType.includes("finished") || stDesc.includes("ended") || stDesc === "ft") return "FT";
      if (stDesc.includes("halftime") || stDesc === "ht" || stDesc.includes("half time")) return "HT";
      if (stType.includes("notstarted")) return "";

      if (esd.periodStart) {
        const nowServerSec = Math.floor(Date.now() / 1000) - state.esdClockOffsetSec;
        const elapsed = Math.max(0, nowServerSec - esd.periodStart);
        return formatMmSsFromTotalSec((esd.initialSec || 0) + elapsed, esd.initialSec || 0);
      }
    }

    if (!item.live) return "";

    const rawMin = (esd && esd.minute != null) ? String(esd.minute) : String(item.minute || "").trim();
    const upperMin = rawMin.toUpperCase();
    if (upperMin === "HT" || upperMin === "HALFTIME") return "HT";
    if (upperMin === "FT" || upperMin === "ENDED") return "FT";

    const parsedSec = parseMinuteToSec(rawMin);
    if (parsedSec !== null) {
      const anchorKey = `${item.provider}:${item.id}`;
      const nowMs = Date.now();
      let anchor = minuteAnchors.get(anchorKey);
      // Reset anchor if server minute jumped to a new minute
      if (!anchor || Math.floor(anchor.baseSec / 60) !== Math.floor(parsedSec / 60)) {
        anchor = { baseSec: parsedSec, atMs: nowMs };
        minuteAnchors.set(anchorKey, anchor);
      }
      const elapsedSec = Math.min(59, Math.max(0, Math.floor((nowMs - anchor.atMs) / 1000)));
      const initialSec = parsedSec >= 2700 ? 2700 : 0;
      return formatMmSsFromTotalSec(anchor.baseSec + elapsedSec, initialSec);
    }

    // Fallback: if soccer match is live and kickoffMs is within recent 2.5h, tick from kickoff
    if (isSoccerItem(item) && item.kickoffMs) {
      const diffSec = Math.floor((Date.now() - item.kickoffMs) / 1000);
      if (diffSec >= 0 && diffSec <= 150 * 60) {
        if (diffSec > 45 * 60 && diffSec <= 60 * 60) return "HT";
        const adjusted = diffSec > 60 * 60 ? diffSec - 15 * 60 : diffSec;
        return formatMmSsFromTotalSec(adjusted, diffSec > 60 * 60 ? 2700 : 0);
      }
    }

    return "";
  }

  function applyEsdToItems() {
    if (!state.items.length) return;
    state.items.forEach((item) => {
      const matched = findEsdMatch(item);
      if (!matched) return;
      const { ev, swapped } = matched;
      const hScore = swapped ? ev.awayScore : ev.homeScore;
      const aScore = swapped ? ev.homeScore : ev.awayScore;

      item.esd = ev;
      if (ev.startTimestamp) {
        item.kickoffMs = toMs(ev.startTimestamp);
      }
      if (hScore !== null && hScore !== undefined && aScore !== null && aScore !== undefined) {
        item.score = `${hScore} - ${aScore}`;
      }
      if (ev.statusType && ev.statusType.includes("inprogress")) {
        item.live = true;
      }
      if (ev.minute !== null && ev.minute !== undefined && !item.minute) {
        item.minute = String(ev.minute);
      }
    });
  }

  async function syncEasySoccerData() {
    try {
      const qs = new URLSearchParams();
      if (state.tab === "s1-day" && state.selectedDate) {
        qs.set("date", state.selectedDate);
      } else if (state.tab === "s1-live" || state.tab === "s2-live") {
        qs.set("live", "true");
      }
      const data = await fetchJsonWithTimeout(`/api/esd_scores?${qs.toString()}`, 8000);
      if (!data || !data.ok || !Array.isArray(data.matches)) return;

      state.esdMatches = data.matches;
      if (data.serverTime) {
        state.esdClockOffsetSec = Math.floor(Date.now() / 1000) - Number(data.serverTime);
      }
      applyEsdToItems();
      renderCards();
      updateOpenModalHeader();
    } catch (_) {}
  }

  function tickLiveTimers() {
    // Update all visible card timers smoothly without touching the DOM layout
    document.querySelectorAll("[data-sp-timer-id]").forEach((el) => {
      const key = el.getAttribute("data-sp-timer-id");
      const item = state.items.find((m) => `${m.provider}:${m.id}` === key);
      if (!item) return;
      const t = formatLiveTimer(item);
      el.textContent = t ? `LIVE · ${t}` : "LIVE";
    });

    // Update open modal live timer badge
    if (state.currentModal) {
      const liveMatch =
        state.items.find((i) => String(i.id) === String(state.currentModal.id)) ||
        state.currentModal.matchRef;
      if (liveMatch && liveMatch.live && els.modalBadge) {
        const t = formatLiveTimer(liveMatch);
        const timerSpan = els.modalBadge.querySelector(".sp-timer-val");
        if (timerSpan) {
          timerSpan.textContent = t ? `LIVE · ${t}` : "LIVE";
        }
      }
    }
  }

  function updateOpenModalHeader() {
    if (!state.currentModal) return;
    const liveMatch =
      state.items.find((i) => String(i.id) === String(state.currentModal.id)) ||
      state.currentModal.matchRef;
    if (!liveMatch) return;

    if (liveMatch.home && liveMatch.away) {
      const scoreTag = liveMatch.score ? ` (${liveMatch.score})` : "";
      els.modalTitle.textContent = `${liveMatch.home} vs ${liveMatch.away}${scoreTag}`;
    } else if (liveMatch.title) {
      const scoreTag = liveMatch.score && !liveMatch.title.includes(liveMatch.score) ? ` (${liveMatch.score})` : "";
      els.modalTitle.textContent = `${liveMatch.title}${scoreTag}`;
    }

    if (els.modalBadge) {
      if (liveMatch.live && !liveMatch.isReplay) {
        const t = formatLiveTimer(liveMatch);
        els.modalBadge.style.display = "inline-flex";
        els.modalBadge.innerHTML = `<span class="sp-dot"></span> <span class="sp-timer-val">${esc(t ? `LIVE · ${t}` : "LIVE")}</span>`;
      } else if (liveMatch.kickoffMs && !liveMatch.isReplay) {
        els.modalBadge.style.display = "inline-flex";
        els.modalBadge.classList.remove("live");
        els.modalBadge.textContent = formatDeviceDateTime(liveMatch.kickoffMs);
      } else {
        els.modalBadge.style.display = "none";
      }
    }
  }

  // =========================================================
  // DATA FETCHING
  // =========================================================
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

  async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return JSON.parse(await res.text());
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchS1Json(path) {
    // Use server-side proxy only (avoids browser CORS & Googlebot robots.txt errors)
    try {
      const data = await fetchJsonWithTimeout(`/api/sports?s=1&path=${encodeURIComponent(path)}&_t=${Date.now()}`, 6500);
      state.useS1Proxy = true;
      return data;
    } catch (_) {}

    throw new Error("Sports feed temporarily unreachable");
  }

    const ordered = [state.activeS1Host, ...S1_HOSTS.filter((h) => h !== state.activeS1Host)];
    for (const host of ordered) {
      try {
        const data = await fetchJsonWithTimeout(`${host}${path}`, 4500);
        state.activeS1Host = host;
        populateMirrorSelect();
        return data;
      } catch (_) {}
    }

    try {
      const data = await fetchJsonWithTimeout(`/api/sports?s=1&path=${encodeURIComponent(path)}&_t=${Date.now()}`, 6500);
      state.useS1Proxy = true;
      return data;
    } catch (_) {}

    throw new Error("Server unreachable");
  }

  async function fetchS2Json(path) {
    try {
      return await fetchJsonWithTimeout(`${S2_API}${path}`, 4800);
    } catch (_) {
      return fetchJsonWithTimeout(`/api/sports?s=2&path=${encodeURIComponent(`/api${path}`)}&_t=${Date.now()}`, 6500);
    }
  }

  function populateMirrorSelect() {
    if (!els.mirrorSelect) return;
    els.mirrorSelect.innerHTML = S1_HOSTS.map((h, i) => {
      const label = S1_LABELS[i] || `Backup ${i}`;
      return `<option value="${esc(h)}" ${h === state.activeS1Host ? "selected" : ""}>${esc(label)}</option>`;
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
      isReplay,
      esd: null
    };
  }

  function mapS2Event(m, isLiveOnly = false) {
    const split = splitTeamsFromTitle(m.title);
    const hasTwoTeams = Boolean(split.home && split.away);
    return {
      provider: "s2",
      id: String(m.id),
      home: split.home,
      away: split.away,
      hasTwoTeams: false,
      title: m.title || "Live Event",
      sport: (m.category || "sports").toLowerCase(),
      league: (m.league || m.category || "Sports").toUpperCase(),
      kickoffMs: toMs(m.date || 0),
      live: isLiveOnly || (m.date && Date.now() >= toMs(m.date)),
      minute: "",
      score: "",
      sources: Array.isArray(m.sources) ? m.sources : [],
      watchUrl: m.watch_url || m.embed_url || "",
      isReplay: false,
      esd: null
    };
  }

  // Keep URL synced with active match, channel/source, tab, and date so refresh ALWAYS restores exact match
  function syncSportsUrl(matchObj = null) {
    try {
      const url = new URL(window.location.href);
      // Normalize clean /sports/match/... path back to /sports with full query state
      if (/^\/sports\/match\//.test(url.pathname)) {
        url.pathname = "/sports";
      }

      if (matchObj && matchObj.id) {
        url.searchParams.set("match", String(matchObj.id));
        url.searchParams.set("sp", String(matchObj.provider || "s1"));
        url.searchParams.set("tab", String(state.tab));
        if (state.tab === "s1-day" && state.selectedDate) {
          url.searchParams.set("date", String(state.selectedDate));
        } else {
          url.searchParams.delete("date");
        }
        if (matchObj.savedCh) {
          url.searchParams.set("ch", String(matchObj.savedCh));
        } else {
          url.searchParams.delete("ch");
        }
        if (matchObj.provider === "s2" && matchObj.savedSrcIdx != null) {
          url.searchParams.set("src", String(matchObj.savedSrcIdx));
        } else {
          url.searchParams.delete("src");
        }
      } else {
        url.searchParams.delete("match");
        url.searchParams.delete("sp");
        url.searchParams.delete("ch");
        url.searchParams.delete("src");
        if (PAGE_NAME === "sports") {
          url.searchParams.set("tab", String(state.tab));
          if (state.tab === "s1-day" && state.selectedDate) {
            url.searchParams.set("date", String(state.selectedDate));
          } else {
            url.searchParams.delete("date");
          }
          if (state.sportFilter && state.sportFilter !== "all") {
            url.searchParams.set("sport", state.sportFilter);
          } else {
            url.searchParams.delete("sport");
          }
        }
      }

      history.replaceState(null, "", url.pathname + (url.search || "") + (url.hash || ""));
    } catch (_) {}
  }

  async function loadTab(tab, silent = false) {
    state.tab = tab;
    persistState();
    renderCalendarStrip();
    if (!state.currentModal && !state.pendingMatchRestore) syncSportsUrl(null);

    if (!silent) {
      els.counter.textContent = "Loading...";
      showSkeletons();
    }

    try {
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

        state.items = raw.map((m) => mapS2Event(m, isLiveOnly));
      } else {
        const isReplay = tab === "replays";
        let endpoint = "/api/v1/live";
        if (tab === "s1-day") {
          endpoint = `/api/v1/schedule?date=${encodeURIComponent(state.selectedDate)}&watchable=1`;
        }
        if (isReplay) endpoint = "/api/v1/replays";

        let payload = await fetchS1Json(endpoint);
        let raw = extractList(payload);

        if (tab === "s1-live" && raw.length === 0 && !silent && !state.currentModal) {
          const dayBtn = els.tabs.querySelector('[data-sp-tab="s1-day"]');
          if (dayBtn) setActiveTabUI(dayBtn);
          state.tab = "s1-day";
          state.selectedDate = CALENDAR_DAYS[0].ymd;
          persistState();
          renderCalendarStrip();
          payload = await fetchS1Json(`/api/v1/schedule?date=${encodeURIComponent(state.selectedDate)}&watchable=1`);
          raw = extractList(payload);
        }

        state.items = raw
          .map((m) => mapS1Event(m, isReplay))
          .sort((a, b) => {
            if (isReplay) return 0;
            if (a.live !== b.live) return a.live ? -1 : 1;
            if (a.live && b.live) return b.watching - a.watching;
            return a.kickoffMs - b.kickoffMs;
          });
      }

      applyEsdToItems();
      updateCounter();
      buildSportChips();
      renderCards();
      updateOpenModalHeader();
    } catch (_) {
      if (tab === "s1-live" && !silent) {
        const s2Btn = els.tabs.querySelector('[data-sp-tab="s2-today"]');
        if (s2Btn) {
          setActiveTabUI(s2Btn);
          return loadTab("s2-today", false);
        }
      }

      if (!silent) {
        els.counter.textContent = "Server busy";
        els.list.innerHTML = `<div class="sp-empty">Could not load this server right now. Switch tabs or pick another day above.</div>`;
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
      els.list.innerHTML = `<div class="sp-empty">No matches scheduled for this filter. Try another day in the 7-day calendar or switch tabs.</div>`;
      return;
    }

    els.list.innerHTML = filtered
      .map((m, idx) => {
        const timerKey = `${m.provider}:${m.id}`;
        const liveTimerStr = formatLiveTimer(m);
        const liveText = liveTimerStr ? `LIVE · ${liveTimerStr}` : "LIVE";
        const deviceDateTime = formatDeviceDateTime(m.kickoffMs);

        const statusHtml = m.isReplay
          ? `<span class="sp-status-pill replay">REPLAY</span>`
          : m.live
            ? `<span class="sp-status-pill live"><span class="sp-dot"></span> <span class="sp-timer-val" data-sp-timer-id="${esc(timerKey)}">${esc(liveText)}</span></span>`
            : `<span class="sp-status-pill">${esc(deviceDateTime)}</span>`;

        if (!m.hasTwoTeams) {
          const srcCount = m.provider === "s2" ? m.sources.length : m.channelCount;
          const scoreChip = m.score ? `<span class="sp-inline-score">${esc(m.score)}</span>` : "";
          const footLeft = srcCount
            ? `${srcCount} stream${srcCount > 1 ? "s" : ""}${m.watching ? ` · ${m.watching} watching` : ""}`
            : (m.live && m.kickoffMs ? deviceDateTime : m.sport.toUpperCase());

          return `
            <article class="sp-card" data-idx="${idx}" data-match-id="${esc(m.id)}">
              <div class="sp-card-top">
                <div class="sp-league-wrap">
                  ${m.leagueBadge ? `<img class="sp-league-icon" src="${esc(m.leagueBadge)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
                  <span class="sp-league-name">${esc(m.league)}</span>
                </div>
                ${statusHtml}
              </div>
              <div class="sp-event-title">${esc(m.title)} ${scoreChip}</div>
              <div class="sp-card-foot">
                <span>${esc(footLeft)}</span>
                <span class="sp-watch-cta">▶ Watch</span>
              </div>
            </article>
          `;
        }

        const scoreText = m.score ? esc(m.score) : "VS";
        const scoreClass = m.score ? "sp-score-box" : "sp-score-box vs";
        const timeSub = m.kickoffMs ? `<span class="sp-kickoff-sub">${esc(deviceDateTime)}</span>` : "";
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
                ${timeSub}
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

    const activeCh = (state.currentModal && state.currentModal.activeCh) || "";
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
        const chId = btn.dataset.ch || null;
        state.currentModal.activeCh = chId;
        state.currentModal.matchRef.savedCh = chId;
        const host = els.mirrorSelect.value || state.activeS1Host;
        const nextUrl = chId
          ? `${host}${embedPath}?ch=${encodeURIComponent(chId)}`
          : `${host}${embedPath}`;
        state.currentModal.currentUrl = nextUrl;
        els.iframe.src = nextUrl;
        syncSportsUrl(state.currentModal.matchRef);
        persistState({ openMatch: state.currentModal.matchRef });
      });
    });
  }

  async function openSportsModal(match) {
    state.pendingMatchRestore = false;
    const matchCopy = Object.assign({}, match);
    els.modal.classList.add("open");
    document.body.style.overflow = "hidden";

    els.iframe.removeAttribute("sandbox");
    els.iframe.referrerPolicy = "strict-origin-when-cross-origin";
    els.iframe.allow = "autoplay; fullscreen; picture-in-picture";
    els.iframe.allowFullscreen = true;

    els.modalLeague.textContent = matchCopy.league || "Live Sports";
    els.modalTitle.textContent = matchCopy.title || "Live Match";
    if (els.modalBadge) {
      els.modalBadge.classList.add("live");
      const t = formatLiveTimer(matchCopy);
      els.modalBadge.innerHTML = `<span class="sp-dot"></span> <span class="sp-timer-val">${esc(t ? `LIVE · ${t}` : "LIVE")}</span>`;
      els.modalBadge.style.display = matchCopy.live && !matchCopy.isReplay ? "inline-flex" : "none";
    }

    // Persist open match in URL + sessionStorage + localStorage so refresh stays locked on this exact match
    syncSportsUrl(matchCopy);
    persistState({ openMatch: matchCopy });

    // Server 2
    if (matchCopy.provider === "s2") {
      els.mirrorSelect.style.display = "none";
      els.channelsHeading.textContent = "Available Streams";
      const baseWatchUrl = matchCopy.watchUrl || "";
      const savedIdx = Number(matchCopy.savedSrcIdx || 0);
      const sources = matchCopy.sources || [];

      let startUrl = baseWatchUrl;
      if (sources[savedIdx]) {
        const s = sources[savedIdx];
        const sep = baseWatchUrl.includes("?") ? "&" : "?";
        startUrl = `${baseWatchUrl}${sep}source=${encodeURIComponent(s.source)}&stream=${encodeURIComponent(s.streamNo || 1)}`;
      }

      state.currentModal = { provider: "s2", id: matchCopy.id, matchRef: matchCopy, currentUrl: startUrl };
      els.iframe.src = startUrl;
      updateOpenModalHeader();

      if (!sources.length) {
        els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Stream</button>`;
        return;
      }

      els.channelsGrid.innerHTML = sources
        .map(
          (s, i) => `
        <button type="button" class="sp-ch-btn ${i === savedIdx ? "active" : ""}" data-src-idx="${i}">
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
          const idx = Number(btn.dataset.srcIdx);
          const s = sources[idx];
          const sep = baseWatchUrl.includes("?") ? "&" : "?";
          const nextUrl = `${baseWatchUrl}${sep}source=${encodeURIComponent(s.source)}&stream=${encodeURIComponent(s.streamNo || 1)}`;
          state.currentModal.currentUrl = nextUrl;
          state.currentModal.matchRef.savedSrcIdx = idx;
          els.iframe.src = nextUrl;
          syncSportsUrl(state.currentModal.matchRef);
          persistState({ openMatch: state.currentModal.matchRef });
        });
      });
      return;
    }

    // Server 1 (Live, 7-Day Schedule, Replays)
    const host = S1_HOSTS.includes(state.activeS1Host) ? state.activeS1Host : S1_HOSTS[0];
    populateMirrorSelect();
    els.mirrorSelect.style.display = "inline-block";
    els.mirrorSelect.value = host;
    els.channelsHeading.textContent = matchCopy.isReplay ? "Recorded Channels" : "Broadcast Channels";

    const embedPath = matchCopy.isReplay ? `/embed/replay/${matchCopy.id}` : `/embed/match/${matchCopy.id}`;
    const apiPath = matchCopy.isReplay ? `/api/v1/replays/${matchCopy.id}` : `/api/v1/events/${matchCopy.id}`;
    const savedCh = matchCopy.savedCh || null;
    const startUrl = savedCh
      ? `${host}${embedPath}?ch=${encodeURIComponent(savedCh)}`
      : `${host}${embedPath}`;

    state.currentModal = {
      provider: matchCopy.provider || "s1",
      id: matchCopy.id,
      embedPath,
      activeCh: savedCh,
      matchRef: matchCopy,
      currentUrl: startUrl
    };
    els.iframe.src = startUrl;
    updateOpenModalHeader();

    if (matchCopy.channels && matchCopy.channels.length) {
      renderS1Channels(matchCopy.channels, embedPath);
    } else {
      els.channelsGrid.innerHTML = `<span style="color:#8f99b3;font-size:12.5px;">Loading channels...</span>`;
    }

    try {
      const detail = await fetchS1Json(apiPath);
      if (!state.currentModal || String(state.currentModal.id) !== String(matchCopy.id)) return;
      if (detail.home && detail.away) {
        state.currentModal.matchRef.home = detail.home;
        state.currentModal.matchRef.away = detail.away;
        state.currentModal.matchRef.title = `${detail.home} vs ${detail.away}`;
        if (detail.score) state.currentModal.matchRef.score = detail.score;
        if (detail.league) {
          state.currentModal.matchRef.league = detail.league;
          els.modalLeague.textContent = detail.league;
        }
        updateOpenModalHeader();
      }
      if (Array.isArray(detail.channels) && detail.channels.length) {
        state.currentModal.matchRef.channels = detail.channels;
        renderS1Channels(detail.channels, embedPath);
        persistState({ openMatch: state.currentModal.matchRef });
      }
    } catch (_) {
      if (!matchCopy.channels || !matchCopy.channels.length) {
        els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Stream</button>`;
      }
    }
  }

  function closeSportsModal() {
    els.modal.classList.remove("open");
    els.iframe.src = "";
    state.currentModal = null;
    document.body.style.overflow = "";
    syncSportsUrl(null);
    persistState({ openMatch: null });
  }

  function setActiveTabUI(btn) {
    els.tabs.querySelectorAll(".sp-tab").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  }

  els.tabs.addEventListener("click", (e) => {
    const btn = e.target.closest(".sp-tab");
    if (!btn) return;
    setActiveTabUI(btn);
    state.sportFilter = "all";
    loadTab(btn.dataset.spTab);
    syncEasySoccerData();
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
      syncEasySoccerData();
    });
  }

  els.chips.addEventListener("click", (e) => {
    const chip = e.target.closest(".sp-chip");
    if (!chip) return;
    state.sportFilter = chip.dataset.sport;
    els.chips.querySelectorAll(".sp-chip").forEach((c) => c.classList.remove("active"));
    chip.classList.add("active");
    persistState();
    if (!state.currentModal && !state.pendingMatchRestore) syncSportsUrl(null);
    renderCards();
  });

  els.search.addEventListener("input", (e) => {
    state.searchQuery = e.target.value;
    renderCards();
  });

  if (els.toggleView) {
    els.toggleView.addEventListener("click", () => {
      state.gridMode = !state.gridMode;
      els.list.classList.toggle("sp-grid-mode", state.gridMode);
      els.toggleView.classList.toggle("active", state.gridMode);
      els.toggleView.textContent = state.gridMode ? "Strip View" : "View All";
    });
  }

  if (els.refreshBtn) {
    els.refreshBtn.addEventListener("click", () => {
      loadTab(state.tab, false);
      syncEasySoccerData();
    });
  }
  if (els.scrollPrev) els.scrollPrev.addEventListener("click", () => els.list.scrollBy({ left: -620, behavior: "smooth" }));
  if (els.scrollNext) els.scrollNext.addEventListener("click", () => els.list.scrollBy({ left: 620, behavior: "smooth" }));

  els.mirrorSelect.addEventListener("change", () => {
    const newHost = els.mirrorSelect.value;
    state.activeS1Host = newHost;
    persistState();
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

  // Live 1-second MM:SS ticker + background score/feed sync
  setInterval(tickLiveTimers, 1000);
  setInterval(() => {
    if (document.visibilityState === "visible" && state.tab !== "replays") {
      loadTab(state.tab, true);
    }
  }, 15000);
  setInterval(() => {
    if (document.visibilityState === "visible" && state.tab !== "replays") {
      syncEasySoccerData();
    }
  }, 25000);

  // Restore saved tab UI & re-open match immediately on refresh (works for S1, S1-replay, and S2!)
  populateMirrorSelect();
  const initTabBtn = els.tabs.querySelector(`[data-sp-tab="${state.tab}"]`);
  if (initTabBtn) setActiveTabUI(initTabBtn);
  renderCalendarStrip();

  const savedMatch = savedInit.openMatch;
  let restoredNow = false;

  if (urlMatchId) {
    if (savedMatch && String(savedMatch.id) === String(urlMatchId)) {
      const restored = Object.assign({}, savedMatch);
      if (urlCh) restored.savedCh = urlCh;
      if (urlSrc !== null && urlSrc !== "") restored.savedSrcIdx = Number(urlSrc) || 0;
      openSportsModal(restored);
      restoredNow = true;
    } else if (!urlProvider || urlProvider.startsWith("s1")) {
      // Open S1 / S1-replay match immediately even if storage was empty (new tab / mobile discard)
      const prov = urlProvider || "s1";
      openSportsModal({
        provider: prov,
        id: String(urlMatchId),
        title: "Loading match...",
        league: "Live Sports",
        live: prov !== "s1-replay",
        isReplay: prov === "s1-replay",
        savedCh: urlCh || null,
        channels: []
      });
      restoredNow = true;
    }
  } else if (savedMatch) {
    // Only clear stale openMatch if URL has no ?match=
    persistState({ openMatch: null });
  }

  async function resolveS2MatchById(matchId) {
    for (const ep of ["/matches/live", "/matches/all-today"]) {
      try {
        const payload = await fetchS2Json(ep);
        const foundRaw = extractList(payload).find((m) => String(m.id) === String(matchId));
        if (foundRaw) {
          const mapped = mapS2Event(foundRaw, ep === "/matches/live");
          if (urlSrc !== null && urlSrc !== "") mapped.savedSrcIdx = Number(urlSrc) || 0;
          return mapped;
        }
      } catch (_) {}
    }
    return null;
  }

  syncEasySoccerData();
  loadTab(state.tab, false).then(async () => {
    if (restoredNow || !urlMatchId) {
      state.pendingMatchRestore = false;
      return;
    }
    const found = state.items.find((m) => String(m.id) === String(urlMatchId));
    if (found) {
      const toOpen = Object.assign({}, found);
      if (urlCh) toOpen.savedCh = urlCh;
      if (urlSrc !== null && urlSrc !== "") toOpen.savedSrcIdx = Number(urlSrc) || 0;
      openSportsModal(toOpen);
    } else if (urlProvider === "s2") {
      const s2Match = await resolveS2MatchById(urlMatchId);
      state.pendingMatchRestore = false;
      if (s2Match) openSportsModal(s2Match);
    } else {
      openSportsModal({
        provider: urlProvider || "s1",
        id: String(urlMatchId),
        title: "Live Match",
        league: "Live Sports",
        live: urlProvider !== "s1-replay",
        isReplay: urlProvider === "s1-replay",
        savedCh: urlCh || null,
        channels: []
      });
    }
  });
})();
