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

  const state = {
    activeS2Host: S2_HOSTS[0],
    useS2Proxy: false,
    tab: "s1-live",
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
      payload.streams ||
      payload.channels ||
      payload.items ||
      payload.data ||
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

  async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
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

  async function fetchS1Json(path) {
    return fetchJsonWithTimeout(`/api/sports?s=1&path=${encodeURIComponent(path)}`, 7500);
  }

  async function fetchS2Json(path) {
    if (state.useS2Proxy) {
      return fetchJsonWithTimeout(`/api/sports?s=2&path=${encodeURIComponent(path)}`, 7000);
    }

    const ordered = [state.activeS2Host, ...S2_HOSTS.filter((h) => h !== state.activeS2Host)];
    for (const host of ordered.slice(0, 3)) {
      try {
        const data = await fetchJsonWithTimeout(`${host}${path}`, 4000);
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
      return await fetchJsonWithTimeout(`${S3_API}${path}`, 4500);
    } catch (_) {
      return fetchJsonWithTimeout(`/api/sports?s=3&path=${encodeURIComponent(`/api${path}`)}`, 6500);
    }
  }

  function populateMirrorSelect() {
    els.mirrorSelect.innerHTML = S2_HOSTS.map((h, i) => {
      return `<option value="${esc(h)}" ${h === state.activeS2Host ? "selected" : ""}>Backup ${i + 1}</option>`;
    }).join("");
  }

  function showSkeletons() {
    els.list.innerHTML = Array(5).fill('<div class="sp-skeleton"></div>').join("");
  }

  function mapS1Event(m, forceLive = false) {
    const homeObj = typeof m.home === "object" && m.home ? m.home : (m.teams?.home || null);
    const awayObj = typeof m.away === "object" && m.away ? m.away : (m.teams?.away || null);

    const home = homeObj?.name || m.home_name || m.home_team || (typeof m.home === "string" ? m.home : "");
    const away = awayObj?.name || m.away_name || m.away_team || (typeof m.away === "string" ? m.away : "");
    const hasTwoTeams = Boolean(home && away);

    const slug = String(m.slug || m.id || m.event_id || "");
    const title = m.title || m.name || (hasTwoTeams ? `${home} vs ${away}` : home || "Live Event");

    const rawSport = typeof m.sport === "object" ? (m.sport?.name || m.sport?.slug) : (m.sport || m.category);
    const rawLeague = typeof m.league === "object" ? m.league?.name : (m.league || m.competition?.name || m.tournament);

    const homeBadge = absUrl(
      homeObj?.logo || homeObj?.badge || homeObj?.crest || m.home_logo || m.home_badge || "",
      S1_ORIGIN
    );
    const awayBadge = absUrl(
      awayObj?.logo || awayObj?.badge || awayObj?.crest || m.away_logo || m.away_badge || "",
      S1_ORIGIN
    );
    const leagueBadge = absUrl(
      (typeof m.league === "object" ? m.league?.logo || m.league?.badge : "") || m.league_logo || m.league_badge || "",
      S1_ORIGIN
    );

    let score = "";
    if (typeof m.score === "string" && m.score.trim()) {
      score = m.score.trim();
    } else if (m.score && typeof m.score === "object" && m.score.home != null && m.score.away != null) {
      score = `${m.score.home} - ${m.score.away}`;
    } else if (homeObj?.score != null && awayObj?.score != null) {
      score = `${homeObj.score} - ${awayObj.score}`;
    } else if (m.home_score != null && m.away_score != null) {
      score = `${m.home_score} - ${m.away_score}`;
    }

    const statusStr = String(m.status || m.state || "").toLowerCase();
    const isLive =
      forceLive ||
      Boolean(m.live || m.is_live || m.isLive) ||
      ["live", "in", "in_play", "inplay", "inprogress", "1h", "2h", "ht"].includes(statusStr);

    const kickoffMs = toMs(m.start_time || m.startTime || m.kickoff || m.date || m.time || 0);
    const streamCount = Number(
      m.stream_count || m.streams_count || m.channel_count || (Array.isArray(m.streams) ? m.streams.length : 0)
    );

    return {
      provider: "s1",
      id: slug,
      slug,
      home,
      away,
      hasTwoTeams,
      title,
      sport: String(rawSport || "Sports").toLowerCase(),
      league: String(rawLeague || rawSport || "Live Sports"),
      homeBadge,
      awayBadge,
      leagueBadge,
      kickoffMs,
      live: isLive,
      minute: m.minute || m.clock || m.elapsed || null,
      score,
      channelCount: streamCount,
      watching: Number(m.watching || m.viewers || 0),
      embedUrl: m.embed_url || m.embedUrl || "",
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
      sport: (m.sport || "Sports").toLowerCase(),
      league: m.league || m.sport || "Live Sports",
      homeBadge: rewriteS2Url(m.home_badge),
      awayBadge: rewriteS2Url(m.away_badge),
      leagueBadge: rewriteS2Url(m.league_badge),
      kickoffMs: toMs(m.kickoff || 0),
      live: Boolean(m.live) || String(m.status || "").toUpperCase() === "LIVE",
      minute: m.minute,
      score: m.score,
      channelCount: Number(m.channel_count || channels.length || 0),
      channels,
      watching: Number(m.watching || 0),
      isReplay
    };
  }

  async function loadTab(tab, silent = false) {
    state.tab = tab;
    if (!silent) {
      els.counter.textContent = "Loading...";
      showSkeletons();
    }

    try {
      if (tab === "s1-live" || tab === "s1-today") {
        let path = "/api/events/live?view=list";
        if (tab === "s1-today") {
          const now = new Date();
          const pad = (n) => (n < 10 ? "0" : "") + n;
          const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
          const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
          path = `/api/events?date=${encodeURIComponent(date)}&tz=${encodeURIComponent(tz)}&limit=500&view=list`;
        }

        const payload = await fetchS1Json(path);
        const raw = extractList(payload);
        state.items = raw
          .map((m) => mapS1Event(m, tab === "s1-live"))
          .sort((a, b) => {
            if (a.live !== b.live) return a.live ? -1 : 1;
            if (b.watching !== a.watching) return b.watching - a.watching;
            return a.kickoffMs - b.kickoffMs;
          });
      } else if (tab === "s3-live") {
        const payload = await fetchS3Json("/matches/live");
        const raw = extractList(payload);
        state.items = raw.map((m) => ({
          provider: "s3",
          id: String(m.id),
          hasTwoTeams: false,
          title: m.title || "Live Event",
          sport: (m.category || "Sports").toLowerCase(),
          league: (m.league || m.category || "Sports").toUpperCase(),
          kickoffMs: toMs(m.date || 0),
          live: true,
          sources: Array.isArray(m.sources) ? m.sources : [],
          watchUrl: m.watch_url || m.embed_url || "",
          isReplay: false
        }));
      } else {
        const isReplay = tab === "replays";
        let endpoint = "/api/v1/live";
        if (tab === "s2-today") endpoint = "/api/v1/schedule?watchable=1";
        if (isReplay) endpoint = "/api/v1/replays";

        let payload = await fetchS2Json(endpoint);
        let raw = extractList(payload);

        if (tab === "s2-live" && raw.length === 0 && !silent) {
          const todayBtn = els.tabs.querySelector('[data-sp-tab="s2-today"]');
          if (todayBtn) setActiveTabUI(todayBtn);
          state.tab = "s2-today";
          payload = await fetchS2Json("/api/v1/schedule?watchable=1");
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
        els.list.innerHTML = `<div class="sp-empty">Could not load this server right now. Switch tabs above or click <strong>Refresh</strong>.</div>`;
      }
    }
  }

  function updateCounter() {
    const liveCount = state.items.filter((i) => i.live).length;
    if (state.tab === "replays") {
      els.counter.textContent = `${state.items.length} Replays`;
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

    const priority = ["cricket", "soccer", "football", "basketball", "fighting", "ice hockey"];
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
      els.list.innerHTML = `<div class="sp-empty">No matches found for this filter. Try another sport chip or tab.</div>`;
      return;
    }

    els.list.innerHTML = filtered
      .map((m, idx) => {
        const statusHtml = m.isReplay
          ? `<span class="sp-status-pill replay">REPLAY</span>`
          : m.live
            ? `<span class="sp-status-pill live"><span class="sp-dot"></span> LIVE${m.minute ? ` ${esc(m.minute)}` : ""}</span>`
            : `<span class="sp-status-pill">${esc(formatKickoff(m.kickoffMs))}</span>`;

        if (!m.hasTwoTeams) {
          const srcCount = m.provider === "s3" ? m.sources.length : m.channelCount;
          const footLeft = srcCount
            ? `${srcCount} stream${srcCount > 1 ? "s" : ""}${m.watching ? ` · ${m.watching} watching` : ""}`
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
      })
      .join("");

    els.list.querySelectorAll(".sp-card").forEach((card) => {
      card.addEventListener("click", () => {
        const match = filtered[Number(card.dataset.idx)];
        if (match) openSportsModal(match);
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
          ${ch.playing ? `<span class="sp-ch-online" title="Active stream"></span>` : ""}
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
        const host = els.mirrorSelect.value || state.activeS2Host;
        const nextUrl = chId
          ? `${host}${embedPath}?ch=${encodeURIComponent(chId)}`
          : `${host}${embedPath}`;
        state.currentModal.currentUrl = nextUrl;
        els.iframe.src = nextUrl;
      });
    });
  }

  async function openS1Modal(match) {
    els.mirrorSelect.style.display = "none";
    els.channelsHeading.textContent = "Available Streams";
    els.channelsGrid.innerHTML = `<span style="color:#8f99b3;font-size:12.5px;">Loading streams...</span>`;

    const fallbackUrl = match.embedUrl || `${S1_ORIGIN}/play/${encodeURIComponent(match.slug)}`;
    state.currentModal = { provider: "s1", id: match.id, currentUrl: fallbackUrl };

    try {
      const watchData = await fetchS1Json(
        `/api/events/${encodeURIComponent(match.slug)}/watch?lang=en&country=IN`
      );
      if (!state.currentModal || state.currentModal.id !== match.id) return;

      const rawStreams = extractList(watchData);
      const embedStreams = rawStreams
        .map((s, i) => {
          const url = s.embed_url || s.embedUrl || s.iframe_url || s.iframe || s.watch_url || s.url || "";
          const name = s.channel || s.name || `Stream ${i + 1}`;
          const lang = s.lang || s.language || "";
          const quality = s.quality || (s.hd ? "HD" : "");
          return { url: absUrl(url, S1_ORIGIN), name, lang, quality };
        })
        .filter((s) => s.url && !s.url.includes(".m3u8"));

      if (embedStreams.length) {
        state.currentModal.currentUrl = embedStreams[0].url;
        els.iframe.src = embedStreams[0].url;

        els.channelsGrid.innerHTML = embedStreams
          .map(
            (s, i) => `
          <button type="button" class="sp-ch-btn ${i === 0 ? "active" : ""}" data-s1-idx="${i}">
            <span class="sp-ch-online"></span>
            <span>${esc(s.name)}</span>
            ${s.quality ? `<span class="sp-ch-q">${esc(s.quality)}</span>` : ""}
            ${s.lang ? `<span style="opacity:0.75;">· ${esc(s.lang)}</span>` : ""}
          </button>
        `
          )
          .join("");

        els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            els.channelsGrid.querySelectorAll(".sp-ch-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            const chosen = embedStreams[Number(btn.dataset.s1Idx)];
            state.currentModal.currentUrl = chosen.url;
            els.iframe.src = chosen.url;
          });
        });
        return;
      }
    } catch (_) {}

    els.iframe.src = fallbackUrl;
    els.channelsGrid.innerHTML = `<button type="button" class="sp-ch-btn active">Default Stream</button>`;
  }

  async function openSportsModal(match) {
    els.modal.classList.add("open");
    document.body.style.overflow = "hidden";

    els.modalLeague.textContent = match.league || "Live Sports";
    els.modalTitle.textContent = match.title;
    els.modalBadge.style.display = match.live ? "inline-flex" : "none";

    if (match.provider === "s1") {
      return openS1Modal(match);
    }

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
  loadTab("s1-live", false);
})();
