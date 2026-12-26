(() => {
  "use strict";

  const page = document.body.dataset.page || "home";
  const nav = document.getElementById("fx-navbar");
  const urlParams = new URLSearchParams(window.location.search);

  // 1. Honest Offline Shell Banner (never claims video streams work offline)
  const syncOnlineBanner = () => {
    let banner = document.getElementById("fx-offline-banner");
    if (navigator.onLine) {
      if (banner) banner.remove();
      return;
    }
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "fx-offline-banner";
      banner.className = "fx-offline-banner";
      banner.setAttribute("role", "status");
      banner.textContent =
        "Offline mode — cached Flixivo interface loaded. Internet connection is required for catalog browsing and video playback.";
      document.body.prepend(banner);
    }
  };
  window.addEventListener("online", syncOnlineBanner);
  window.addEventListener("offline", syncOnlineBanner);
  syncOnlineBanner();

  // 2. Glass navbar on scroll
  const isWatchRoute =
    /^\/(movie|tv)\//.test(location.pathname) ||
    urlParams.has("movie") ||
    urlParams.has("tv");
  const isMatchRoute =
    /^\/sports\/match\//.test(location.pathname) ||
    urlParams.has("match");

  const syncNavbar = () => {
    if (!nav) return;
    const playerOpen = document.body.classList.contains("fx-player-open");
    nav.classList.toggle("scrolled", window.scrollY > 24 || page !== "home" || isWatchRoute || playerOpen);
  };
  if (nav) {
    window.addEventListener("scroll", syncNavbar, { passive: true });
    syncNavbar();
  }

  // 3. Auto-hide hero & jump cleanly to top when player opens or switches title
  const playerSection = document.getElementById("player-section");
  const nowPlayingTitle = document.getElementById("now-playing-title");
  if (playerSection) {
    let wasOpen = false;
    let lastTitle = nowPlayingTitle ? nowPlayingTitle.textContent : "";

    const syncPlayerState = () => {
      const isOpen = window.getComputedStyle(playerSection).display !== "none";
      document.body.classList.toggle("fx-player-open", isOpen);
      syncNavbar();

      const currentTitle = nowPlayingTitle ? nowPlayingTitle.textContent : "";
      if (isOpen && (!wasOpen || (currentTitle && currentTitle !== lastTitle))) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      wasOpen = isOpen;
      lastTitle = currentTitle;
    };

    const obs = new MutationObserver(syncPlayerState);
    obs.observe(playerSection, { attributes: true, attributeFilter: ["style", "class"] });
    if (nowPlayingTitle) {
      obs.observe(nowPlayingTitle, { childList: true, characterData: true, subtree: true });
    }
    syncPlayerState();
  }

  // 4. Highlight active desktop & mobile nav links
  document.querySelectorAll(".fx-nav-link, .mobile-nav-btn[data-fx-page]").forEach((link) => {
    link.classList.toggle("active", link.dataset.fxPage === page);
  });

  // 5. Logo click returns to Home on sub-pages
  const logoBtn = document.getElementById("logo-btn");
  if (logoBtn && page !== "home") {
    logoBtn.addEventListener("click", () => {
      window.location.href = "/";
    });
  }

  // 6. Sub-page initial tab routing
  if (page === "sports") {
    const searchForm = document.getElementById("search-form");
    const searchInput = document.getElementById("search-input");
    if (searchForm && searchInput) {
      searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const q = searchInput.value.trim();
        if (q) window.location.href = `/?q=${encodeURIComponent(q)}`;
      });
    }
  } else {
    const tabMap = {
      movies: '#tabs-bar .tab[data-endpoint="/discover/movie"][data-params=""]',
      tv: '#tabs-bar .tab[data-endpoint="/discover/tv"][data-params=""]',
      anime: '#tabs-bar .tab[data-params*="with_genres=16&with_original_language=ja"]',
      "my-list": '#tabs-bar .tab[data-mode="watchlist"]'
    };

    const activateTargetTab = () => {
      const p = new URLSearchParams(window.location.search);
      const hasCustomState =
        p.has("q") ||
        p.has("cat") ||
        p.has("movie") ||
        p.has("tv") ||
        /^\/(movie|tv)\//.test(location.pathname);

      const q = p.get("q");
      if (q) {
        const input = document.getElementById("search-input");
        const form = document.getElementById("search-form");
        if (input && form && !input.dataset.fxRestored) {
          input.dataset.fxRestored = "1";
          input.value = q;
          form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
        }
        return;
      }

      if (hasCustomState) return;

      const selector = tabMap[page];
      const btn = selector ? document.querySelector(selector) : null;
      if (btn) btn.click();
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", activateTargetTab, { once: true });
    } else {
      activateTargetTab();
    }
  }

  // 7. Closable Telegram Backup Popup (never blocks direct watch/match links)
  const tgPopup = document.getElementById("fx-tg-popup");
  if (tgPopup) {
    const TG_KEY = "fx_tg_backup_seen_v1";
    const closeTgPopup = () => {
      tgPopup.classList.remove("open");
      try { sessionStorage.setItem(TG_KEY, "1"); } catch (_) {}
    };

    ["fx-tg-close", "fx-tg-later", "fx-tg-join-btn"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener("click", closeTgPopup);
    });
    tgPopup.addEventListener("click", (e) => {
      if (e.target === tgPopup) closeTgPopup();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && tgPopup.classList.contains("open")) closeTgPopup();
    });

    let alreadySeen = false;
    try { alreadySeen = sessionStorage.getItem(TG_KEY) === "1"; } catch (_) {}

    const showTgPopup = () => {
      const spModalEl = document.getElementById("sp-modal");
      const spModalOpen = Boolean(spModalEl && spModalEl.classList.contains("open"));
      const moviePlayerOpen = document.body.classList.contains("fx-player-open");
      if (!spModalOpen && !moviePlayerOpen) {
        tgPopup.classList.add("open");
      }
    };

    // Only show after a user interaction (click or scroll), never on initial page load
    if (!alreadySeen && !isWatchRoute && !isMatchRoute) {
      const onFirstInteraction = (e) => {
        // Ignore clicks on the popup's own close/dismiss buttons
        if (e.target && e.target.closest && e.target.closest("#fx-tg-popup")) return;
        document.removeEventListener("click", onFirstInteraction, true);
        window.removeEventListener("scroll", onFirstInteraction, { passive: true });
        showTgPopup();
      };
      document.addEventListener("click", onFirstInteraction, true);
      window.addEventListener("scroll", onFirstInteraction, { passive: true, once: true });
    }
  }
})();
