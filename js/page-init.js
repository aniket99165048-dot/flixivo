(() => {
  "use strict";

  const page = document.body.dataset.page || "home";
  const nav = document.getElementById("fx-navbar");

  // 1. Glass navbar on scroll
  if (nav) {
    const isWatchRoute = /^\/(movie|tv)\//.test(location.pathname);
    const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 24 || page !== "home" || isWatchRoute);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // 2. Highlight active desktop & mobile nav links
  document.querySelectorAll(".fx-nav-link, .mobile-nav-btn[data-fx-page]").forEach((link) => {
    link.classList.toggle("active", link.dataset.fxPage === page);
  });

  // 3. Logo click always returns to Home on sub-pages
  const logoBtn = document.getElementById("logo-btn");
  if (logoBtn && page !== "home") {
    logoBtn.addEventListener("click", () => {
      window.location.href = "/";
    });
  }

  // 4. Dedicated Sports page: open in Grid View by default & forward movie search to Home
  if (page === "sports") {
    const toggleBtn = document.getElementById("sp-toggle-view");
    if (toggleBtn && !toggleBtn.classList.contains("active")) {
      toggleBtn.click();
    }
    const searchForm = document.getElementById("search-form");
    const searchInput = document.getElementById("search-input");
    if (searchForm && searchInput) {
      searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        const q = searchInput.value.trim();
        if (q) window.location.href = `/?q=${encodeURIComponent(q)}`;
      });
    }
    return;
  }

  // 5. Auto-open the matching catalog tab on Movies / TV / Anime / My List pages
  const tabMap = {
    movies: '#tabs-bar .tab[data-endpoint="/movie/now_playing"]',
    tv: '#tabs-bar .tab[data-endpoint="/trending/tv/week"]',
    anime: '#tabs-bar .tab[data-params*="with_genres=16&with_original_language=ja"]',
    "my-list": '#tabs-bar .tab[data-mode="watchlist"]'
  };

  const activateTargetTab = () => {
    const selector = tabMap[page];
    if (selector) {
      const btn = document.querySelector(selector);
      if (btn) btn.click();
    }

    // Handle forwarded search query (?q=...) from /sports
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    if (q) {
      const input = document.getElementById("search-input");
      const form = document.getElementById("search-form");
      if (input && form) {
        input.value = q;
        form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
      }
    }
  };

  window.addEventListener("load", () => {
    setTimeout(activateTargetTab, 80);
  });
})();
