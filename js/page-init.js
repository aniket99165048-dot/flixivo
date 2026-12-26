(() => {
  "use strict";

  const page = document.body.dataset.page || "home";
  const nav = document.getElementById("fx-navbar");
  const urlParams = new URLSearchParams(window.location.search);

  // 0. Quietly discourage casual source inspection shortcuts (without breaking inputs)
  document.addEventListener("contextmenu", (e) => {
    if (!e.target.closest("input, textarea, select")) {
      e.preventDefault();
    }
  });
  document.addEventListener("keydown", (e) => {
    const key = (e.key || "").toUpperCase();
    const ctrlOrMeta = e.ctrlKey || e.metaKey;
    if (
      e.key === "F12" ||
      (ctrlOrMeta && key === "U") ||
      (ctrlOrMeta && e.shiftKey && (key === "I" || key === "J" || key === "C"))
    ) {
      e.preventDefault();
    }
  });

  // 1. Glass navbar on scroll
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

  // 2. Auto-hide hero & jump straight to top whenever the player opens or switches title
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

  // 3. Highlight active desktop & mobile nav links
  document.querySelectorAll(".fx-nav-link, .mobile-nav-btn[data-fx-page]").forEach((link) => {
    link.classList.toggle("active", link.dataset.fxPage === page);
  });

  // 4. Logo click returns to Home on sub-pages
  const logoBtn = document.getElementById("logo-btn");
  if (logoBtn && page !== "home") {
    logoBtn.addEventListener("click", () => {
      window.location.href = "/";
    });
  }

  // 5. Dedicated Sports page: forward movie search to Home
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
    // 6. Auto-open the matching catalog tab on Movies / TV / Anime / My List pages
    //    (ONLY when the user does not already have an active ?cat=, ?q=, or player open)
    const tabMap = {
      movies: '#tabs-bar .tab[data-endpoint="/movie/now_playing"]',
      tv: '#tabs-bar .tab[data-endpoint="/trending/tv/week"]',
      anime: '#tabs-bar .tab[data-params*="with_genres=16&with_original_language=ja"]',
      "my-list": '#tabs-bar .tab[data-mode="watchlist"]'
    };

    const activateTargetTab = () => {
      const p = new URLSearchParams(window.location.search);
      const hasCustomState = p.has("q") || p.has("cat") || p.has("movie") || p.has("tv") || /^\/(movie|tv)\//.test(location.pathname);

      // Handle forwarded search query (?q=...) from /sports or refresh on a search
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
      if (selector) {
        const btn = document.querySelector(selector);
        if (btn) btn.click();
      }
    };

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", activateTargetTab, { once: true });
    } else {
      activateTargetTab();
    }
  }

  // 7. Closable Telegram Backup Domain Popup (never pops up when refreshing into a live match or movie/TV player)
  const tgPopup = document.getElementById("fx-tg-popup");
  if (tgPopup) {
    const TG_KEY = "fx_tg_backup_seen_v1";
    const closeTgPopup = () => {
      tgPopup.classList.remove("open");
      try { sessionStorage.setItem(TG_KEY, "1"); } catch (_) {}
    };

    const btnClose = document.getElementById("fx-tg-close");
    const btnLater = document.getElementById("fx-tg-later");
    const btnJoin = document.getElementById("fx-tg-join-btn");

    if (btnClose) btnClose.addEventListener("click", closeTgPopup);
    if (btnLater) btnLater.addEventListener("click", closeTgPopup);
    if (btnJoin) btnJoin.addEventListener("click", closeTgPopup);
    tgPopup.addEventListener("click", (e) => {
      if (e.target === tgPopup) closeTgPopup();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && tgPopup.classList.contains("open")) {
        closeTgPopup();
      }
    });

    let alreadySeen = false;
    try { alreadySeen = sessionStorage.getItem(TG_KEY) === "1"; } catch (_) {}
    if (!alreadySeen && !isWatchRoute && !isMatchRoute) {
      setTimeout(() => {
        const spModalEl = document.getElementById("sp-modal"); const spModalOpen = Boolean(spModalEl && spModalEl.classList.contains("open"));
        const moviePlayerOpen = document.body.classList.contains("fx-player-open");
        if (!spModalOpen && !moviePlayerOpen) {
          tgPopup.classList.add("open");
        }
      }, 650);
    }
  }
})();
