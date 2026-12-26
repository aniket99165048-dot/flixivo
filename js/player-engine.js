(() => {
  "use strict";

  const CDN_SCRIPTS = [
    {
      global: "Hls",
      src: "https://cdn.jsdelivr.net/npm/hls.js@1.7.4/dist/hls.min.js"
    },
    {
      global: "Artplayer",
      src: "https://cdn.jsdelivr.net/npm/artplayer@5.4.0/dist/artplayer.js"
    },
    {
      global: "artplayerPluginHlsControl",
      src: "https://cdn.jsdelivr.net/npm/artplayer-plugin-hls-control@1.1.0/dist/artplayer-plugin-hls-control.js"
    }
  ];

  const STORAGE_SOURCE = "fx_source_id";
  const STORAGE_AUTONEXT = "fx_autonext";
  const STORAGE_FORCE_AVC = "fx_force_avc";
  const STORAGE_WORKING_ONLY = "fx_working_only";
  const STORAGE_STRICT_NOPOPUP = "fx_strict_nopopup";

  // 5-minute client-side metadata health cache keyed by "movie:id" or "tv:id:s:e"
  const healthCache = new Map();

  const state = {
    art: null,
    hls: null,
    nativeVideo: null,
    libsPromise: null,
    ctx: null,
    candidates: [],
    activeId: null,
    failedIds: new Set(),
    failoverAttempts: 0,
    lastPlaybackPosSec: 0,
    stallTimer: null,
    blackScreenTimer: null,
    autoNextTimer: null,
    progressInterval: null,
    forceAvc: localStorage.getItem(STORAGE_FORCE_AVC) === "1",
    autoNextEnabled: localStorage.getItem(STORAGE_AUTONEXT) !== "0",
    workingOnly: localStorage.getItem(STORAGE_WORKING_ONLY) !== "0",
    strictNoPopup: localStorage.getItem(STORAGE_STRICT_NOPOPUP) === "1",
    embedActive: false,
    hevcSafe: true,
    sessionToken: 0,
    userPickedManually: false,
    lastCheckedAt: null,
    callbacks: {
      onNextEpisode: null,
      hasNextEpisode: null,
      getNextEpisodeInfo: null,
      onProgress: null,
      onToast: null
    }
  };

  const dom = {
    mount: document.getElementById("artplayer-mount"),
    facade: document.getElementById("player-facade"),
    facadeStatus: document.getElementById("player-facade-status"),
    pickerBtn: document.getElementById("source-picker-btn"),
    pickerMenu: document.getElementById("source-picker-menu"),
    activeDot: document.getElementById("active-source-dot"),
    activeLabel: document.getElementById("active-source-label"),
    activeBadge: document.getElementById("active-source-badge"),
    sourceSearch: document.getElementById("source-search"),
    sourceList: document.getElementById("source-list"),
    recheckBtn: document.getElementById("source-recheck-btn"),
    workingOnlyToggle: document.getElementById("source-working-only"),
    lastCheckedEl: document.getElementById("source-last-checked"),
    statusPill: document.getElementById("source-status-pill"),
    nextServerBtn: document.getElementById("next-server-btn"),
    pipBtn: document.getElementById("pip-btn"),
    codecFixBtn: document.getElementById("codec-fix-btn"),
    noPopupBtn: document.getElementById("nopopup-btn"),
    autoNextToggle: document.getElementById("autonext-toggle"),
    autoNextOverlay: document.getElementById("autonext-overlay"),
    autoNextThumb: document.getElementById("autonext-thumb"),
    autoNextTitle: document.getElementById("autonext-title"),
    autoNextSec: document.getElementById("autonext-sec"),
    autoNextCancel: document.getElementById("autonext-cancel"),
    autoNextNow: document.getElementById("autonext-now")
  };

  // Facade optimization: preconnect to jsDelivr only when hovering media cards/Hero Play
  document.addEventListener("pointerover", (e) => {
    if (!e.target || !e.target.closest || !e.target.closest(".card, #hero-play")) return;
    if (document.getElementById("fx-cdn-preconnect")) return;
    const link = document.createElement("link");
    link.id = "fx-cdn-preconnect";
    link.rel = "preconnect";
    link.href = "https://cdn.jsdelivr.net";
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }, { passive: true });

  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing && existing.dataset.loaded === "1") return resolve();
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.crossOrigin = "anonymous";
      s.onload = () => { s.dataset.loaded = "1"; resolve(); };
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }

  function ensurePlayerLibs() {
    if (state.libsPromise) return state.libsPromise;
    state.libsPromise = Promise.all(
      CDN_SCRIPTS.map((item) => (window[item.global] ? Promise.resolve() : loadScriptOnce(item.src)))
    ).catch((err) => {
      state.libsPromise = null;
      throw err;
    });
    return state.libsPromise;
  }

  // Feature-based codec & platform checks (never relies on UA alone)
  async function detectCodecCapabilities() {
    const isAndroid = /Android/i.test(navigator.userAgent);
    let hevcOk = false;

    try {
      const mse = window.MediaSource || window.ManagedMediaSource;
      const mseHevc = Boolean(
        mse && typeof mse.isTypeSupported === "function" &&
        mse.isTypeSupported('video/mp4; codecs="hvc1.1.6.L93.B0"')
      );

      if (mseHevc && navigator.mediaCapabilities && navigator.mediaCapabilities.decodingInfo) {
        const info = await navigator.mediaCapabilities.decodingInfo({
          type: "media-source",
          video: {
            contentType: 'video/mp4; codecs="hvc1.1.6.L93.B0"',
            width: 1920,
            height: 1080,
            bitrate: 4000000,
            framerate: 30
          }
        });
        hevcOk = Boolean(info.supported && (!isAndroid || (info.smooth && info.powerEfficient)));
      } else {
        hevcOk = mseHevc && !isAndroid;
      }
    } catch (_) {
      hevcOk = false;
    }

    state.hevcSafe = hevcOk && !state.forceAvc;
    syncCodecButtonUI();
  }

  function syncCodecButtonUI() {
    if (!dom.codecFixBtn) return;
    dom.codecFixBtn.classList.toggle("active", state.forceAvc);
    dom.codecFixBtn.textContent = state.forceAvc ? "✓ H.264 Forced" : "Force H.264";
  }

  function syncNoPopupButtonUI() {
    if (!dom.noPopupBtn) return;
    dom.noPopupBtn.classList.toggle("active", state.strictNoPopup);
    dom.noPopupBtn.textContent = state.strictNoPopup ? "✓ No-Popup ON" : "No-Popup Mode";
  }

  function isAppleNativeHlsPreferred(videoEl) {
    const canNative = Boolean(videoEl && typeof videoEl.canPlayType === "function" && videoEl.canPlayType("application/vnd.apple.mpegurl"));
    const hasStandardMSE = Boolean(window.MediaSource);
    const hasTouch = navigator.maxTouchPoints > 0;
    // Prefer native Apple HLS when Safari lacks standard MediaSource (iPhone/iPad)
    return canNative && !hasStandardMSE && hasTouch;
  }

  function isLowMemoryDevice() {
    return typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 4;
  }

  function getActiveVideoElement() {
    if (state.art && state.art.video) return state.art.video;
    if (state.nativeVideo) return state.nativeVideo;
    return null;
  }

  // Native Picture-in-Picture feature detection (gracefully hides on unsupported iOS/browsers)
  function isPipSupportedForVideo(video) {
    if (!video) return false;
    if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === "function" && !video.disablePictureInPicture) {
      return true;
    }
    if (typeof video.webkitSupportsPresentationMode === "function" && video.webkitSupportsPresentationMode("picture-in-picture")) {
      return true;
    }
    return false;
  }

  function syncPipButton() {
    if (!dom.pipBtn) return;
    const video = getActiveVideoElement();
    const supported = isPipSupportedForVideo(video);
    dom.pipBtn.style.display = supported ? "inline-flex" : "none";
    const active = Boolean(document.pictureInPictureElement || (video && video.webkitPresentationMode === "picture-in-picture"));
    dom.pipBtn.classList.toggle("active", active);
    dom.pipBtn.textContent = active ? "Exit PiP" : "PiP";
  }

  async function togglePictureInPicture() {
    const video = getActiveVideoElement();
    if (!video || !isPipSupportedForVideo(video)) {
      notifyToast("Picture-in-Picture is not supported in this browser or embed.");
      return;
    }
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (typeof video.requestPictureInPicture === "function") {
        await video.requestPictureInPicture();
      } else if (typeof video.webkitSetPresentationMode === "function") {
        const nextMode = video.webkitPresentationMode === "picture-in-picture" ? "inline" : "picture-in-picture";
        video.webkitSetPresentationMode(nextMode);
      }
      syncPipButton();
    } catch (_) {
      notifyToast("Start video playback first to enter Picture-in-Picture.");
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function formatTimeShort(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    } catch (_) {
      return "";
    }
  }

  function statusRank(st) {
    if (st === "green") return 0;
    if (st === "yellow") return 1;
    return 2;
  }

  function formatLabel(format) {
    if (format === "direct-hls") return "Direct HLS · Ad-Free";
    if (format === "direct-mp4") return "Direct MP4 · Ad-Free";
    if (format === "third-party-embed") return "3rd-Party Embed";
    if (format === "offline") return "Offline";
    if (format === "unsupported") return "Unsupported";
    return "Unverified";
  }

  // Probe direct HLS/MP4 URLs; CORS-blocked responses become "yellow" (never falsely "red")
  async function probeDirectUrl(url, kind, timeoutMs) {
    const cfg = window.FlixivoSources || {};
    const t0 = performance.now();
    const checkedAt = new Date().toISOString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      if (cfg.HEALTH_WORKER_URL) {
        const res = await fetch(
          `${cfg.HEALTH_WORKER_URL}?url=${encodeURIComponent(url)}`,
          { signal: controller.signal, cache: "no-store" }
        );
        const json = await res.json();
        return {
          status: json.status || (json.ok ? "green" : "red"),
          httpStatus: json.httpStatus || res.status,
          latencyMs: Math.round(json.latencyMs || (performance.now() - t0)),
          reason: json.reason || (json.ok ? "Worker probe OK" : "Worker probe failed"),
          checkedAt: json.checkedAt || checkedAt
        };
      }

      const method = kind === "mp4" ? "HEAD" : "GET";
      const res = await fetch(url, { method, signal: controller.signal, cache: "no-store" });
      const latencyMs = Math.round(performance.now() - t0);
      if (res.ok || res.status === 206) {
        return {
          status: "green",
          httpStatus: res.status,
          latencyMs,
          reason: "Manifest reachable (playback verified on start)",
          checkedAt
        };
      }
      if (res.status === 403 || res.status === 429) {
        return { status: "yellow", httpStatus: res.status, latencyMs, reason: `Restricted (HTTP ${res.status})`, checkedAt };
      }
      return { status: "red", httpStatus: res.status, latencyMs, reason: `HTTP ${res.status}`, checkedAt };
    } catch (err) {
      const latencyMs = Math.round(performance.now() - t0);
      if (err && err.name === "AbortError") {
        return { status: "red", httpStatus: 0, latencyMs, reason: "Probe timed out", checkedAt };
      }
      // Browser fetch TypeError is commonly CORS-blocked even when video/HLS may still attempt load -> mark YELLOW
      return { status: "yellow", httpStatus: 0, latencyMs, reason: "CORS / unverified probe", checkedAt };
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchAuthorizedDirectStreams(ctx) {
    const cfg = window.FlixivoSources || {};
    if (!cfg.DIRECT_CATALOG_API || !ctx || !ctx.id) return [];
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const qs = new URLSearchParams({
        type: ctx.mediaType === "tv" ? "tv" : "movie",
        id: String(ctx.id)
      });
      if (ctx.mediaType === "tv") {
        qs.set("s", String(ctx.season || 1));
        qs.set("e", String(ctx.episode || 1));
      }
      const res = await fetch(`${cfg.DIRECT_CATALOG_API}?${qs.toString()}`, { signal: controller.signal });
      if (!res.ok) return [];
      const data = await res.json();
      if (!data || !Array.isArray(data.streams)) return [];
      return data.streams
        .filter((s) => s && s.url && (s.kind === "hls" || s.kind === "mp4"))
        .map((s, idx) => ({
          id: s.id || `direct-${idx + 1}`,
          name: s.name || `Direct Stream ${idx + 1}`,
          group: s.group || "Direct Ad-Free Streams",
          lang: s.lang || "Original",
          quality: s.quality || "Auto HD",
          resolution: s.resolution || "",
          format: s.kind === "mp4" ? "direct-mp4" : "direct-hls",
          kind: s.kind,
          codecHint: s.codecHint || "avc1",
          adFreeGuaranteed: true,
          async resolve() {
            return {
              url: s.url,
              kind: s.kind,
              format: s.kind === "mp4" ? "direct-mp4" : "direct-hls",
              subtitles: Array.isArray(s.subtitles) ? s.subtitles : []
            };
          }
        }));
    } catch (_) {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  async function resolveAllAdapters(ctx, token) {
    const cfg = window.FlixivoSources || { adapters: [] };
    const timeoutMs = cfg.PROBE_TIMEOUT_MS || 3500;
    const savedId = localStorage.getItem(STORAGE_SOURCE);

    const dynamicDirect = await fetchAuthorizedDirectStreams(ctx);
    if (token !== state.sessionToken) return [];

    const allAdapters = [...dynamicDirect, ...(cfg.adapters || [])];

    const results = await Promise.all(
      allAdapters.map(async (adapter, idx) => {
        try {
          const resolved = await adapter.resolve(ctx);
          if (!resolved || !resolved.url) {
            return {
              adapter,
              idx,
              resolved: null,
              format: "offline",
              status: "red",
              latencyMs: null,
              reason: "No stream URL returned",
              checkedAt: new Date().toISOString()
            };
          }
          const kind = resolved.kind || adapter.kind || "embed";
          const format =
            resolved.format ||
            adapter.format ||
            (kind === "hls" ? "direct-hls" : kind === "mp4" ? "direct-mp4" : "third-party-embed");

          if (kind === "embed") {
            return {
              adapter,
              idx,
              resolved,
              format: "third-party-embed",
              status: "yellow",
              latencyMs: null,
              reason: "Checking reachability...",
              checkedAt: null
            };
          }

          if (adapter.codecHint === "hvc1" && !state.hevcSafe) {
            return {
              adapter,
              idx,
              resolved,
              format,
              status: "yellow",
              latencyMs: null,
              reason: "HEVC deprioritized on device",
              checkedAt: new Date().toISOString()
            };
          }

          const check = await probeDirectUrl(resolved.url, kind, timeoutMs);
          return {
            adapter,
            idx,
            resolved,
            format,
            status: check.status,
            latencyMs: check.latencyMs,
            reason: check.reason,
            checkedAt: check.checkedAt
          };
        } catch (_) {
          return {
            adapter,
            idx,
            resolved: null,
            format: "offline",
            status: "red",
            latencyMs: null,
            reason: "Resolver error",
            checkedAt: new Date().toISOString()
          };
        }
      })
    );

    if (token !== state.sessionToken) return [];

    const ordered = sortCandidates(results, savedId);
    state.candidates = ordered;
    updateStatusPill();
    renderSourceMenu();
    return ordered;
  }

  function sortCandidates(list, preferredId) {
    return list.slice().sort((a, b) => {
      const aDirect = a.format === "direct-hls" || a.format === "direct-mp4";
      const bDirect = b.format === "direct-hls" || b.format === "direct-mp4";
      if (aDirect !== bDirect) return aDirect && a.status !== "red" ? -1 : bDirect && b.status !== "red" ? 1 : 0;

      if (preferredId) {
        if (a.adapter.id === preferredId && a.status !== "red") return -1;
        if (b.adapter.id === preferredId && b.status !== "red") return 1;
      }

      const rDiff = statusRank(a.status) - statusRank(b.status);
      if (rDiff !== 0) return rDiff;

      if (a.status === "green" && b.status === "green" && typeof a.latencyMs === "number" && typeof b.latencyMs === "number") {
        return a.latencyMs - b.latencyMs;
      }
      return a.idx - b.idx;
    });
  }

  function getHealthCacheKey(ctx) {
    if (!ctx || !ctx.id) return "";
    return ctx.mediaType === "tv" ? `tv:${ctx.id}:${ctx.season || 1}:${ctx.episode || 1}` : `movie:${ctx.id}`;
  }

  async function runServerHealthCheck(ctx, token, forceFresh = false) {
    const cfg = window.FlixivoSources || {};
    const healthApi = cfg.HEALTH_API_URL || "/api/check-sources";
    const ttlMs = cfg.HEALTH_CACHE_TTL_MS || 5 * 60 * 1000;
    if (!ctx || !ctx.id) return;

    const cacheKey = getHealthCacheKey(ctx);
    const cached = !forceFresh ? healthCache.get(cacheKey) : null;
    if (cached && Date.now() - cached.savedAt < ttlMs) {
      applyHealthResults(cached.data, token);
      return;
    }

    if (dom.statusPill) dom.statusPill.textContent = "Checking servers...";

    const qs = new URLSearchParams({
      type: ctx.mediaType === "tv" ? "tv" : "movie",
      id: String(ctx.id)
    });
    if (ctx.mediaType === "tv") {
      qs.set("s", String(ctx.season || 1));
      qs.set("e", String(ctx.episode || 1));
    }
    if (forceFresh) qs.set("fresh", "1");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7500);

    try {
      const res = await fetch(`${healthApi}?${qs.toString()}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (token !== state.sessionToken || !data || !data.results) return;

      healthCache.set(cacheKey, { savedAt: Date.now(), data });
      applyHealthResults(data, token);
    } catch (_) {
      if (token !== state.sessionToken) return;
      state.candidates.forEach((cand) => {
        if (cand.format === "third-party-embed" && cand.reason === "Checking reachability...") {
          cand.status = "yellow";
          cand.reason = "Probe unavailable (may still play)";
        }
      });
      updateStatusPill();
      renderSourceMenu();
    } finally {
      clearTimeout(timer);
    }
  }

  function applyHealthResults(data, token) {
    if (token !== state.sessionToken || !data || !data.results) return;
    state.lastCheckedAt = data.checkedAt || new Date().toISOString();

    state.candidates.forEach((cand) => {
      const r = data.results[cand.adapter.id];
      if (!r) return;
      cand.status = r.status || (r.ok ? "green" : "red");
      cand.latencyMs = typeof r.ms === "number" ? r.ms : null;
      cand.reason = r.reason || "";
      cand.checkedAt = r.checkedAt || state.lastCheckedAt;
      if (cand.status === "red") {
        state.failedIds.add(cand.adapter.id);
      }
    });

    if (dom.lastCheckedEl && state.lastCheckedAt) {
      dom.lastCheckedEl.textContent = `Checked ${formatTimeShort(state.lastCheckedAt)}`;
    }

    const activeCand = state.candidates.find((c) => c.adapter.id === state.activeId);
    updateStatusPill();
    renderSourceMenu();

    if (activeCand) {
      if (activeCand.status === "red" && !state.userPickedManually) {
        triggerFailover("Server offline", token);
        return;
      }
      setActiveHeaderUI(activeCand);
    }
  }

  function updateStatusPill() {
    if (!dom.statusPill) return;
    const total = state.candidates.length;
    const green = state.candidates.filter((c) => c.status === "green" && !state.failedIds.has(c.adapter.id)).length;
    const yellow = state.candidates.filter((c) => c.status === "yellow" && !state.failedIds.has(c.adapter.id)).length;
    const activeCand = state.candidates.find((c) => c.adapter.id === state.activeId);
    const isDirect = activeCand && (activeCand.format === "direct-hls" || activeCand.format === "direct-mp4");

    if (isDirect) {
      dom.statusPill.textContent = `✓ Ad-Free Direct · ${green + yellow}/${total}`;
      dom.statusPill.className = "source-status-pill is-adfree";
    } else if (green > 0) {
      dom.statusPill.textContent = `● ${green} Green · ${yellow} Unverified`;
      dom.statusPill.className = "source-status-pill";
    } else {
      dom.statusPill.textContent = `${total} Sources`;
      dom.statusPill.className = "source-status-pill";
    }
  }

  function setActiveHeaderUI(cand, statusOverride) {
    if (!dom.activeLabel) return;
    if (!cand) {
      dom.activeDot.className = "src-dot red";
      dom.activeLabel.textContent = "Playback unavailable";
      dom.activeBadge.textContent = "NONE";
      return;
    }
    const st = statusOverride || cand.status || "yellow";
    dom.activeDot.className = `src-dot ${st}`;
    const ping = typeof cand.latencyMs === "number" && cand.latencyMs < 9000 ? ` · ${cand.latencyMs}ms` : "";
    dom.activeLabel.textContent = `${cand.adapter.name}${ping}`;
    if (cand.format === "direct-hls") dom.activeBadge.textContent = "HLS";
    else if (cand.format === "direct-mp4") dom.activeBadge.textContent = "MP4";
    else dom.activeBadge.textContent = "EMBED";
  }

  function renderSourceMenu() {
    if (!dom.sourceList) return;
    const query = (dom.sourceSearch ? dom.sourceSearch.value : "").trim().toLowerCase();
    const groups = new Map();

    const displayList = sortCandidates(state.candidates, null);
    const hasNonRed = displayList.some((c) => c.status !== "red" && !state.failedIds.has(c.adapter.id));

    displayList.forEach((cand) => {
      const a = cand.adapter;
      const isRed = state.failedIds.has(a.id) || cand.status === "red";
      if (state.workingOnly && hasNonRed && isRed && a.id !== state.activeId) return;

      const hay = `${a.name} ${a.group || ""} ${a.lang || ""} ${a.quality || ""} ${cand.format || ""}`.toLowerCase();
      if (query && !hay.includes(query)) return;

      const g = a.group || "Available Sources";
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(cand);
    });

    if (!groups.size) {
      dom.sourceList.innerHTML = `<div class="source-empty">No matching sources. Uncheck "Working only" or clear search.</div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    groups.forEach((list, groupName) => {
      const heading = document.createElement("div");
      heading.className = "source-group-title";
      heading.textContent = `${groupName} (${list.length})`;
      frag.appendChild(heading);

      list.forEach((cand) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "source-option";
        btn.setAttribute("role", "option");
        const isActive = cand.adapter.id === state.activeId;
        const isRed = state.failedIds.has(cand.adapter.id) || cand.status === "red";
        const effectiveStatus = isRed ? "red" : cand.status;

        if (isActive) btn.classList.add("active");
        if (isRed) btn.classList.add("is-failed");

        const pingText =
          typeof cand.latencyMs === "number" && cand.latencyMs < 9000
            ? `${cand.latencyMs}ms`
            : effectiveStatus === "red"
              ? "Offline"
              : "Unverified";

        const subInfo = [
          formatLabel(cand.format),
          cand.adapter.lang,
          cand.adapter.resolution || cand.adapter.quality
        ].filter(Boolean).join(" · ");

        btn.title = cand.reason || subInfo;
        btn.innerHTML = `
          <span class="src-dot ${effectiveStatus}"></span>
          <span class="source-opt-main">
            <strong>${escapeHtml(cand.adapter.name)}</strong>
            <small>${escapeHtml(subInfo)}</small>
            ${cand.reason && effectiveStatus !== "green" ? `<em class="source-opt-reason">${escapeHtml(cand.reason)}</em>` : ""}
          </span>
          <span class="source-opt-meta">${escapeHtml(pingText)}</span>
        `;

        btn.addEventListener("click", () => {
          closeSourceMenu();
          state.userPickedManually = true;
          state.failoverAttempts = 0;
          localStorage.setItem(STORAGE_SOURCE, cand.adapter.id);
          state.failedIds.delete(cand.adapter.id);
          saveCurrentPositionBeforeSwitch();
          mountCandidate(cand, state.sessionToken);
          notifyToast(`Switched to ${cand.adapter.name}`);
        });
        frag.appendChild(btn);
      });
    });

    dom.sourceList.innerHTML = "";
    dom.sourceList.appendChild(frag);
  }

  function closeSourceMenu() {
    if (!dom.pickerMenu || !dom.pickerBtn) return;
    dom.pickerMenu.hidden = true;
    dom.pickerBtn.setAttribute("aria-expanded", "false");
  }

  function clearWatchdogs() {
    clearTimeout(state.stallTimer);
    clearTimeout(state.blackScreenTimer);
    clearInterval(state.progressInterval);
    state.stallTimer = null;
    state.blackScreenTimer = null;
    state.progressInterval = null;
  }

  function clearAutoNext() {
    clearInterval(state.autoNextTimer);
    state.autoNextTimer = null;
    if (dom.autoNextOverlay) dom.autoNextOverlay.hidden = true;
  }

  function notifyToast(msg) {
    if (typeof state.callbacks.onToast === "function") state.callbacks.onToast(msg);
  }

  function saveCurrentPositionBeforeSwitch() {
    const v = getActiveVideoElement();
    if (v && Number.isFinite(v.currentTime) && v.currentTime > 2) {
      state.lastPlaybackPosSec = Math.floor(v.currentTime);
    }
  }

  function reportProgress(forceCompleted = false) {
    const v = getActiveVideoElement();
    if (!v || !Number.isFinite(v.currentTime) || typeof state.callbacks.onProgress !== "function") return;
    const duration = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
    const pos = Math.floor(v.currentTime);
    if (pos > 0) state.lastPlaybackPosSec = pos;
    const completed = forceCompleted || (duration > 0 && v.currentTime / duration >= 0.92);
    state.callbacks.onProgress({
      positionSec: pos,
      durationSec: Math.floor(duration),
      completed
    });
  }

  function showPlaybackUnavailable(message) {
    setActiveHeaderUI(null);
    updateStatusPill();
    if (dom.facade) {
      dom.facade.hidden = false;
      dom.facadeStatus.innerHTML = `
        <div class="facade-empty-box">
          <strong>${escapeHtml(message || "Playback is not currently available for this title.")}</strong>
          <span>${state.ctx && state.ctx.isUpcoming ? "This title is marked Upcoming and may not have streams until release." : "You can still watch the trailer, view cast details, save to My List, or pick another server."}</span>
        </div>
      `;
    }
  }

  function triggerFailover(reason, token) {
    if (token !== state.sessionToken) return;
    saveCurrentPositionBeforeSwitch();
    clearWatchdogs();

    if (state.activeId) {
      state.failedIds.add(state.activeId);
      const failedCand = state.candidates.find((c) => c.adapter.id === state.activeId);
      if (failedCand) {
        failedCand.status = "red";
        failedCand.reason = reason || "Playback failed";
      }
    }

    const maxRetries = (window.FlixivoSources && window.FlixivoSources.MAX_FAILOVER_ATTEMPTS) || 6;
    state.failoverAttempts += 1;
    renderSourceMenu();
    updateStatusPill();

    if (state.failoverAttempts > maxRetries) {
      showPlaybackUnavailable("Automatic failover stopped after checking multiple sources. Select another source manually or click ↻ Check.");
      notifyToast("Multiple sources failed — pick a server manually.");
      return;
    }

    const next = sortCandidates(
      state.candidates.filter((c) => c.resolved && c.resolved.url && !state.failedIds.has(c.adapter.id) && c.status !== "red"),
      null
    )[0];

    if (next) {
      notifyToast(`${reason} — switching to ${next.adapter.name}`);
      mountCandidate(next, token);
    } else {
      showPlaybackUnavailable("Playback is not currently available for this title.");
      notifyToast("No playable sources found right now.");
    }
  }

  function startAutoNextCountdown() {
    clearAutoNext();
    // Never activate auto-next for movies
    if (!state.autoNextEnabled || !state.ctx || state.ctx.mediaType !== "tv") return;
    if (typeof state.callbacks.hasNextEpisode === "function" && !state.callbacks.hasNextEpisode()) return;

    const info =
      typeof state.callbacks.getNextEpisodeInfo === "function"
        ? state.callbacks.getNextEpisodeInfo()
        : { title: "Next Episode", thumb: "" };

    let remaining = 10;
    if (dom.autoNextTitle) dom.autoNextTitle.textContent = (info && info.title) || "Next Episode";
    if (dom.autoNextThumb) {
      if (info && info.thumb) {
        dom.autoNextThumb.src = info.thumb;
        dom.autoNextThumb.style.display = "block";
      } else {
        dom.autoNextThumb.style.display = "none";
      }
    }
    if (dom.autoNextSec) dom.autoNextSec.textContent = String(remaining);
    if (dom.autoNextOverlay) dom.autoNextOverlay.hidden = false;

    state.autoNextTimer = setInterval(() => {
      remaining--;
      if (dom.autoNextSec) dom.autoNextSec.textContent = String(Math.max(0, remaining));
      if (remaining <= 0) {
        clearAutoNext();
        if (typeof state.callbacks.onNextEpisode === "function") {
          state.callbacks.onNextEpisode();
        }
      }
    }, 1000);
  }

  function destroyPlayerInstance() {
    reportProgress(false);
    clearWatchdogs();
    clearAutoNext();
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    }
    if (state.hls) {
      try { state.hls.destroy(); } catch (_) {}
      state.hls = null;
    }
    if (state.art) {
      try { state.art.destroy(false); } catch (_) {}
      state.art = null;
    }
    state.nativeVideo = null;
    state.embedActive = false;
    if (dom.noPopupBtn) dom.noPopupBtn.style.display = "none";
    if (dom.mount) dom.mount.innerHTML = "";
    syncPipButton();
  }

  function mountEmbedCandidate(cand, token) {
    const { url, sandbox = false } = cand.resolved;
    state.embedActive = true;
    if (dom.codecFixBtn) dom.codecFixBtn.style.display = "none";
    if (dom.noPopupBtn) {
      dom.noPopupBtn.style.display = "inline-flex";
      syncNoPopupButtonUI();
    }
    syncPipButton();

    const frame = document.createElement("iframe");
    frame.id = "stream-frame";
    frame.className = "fx-embed-frame";
    frame.setAttribute("frameborder", "0");
    frame.allowFullscreen = true;
    frame.setAttribute("webkitallowfullscreen", "");
    frame.setAttribute("mozallowfullscreen", "");
    frame.allow = "autoplay; fullscreen; encrypted-media; picture-in-picture";
    frame.referrerPolicy = "no-referrer";
    if (sandbox || state.strictNoPopup) {
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-presentation");
    }

    frame.addEventListener("load", () => {
      if (token !== state.sessionToken) return;
      clearTimeout(state.stallTimer);
      if (dom.facade) dom.facade.hidden = true;
      setActiveHeaderUI(cand);
    });

    frame.addEventListener("error", () => {
      triggerFailover("Embed frame failed to load", token);
    });

    state.stallTimer = setTimeout(() => {
      if (token !== state.sessionToken) return;
      if (dom.facade) dom.facade.hidden = true;
      setActiveHeaderUI(cand);
    }, 2600);

    frame.src = url;
    dom.mount.innerHTML = "";
    dom.mount.appendChild(frame);
  }

  // Fallback native HTML5 <video> player if ArtPlayer/HLS.js CDN fails to load
  function mountNativeVideoFallback(cand, token) {
    const { url, subtitles = [] } = cand.resolved;
    const video = document.createElement("video");
    video.className = "fx-native-video";
    video.controls = true;
    video.autoplay = true;
    video.playsInline = true;
    video.poster = (state.ctx && state.ctx.poster) || "";

    subtitles.forEach((s, idx) => {
      const track = document.createElement("track");
      track.kind = "subtitles";
      track.label = s.name || `Sub ${idx + 1}`;
      track.src = s.url;
      if (idx === 0) track.default = true;
      video.appendChild(track);
    });

    video.src = url;
    state.nativeVideo = video;
    dom.mount.innerHTML = "";
    dom.mount.appendChild(video);

    video.addEventListener("loadedmetadata", () => {
      if (token !== state.sessionToken) return;
      if (state.lastPlaybackPosSec > 3 && Number.isFinite(video.duration) && state.lastPlaybackPosSec < video.duration - 10) {
        try { video.currentTime = state.lastPlaybackPosSec; } catch (_) {}
      }
      if (dom.facade) dom.facade.hidden = true;
      cand.status = "green";
      setActiveHeaderUI(cand, "green");
      syncPipButton();
    });

    video.addEventListener("playing", () => {
      if (token !== state.sessionToken) return;
      clearTimeout(state.stallTimer);
      if (dom.facade) dom.facade.hidden = true;
      state.progressInterval = setInterval(() => reportProgress(false), 5000);
      syncPipButton();
    });

    video.addEventListener("error", () => triggerFailover("Native video playback error", token));
    video.addEventListener("ended", () => {
      reportProgress(true);
      startAutoNextCountdown();
    });
    video.addEventListener("enterpictureinpicture", syncPipButton);
    video.addEventListener("leavepictureinpicture", syncPipButton);
  }

  async function mountDirectCandidate(cand, token) {
    state.embedActive = false;
    if (dom.noPopupBtn) dom.noPopupBtn.style.display = "none";
    if (dom.codecFixBtn) dom.codecFixBtn.style.display = "inline-flex";

    try {
      await Promise.all([ensurePlayerLibs(), detectCodecCapabilities()]);
    } catch (_) {
      if (token !== state.sessionToken) return;
      notifyToast("Player CDN unavailable — using native HTML5 player.");
      mountNativeVideoFallback(cand, token);
      return;
    }
    if (token !== state.sessionToken) return;

    const { url, kind = "hls", subtitles = [] } = cand.resolved;
    const stallMs = (window.FlixivoSources && window.FlixivoSources.STALL_FAILOVER_MS) || 9000;
    const lowMem = isLowMemoryDevice();

    state.stallTimer = setTimeout(() => {
      triggerFailover("Stream timed out", token);
    }, stallMs);

    const firstSub = subtitles[0] || null;
    const plugins = [];
    if (kind === "hls" && typeof window.artplayerPluginHlsControl === "function") {
      plugins.push(
        window.artplayerPluginHlsControl({
          quality: { control: true, setting: true, title: "Quality", auto: "Auto" },
          audio: { control: true, setting: true, title: "Audio", auto: "Auto" }
        })
      );
    }

    const settings = [];
    if (subtitles.length > 1) {
      settings.push({
        html: "Subtitles",
        tooltip: firstSub ? firstSub.name : "Off",
        selector: [
          { html: "Off", url: "" },
          ...subtitles.map((s, idx) => ({ html: s.name, url: s.url, default: idx === 0 }))
        ],
        onSelect(item) {
          if (!item.url) {
            state.art.subtitle.show = false;
          } else {
            state.art.subtitle.switch(item.url, { name: item.html });
            state.art.subtitle.show = true;
          }
          return item.html;
        }
      });
    }

    state.art = new window.Artplayer({
      container: dom.mount,
      url,
      type: kind === "hls" ? "m3u8" : "mp4",
      poster: (state.ctx && state.ctx.poster) || "",
      autoplay: true,
      pip: Boolean(document.pictureInPictureEnabled),
      setting: true,
      playbackRate: true,
      aspectRatio: true,
      fullscreen: true,
      fullscreenWeb: true,
      subtitleOffset: true,
      miniProgressBar: true,
      mutex: true,
      backdrop: true,
      playsInline: true,
      hotkey: true,
      theme: "#e50914",
      subtitle: firstSub ? { url: firstSub.url, encoding: "utf-8", escape: true } : {},
      plugins,
      settings,
      customType: {
        m3u8(video, streamUrl, art) {
          if (isAppleNativeHlsPreferred(video)) {
            video.src = streamUrl;
            return;
          }

          if (window.Hls && window.Hls.isSupported()) {
            // Required on Safari ManagedMediaSource so sourceopen fires cleanly
            if (window.ManagedMediaSource && !window.MediaSource) {
              video.disableRemotePlayback = true;
            }
            const hls = new window.Hls({
              enableWorker: true,
              lowLatencyMode: false,
              backBufferLength: lowMem ? 20 : 60,
              maxBufferLength: lowMem ? 18 : 30,
              maxMaxBufferLength: lowMem ? 30 : 60,
              fragLoadingMaxRetry: 2,
              manifestLoadingMaxRetry: 1
            });
            state.hls = hls;
            art.hls = hls;

            hls.on(window.Hls.Events.MANIFEST_PARSED, (_, data) => {
              if ((!state.hevcSafe || state.forceAvc) && Array.isArray(data.levels)) {
                const avcLevels = data.levels
                  .map((lvl, idx) => ({ lvl, idx }))
                  .filter(({ lvl }) => !/(hvc1|hev1)/i.test(lvl.videoCodec || ""));
                if (avcLevels.length && avcLevels.length < data.levels.length) {
                  hls.currentLevel = avcLevels[avcLevels.length - 1].idx;
                }
              }
            });

            hls.on(window.Hls.Events.ERROR, (_, data) => {
              if (!data.fatal) return;
              if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) {
                hls.recoverMediaError();
                return;
              }
              triggerFailover("Fatal HLS error", token);
            });

            hls.loadSource(streamUrl);
            hls.attachMedia(video);
            art.on("destroy", () => {
              try { hls.destroy(); } catch (_) {}
            });
          } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
            video.src = streamUrl;
          } else {
            triggerFailover("Browser lacks HLS support", token);
          }
        }
      }
    });

    state.art.on("ready", () => {
      if (token !== state.sessionToken) return;
      clearTimeout(state.stallTimer);
      if (dom.facade) dom.facade.hidden = true;
      cand.status = "green";
      cand.reason = "Verified direct playback";
      setActiveHeaderUI(cand, "green");
      updateStatusPill();
      renderSourceMenu();
      syncPipButton();

      const v = state.art.video;
      if (v) {
        if (state.lastPlaybackPosSec > 3 && Number.isFinite(v.duration) && state.lastPlaybackPosSec < v.duration - 10) {
          try { v.currentTime = state.lastPlaybackPosSec; } catch (_) {}
        }
        v.addEventListener("enterpictureinpicture", syncPipButton);
        v.addEventListener("leavepictureinpicture", syncPipButton);
      }
    });

    state.art.on("video:playing", () => {
      if (token !== state.sessionToken) return;
      clearTimeout(state.stallTimer);
      if (dom.facade) dom.facade.hidden = true;
      syncPipButton();

      clearInterval(state.progressInterval);
      state.progressInterval = setInterval(() => reportProgress(false), 5000);

      // Android hardware HEVC silent black-screen watchdog
      clearTimeout(state.blackScreenTimer);
      state.blackScreenTimer = setTimeout(() => {
        if (!state.art || token !== state.sessionToken) return;
        const v = state.art.video;
        if (v && !v.paused && v.currentTime > 1.5 && v.videoWidth === 0) {
          state.forceAvc = true;
          localStorage.setItem(STORAGE_FORCE_AVC, "1");
          syncCodecButtonUI();
          triggerFailover("Black-screen codec mismatch detected", token);
        }
      }, 3000);
    });

    state.art.on("video:pause", () => reportProgress(false));
    state.art.on("video:error", () => triggerFailover("Media playback error", token));
    state.art.on("video:ended", () => {
      reportProgress(true);
      startAutoNextCountdown();
    });
  }

  function mountCandidate(cand, token) {
    if (token !== state.sessionToken || !cand || !cand.resolved) return;
    destroyPlayerInstance();

    state.activeId = cand.adapter.id;
    setActiveHeaderUI(cand, "yellow");
    updateStatusPill();
    renderSourceMenu();

    if (dom.facade) {
      dom.facade.hidden = false;
      dom.facadeStatus.textContent = `Loading ${cand.adapter.name}...`;
    }

    const kind = cand.resolved.kind || cand.adapter.kind || "embed";
    if (kind === "embed") {
      mountEmbedCandidate(cand, token);
    } else {
      mountDirectCandidate(cand, token).catch(() => {
        triggerFailover("Player failed to initialize", token);
      });
    }
  }

  // Listen for episode-ended postMessage events from supported third-party embeds
  window.addEventListener("message", (event) => {
    if (!state.ctx || state.ctx.mediaType !== "tv" || !state.autoNextEnabled) return;
    let payload = event.data;
    if (typeof payload === "string") {
      if (payload.toLowerCase() === "vidcore:ended") {
        startAutoNextCountdown();
        return;
      }
      try { payload = JSON.parse(payload); } catch (_) { return; }
    }
    if (!payload || typeof payload !== "object") return;
    const evType = String(payload.type || payload.event || (payload.data && payload.data.event) || "").toLowerCase();
    if (evType === "ended" || evType === "player_ended" || evType === "video_ended" || evType === "vidcore:ended") {
      startAutoNextCountdown();
    }
  });

  // Keyboard shortcuts when native/ArtPlayer direct video is active
  document.addEventListener("keydown", (e) => {
    if (e.target && e.target.closest && e.target.closest("input, textarea, select")) return;
    const v = getActiveVideoElement();
    if (!v) return;
    const key = (e.key || "").toLowerCase();
    if (key === "p" && isPipSupportedForVideo(v)) {
      e.preventDefault();
      togglePictureInPicture();
    } else if (key === "k") {
      e.preventDefault();
      if (v.paused) v.play().catch(() => {});
      else v.pause();
    } else if (key === "m") {
      e.preventDefault();
      v.muted = !v.muted;
    }
  });

  // UI Event Bindings
  if (dom.pickerBtn && dom.pickerMenu) {
    dom.pickerBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = dom.pickerMenu.hidden;
      dom.pickerMenu.hidden = !willOpen;
      dom.pickerBtn.setAttribute("aria-expanded", String(willOpen));
      if (willOpen && dom.sourceSearch) dom.sourceSearch.focus();
    });
    document.addEventListener("click", (e) => {
      if (!dom.pickerMenu.hidden && !e.target.closest("#source-picker")) closeSourceMenu();
    });
  }

  if (dom.sourceSearch) dom.sourceSearch.addEventListener("input", renderSourceMenu);

  if (dom.workingOnlyToggle) {
    dom.workingOnlyToggle.checked = state.workingOnly;
    dom.workingOnlyToggle.addEventListener("change", () => {
      state.workingOnly = dom.workingOnlyToggle.checked;
      localStorage.setItem(STORAGE_WORKING_ONLY, state.workingOnly ? "1" : "0");
      renderSourceMenu();
    });
  }

  if (dom.recheckBtn) {
    dom.recheckBtn.addEventListener("click", async () => {
      if (!state.ctx) return;
      state.failedIds.clear();
      state.failoverAttempts = 0;
      notifyToast("Running fresh source health check...");
      await runServerHealthCheck(state.ctx, state.sessionToken, true);
    });
  }

  if (dom.nextServerBtn) {
    dom.nextServerBtn.addEventListener("click", () => {
      const pool = sortCandidates(
        state.candidates.filter((c) => c.resolved && c.resolved.url && c.status !== "red"),
        null
      );
      const list = pool.length ? pool : state.candidates;
      if (!list.length) return;
      const curIdx = list.findIndex((c) => c.adapter.id === state.activeId);
      const nextCand = list[(curIdx + 1) % list.length];
      if (!nextCand) return;
      state.userPickedManually = true;
      state.failoverAttempts = 0;
      localStorage.setItem(STORAGE_SOURCE, nextCand.adapter.id);
      saveCurrentPositionBeforeSwitch();
      mountCandidate(nextCand, state.sessionToken);
      notifyToast(`Switched to ${nextCand.adapter.name}`);
    });
  }

  if (dom.pipBtn) {
    dom.pipBtn.addEventListener("click", togglePictureInPicture);
  }

  if (dom.codecFixBtn) {
    dom.codecFixBtn.addEventListener("click", () => {
      state.forceAvc = !state.forceAvc;
      localStorage.setItem(STORAGE_FORCE_AVC, state.forceAvc ? "1" : "0");
      state.hevcSafe = !state.forceAvc;
      syncCodecButtonUI();
      notifyToast(state.forceAvc ? "H.264 compatibility mode enabled" : "Auto codec mode restored");
      const current = state.candidates.find((c) => c.adapter.id === state.activeId);
      if (current) {
        saveCurrentPositionBeforeSwitch();
        mountCandidate(current, state.sessionToken);
      }
    });
  }

  if (dom.autoNextToggle) {
    dom.autoNextToggle.checked = state.autoNextEnabled;
    dom.autoNextToggle.addEventListener("change", () => {
      state.autoNextEnabled = dom.autoNextToggle.checked;
      localStorage.setItem(STORAGE_AUTONEXT, state.autoNextEnabled ? "1" : "0");
      if (!state.autoNextEnabled) clearAutoNext();
    });
  }

  if (dom.autoNextCancel) dom.autoNextCancel.addEventListener("click", clearAutoNext);
  if (dom.autoNextNow) {
    dom.autoNextNow.addEventListener("click", () => {
      clearAutoNext();
      if (typeof state.callbacks.onNextEpisode === "function") state.callbacks.onNextEpisode();
    });
  }

  if (dom.noPopupBtn) {
    syncNoPopupButtonUI();
    dom.noPopupBtn.addEventListener("click", () => {
      state.strictNoPopup = !state.strictNoPopup;
      localStorage.setItem(STORAGE_STRICT_NOPOPUP, state.strictNoPopup ? "1" : "0");
      syncNoPopupButtonUI();
      notifyToast(
        state.strictNoPopup
          ? "No-Popup Mode ON (sandbox active — turn off if server blocks it)"
          : "No-Popup Mode OFF"
      );
      const current = state.candidates.find((c) => c.adapter.id === state.activeId);
      if (current) mountCandidate(current, state.sessionToken);
    });
  }

  window.addEventListener("beforeunload", (e) => {
    reportProgress(false);
    if (state.embedActive) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  window.FlixivoPlayer = {
    async open(ctx, callbacks = {}) {
      const token = ++state.sessionToken;
      state.ctx = ctx;
      state.callbacks = callbacks;
      state.failedIds.clear();
      state.failoverAttempts = 0;
      state.userPickedManually = false;
      state.lastPlaybackPosSec = Number(ctx && ctx.startTime) || 0;
      destroyPlayerInstance();

      if (dom.facade) {
        dom.facade.hidden = false;
        dom.facadeStatus.textContent = "Resolving playable sources...";
      }

      try {
        const ranked = await resolveAllAdapters(ctx, token);
        if (token !== state.sessionToken) return;

        const firstPlayable = ranked.find((c) => c.resolved && c.resolved.url && c.status !== "red");
        if (!firstPlayable) {
          showPlaybackUnavailable("Playback is not currently available for this title.");
          return;
        }
        mountCandidate(firstPlayable, token);
        runServerHealthCheck(ctx, token, false);
      } catch (_) {
        showPlaybackUnavailable("Player failed to initialize. Please refresh and try again.");
      }
    },

    getActiveSourceName() {
      const active = state.candidates.find((c) => c.adapter.id === state.activeId);
      return active ? active.adapter.name : "Player";
    },

    destroy() {
      state.sessionToken++;
      destroyPlayerInstance();
      closeSourceMenu();
    }
  };
})();
