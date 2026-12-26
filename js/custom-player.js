(() => {
  "use strict";

  let activeArt = null;
  let activeHls = null;
  let activeSources = [];
  let activeSubtitles = [];
  let activeIndex = 0;
  let activeProxyBase = "/api/hls-proxy";
  let mountToken = 0;

  function buildProxiedUrl(rawUrl, referer, origin) {
    const params = new URLSearchParams({ url: rawUrl });
    if (referer) params.set("referer", referer);
    if (origin) params.set("origin", origin);
    const base = window.FLIXIVO_HLS_PROXY || activeProxyBase || "/api/hls-proxy";
    return `${base}?${params.toString()}`;
  }

  function renderStatus(el, titleText, subText) {
    if (!el) return;
    el.innerHTML = `
      <div class="hls-status-overlay">
        <div class="hls-spinner"></div>
        <div class="hls-status-title">${titleText}</div>
        ${subText ? `<div class="hls-status-sub">${subText}</div>` : ""}
      </div>
    `;
  }

  function destroy() {
    mountToken++;
    if (activeHls) {
      try { activeHls.destroy(); } catch (_) {}
      activeHls = null;
    }
    if (activeArt) {
      try { activeArt.destroy(false); } catch (_) {}
      activeArt = null;
    }
    activeSources = [];
    activeSubtitles = [];
    activeIndex = 0;
  }

  function playAt(el, index, opts, token) {
    if (token !== mountToken) return;
    if (!activeSources.length || index >= activeSources.length) {
      destroy();
      if (typeof opts.onAllFailed === "function") {
        opts.onAllFailed("All direct HLS sources failed");
      }
      return;
    }

    if (activeHls) {
      try { activeHls.destroy(); } catch (_) {}
      activeHls = null;
    }
    if (activeArt) {
      try { activeArt.destroy(false); } catch (_) {}
      activeArt = null;
    }

    activeIndex = index;
    const src = activeSources[index];
    const streamUrl = src.alreadyProxied
      ? src.url
      : buildProxiedUrl(src.url, src.referer || "", src.origin || "");

    if (typeof window.Artplayer !== "function") {
      if (typeof opts.onAllFailed === "function") {
        opts.onAllFailed("ArtPlayer CDN failed to load");
      }
      return;
    }

    el.innerHTML = "";

    const subtitleSettings = activeSubtitles.length
      ? [
          {
            html: "Subtitles",
            tooltip: "Off",
            selector: [
              { default: true, html: "Off", url: "" },
              ...activeSubtitles.map((sub) => ({
                html: sub.lang || "Subtitle",
                url: sub.alreadyProxied ? sub.url : buildProxiedUrl(sub.url, src.referer || "", src.origin || ""),
              })),
            ],
            onSelect(item) {
              if (!activeArt) return item.html;
              if (!item.url) {
                activeArt.subtitle.show = false;
              } else {
                activeArt.subtitle.switch(item.url, { name: item.html });
                activeArt.subtitle.show = true;
              }
              return item.html;
            },
          },
        ]
      : [];

    const sourceSettings = [
      {
        html: "Direct Source",
        tooltip: `${src.name} (${src.latency}ms)`,
        selector: activeSources.map((s, idx) => ({
          default: idx === index,
          html: `${s.name} • ${s.latency}ms`,
          idx,
        })),
        onSelect(item) {
          playAt(el, item.idx, opts, token);
          return item.html;
        },
      },
      ...subtitleSettings,
    ];

    const art = new window.Artplayer({
      container: el,
      url: streamUrl,
      type: src.type === "mp4" ? "mp4" : "m3u8",
      poster: opts.poster || "",
      title: opts.title || "",
      autoplay: true,
      pip: true,
      autoSize: false,
      autoMini: false,
      screenshot: false,
      setting: true,
      playbackRate: true,
      aspectRatio: true,
      fullscreen: true,
      fullscreenWeb: true,
      mutex: true,
      backdrop: true,
      playsInline: true,
      theme: "#e50914",
      settings: sourceSettings,
      subtitle: {
        style: {
          color: "#ffffff",
          fontSize: "20px",
          textShadow: "0 2px 6px rgba(0,0,0,0.9)",
        },
        encoding: "utf-8",
      },
      customType: {
        m3u8(video, url, artInstance) {
          if (window.Hls && window.Hls.isSupported()) {
            if (activeHls) {
              try { activeHls.destroy(); } catch (_) {}
            }
            const hls = new window.Hls({
              maxBufferLength: 30,
              maxMaxBufferLength: 60,
              enableWorker: true,
              lowLatencyMode: false,
            });
            activeHls = hls;
            hls.loadSource(url);
            hls.attachMedia(video);

            const updateAudioMenu = () => {
              const tracks = hls.audioTracks || [];
              if (tracks.length <= 1) return;
              const currentIdx = hls.audioTrack >= 0 ? hls.audioTrack : 0;
              const currentLabel = tracks[currentIdx]?.name || tracks[currentIdx]?.lang || "Default";
              try {
                artInstance.setting.update({
                  name: "hls-audio",
                  html: "Audio",
                  tooltip: currentLabel,
                  selector: tracks.map((t, tIdx) => ({
                    default: tIdx === currentIdx,
                    html: t.name || t.lang || `Track ${tIdx + 1}`,
                    trackId: tIdx,
                  })),
                  onSelect(item) {
                    hls.audioTrack = item.trackId;
                    return item.html;
                  },
                });
              } catch (_) {}
            };

            hls.on(window.Hls.Events.AUDIO_TRACKS_UPDATED, updateAudioMenu);

            hls.on(window.Hls.Events.MANIFEST_PARSED, (_, data) => {
              updateAudioMenu();
              if (!data || !data.levels || data.levels.length <= 1) return;
              const qualityList = [
                { default: true, html: "Auto", level: -1 },
                ...data.levels.map((lvl, lvlIdx) => ({
                  html: lvl.height ? `${lvl.height}p` : `Level ${lvlIdx + 1}`,
                  level: lvlIdx,
                })),
              ];
              try {
                artInstance.setting.update({
                  name: "hls-quality",
                  html: "Quality",
                  tooltip: "Auto",
                  selector: qualityList,
                  onSelect(item) {
                    hls.currentLevel = item.level;
                    return item.html;
                  },
                });
              } catch (_) {}
            });

            let networkRetries = 0;
            hls.on(window.Hls.Events.ERROR, (_, errData) => {
              if (!errData || !errData.fatal) return;
              if (errData.type === window.Hls.ErrorTypes.NETWORK_ERROR && networkRetries < 1) {
                networkRetries++;
                hls.startLoad();
                return;
              }
              if (errData.type === window.Hls.ErrorTypes.MEDIA_ERROR && networkRetries < 1) {
                networkRetries++;
                hls.recoverMediaError();
                return;
              }
              try { hls.destroy(); } catch (_) {}
              activeHls = null;
              playAt(el, index + 1, opts, token);
            });
          } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
            video.src = url;
          } else {
            playAt(el, index + 1, opts, token);
          }
        },
      },
    });

    activeArt = art;

    art.on("error", () => {
      if (token === mountToken) {
        playAt(el, index + 1, opts, token);
      }
    });

    if (typeof opts.onSourcesReady === "function") {
      opts.onSourcesReady({
        sources: activeSources,
        activeIndex: index,
        current: src,
      });
    }
  }

  async function mount(opts) {
    destroy();
    const token = ++mountToken;
    const el =
      typeof opts.container === "string"
        ? document.querySelector(opts.container)
        : opts.container;

    if (!el) {
      if (typeof opts.onAllFailed === "function") opts.onAllFailed("Player container missing");
      return;
    }

    renderStatus(el, "Checking Direct HLS Sources...", "Verifying live ad-free streams");

    try {
      const params = new URLSearchParams({
        type: opts.type === "tv" ? "tv" : "movie",
        id: String(opts.id),
      });
      if (opts.type === "tv") {
        params.set("s", String(opts.season || 1));
        params.set("e", String(opts.episode || 1));
      }
      if (opts.provider) {
        params.set("provider", String(opts.provider));
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 20000);
      let res;
      try {
        res = await fetch(`/api/resolve?${params.toString()}`, { signal: controller.signal });
      } finally {
        clearTimeout(timeoutId);
      }
      if (token !== mountToken) return;

      const data = await res.json();
      if (token !== mountToken) return;

      if (data.proxyBase) activeProxyBase = data.proxyBase;

      if (!data.ok || !Array.isArray(data.sources) || !data.sources.length) {
        if (typeof opts.onAllFailed === "function") {
          opts.onAllFailed(data.message || "No verified direct HLS source found");
        }
        return;
      }

      activeSources = data.sources;
      activeSubtitles = Array.isArray(data.subtitles) ? data.subtitles : [];
      playAt(el, 0, opts, token);
    } catch (err) {
      if (token === mountToken && typeof opts.onAllFailed === "function") {
        opts.onAllFailed("Direct source resolver unavailable");
      }
    }
  }

  function showNoStream(el, { titleText, subText, buttons = [] } = {}) {
    destroy();
    const target = typeof el === "string" ? document.querySelector(el) : el;
    if (!target) return;
    target.style.display = "block";
    target.innerHTML = `
      <div class="hls-status-overlay hls-error-overlay">
        <div class="hls-error-icon">!</div>
        <div class="hls-status-title">${titleText || "No HLS Stream Available"}</div>
        <div class="hls-status-sub">${subText || "None of the HLS servers returned a playable stream for this title."}</div>
        <div class="hls-error-actions"></div>
      </div>
    `;
    const actionsWrap = target.querySelector(".hls-error-actions");
    if (actionsWrap && Array.isArray(buttons)) {
      buttons.forEach((btnCfg) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "hls-action-btn" + (btnCfg.primary ? " primary" : "");
        btn.textContent = btnCfg.label;
        btn.addEventListener("click", () => {
          if (typeof btnCfg.onClick === "function") btnCfg.onClick();
        });
        actionsWrap.appendChild(btn);
      });
    }
  }

  window.FlixivoCustomPlayer = {
    mount,
    destroy,
    showNoStream,
    getState: () => ({
      active: Boolean(activeArt),
      sources: activeSources,
      activeIndex,
    }),
  };
})();
