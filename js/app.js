(() => {
  "use strict";

  // =====================================================
  // PASTE YOUR SUPABASE CREDENTIALS HERE
  // =====================================================
  const SUPABASE_URL = "https://uwfztwxwtcvnpofpfiwt.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_6jlebZfT9Z7EHzkzdWk9qw_nk-ywxNo";
  const IMG_THUMB = "https://image.tmdb.org/t/p/w185";

  const isConfigured =
    SUPABASE_URL.startsWith("https://") &&
    !SUPABASE_URL.includes("YOUR_PROJECT_ID") &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY") &&
    Boolean(window.supabase);

  const sb = isConfigured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

  let currentUser = null;
  let currentMediaKey = null;
  let userLiked = false;
  let likeCount = 0;
  let selectedRequestTitle = null;
  let reqSearchTimer = null;

  // DOM References
  const authBtn = document.getElementById("auth-btn");
  const openRequestsBtn = document.getElementById("open-requests-btn");
  const likeBtn = document.getElementById("like-btn");
  const likeCountEl = document.getElementById("like-count");
  const commentForm = document.getElementById("comment-form");
  const commentInput = document.getElementById("comment-input");
  const commentList = document.getElementById("comment-list");
  const commentCountEl = document.getElementById("comment-count");
  const commentLoginPrompt = document.getElementById("comment-login-prompt");

  const requestModal = document.getElementById("request-modal");
  const requestClose = document.getElementById("request-close");
  const reqTypeSelect = document.getElementById("req-type");
  const reqSearchInput = document.getElementById("req-search-input");
  const reqSearchResults = document.getElementById("req-search-results");
  const reqSelectedBox = document.getElementById("req-selected-box");
  const reqNoteInput = document.getElementById("req-note");
  const reqSubmitBtn = document.getElementById("req-submit-btn");
  const reqBoardList = document.getElementById("req-board-list");

  const toast = (msg) => {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(window.__fxCommunityToast);
    window.__fxCommunityToast = setTimeout(() => el.classList.remove("show"), 2500);
  };

  const getJson = (key, fallback) => {
    try {
      return JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
    } catch {
      return fallback;
    }
  };

  const setJson = (key, val) => localStorage.setItem(key, JSON.stringify(val));

  function timeAgo(iso) {
    const sec = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
    if (sec < 60) return "Just now";
    const min = Math.floor(sec / 60);
    if (min < 60) return `${min}m ago`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr}h ago`;
    const days = Math.floor(hr / 24);
    return days < 30 ? `${days}d ago` : new Date(iso).toLocaleDateString();
  }

  // =====================================================
  // GOOGLE SIGN-IN & AUTH STATE
  // =====================================================
  async function signInWithGoogle() {
    if (!sb) {
      toast("Add your Supabase URL & anon key in js/community.js first");
      return;
    }
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname }
    });
    if (error) toast("Sign-in failed. Check Google OAuth settings.");
  }

  async function signOut() {
    if (!sb) return;
    await sb.auth.signOut();
    toast("Signed out");
  }

  function renderAuthButton() {
    if (!authBtn) return;
    authBtn.innerHTML = "";
    if (currentUser) {
      const meta = currentUser.user_metadata || {};
      const name = meta.full_name || meta.name || currentUser.email || "Account";
      if (meta.avatar_url) {
        const img = document.createElement("img");
        img.src = meta.avatar_url;
        img.alt = "";
        img.className = "auth-avatar";
        authBtn.appendChild(img);
      }
      const span = document.createElement("span");
      span.textContent = name.split(" ")[0];
      authBtn.appendChild(span);
      authBtn.title = "Click to Sign Out";
    } else {
      authBtn.textContent = "Sign In";
      authBtn.title = "Sign in with Google to sync across devices";
    }

    if (commentForm && commentLoginPrompt) {
      commentForm.style.display = currentUser ? "flex" : "none";
      commentLoginPrompt.style.display = currentUser ? "none" : "flex";
    }
  }

  if (authBtn) {
    authBtn.addEventListener("click", () => {
      if (currentUser) {
        if (confirm("Sign out of Flixivo?")) signOut();
      } else {
        signInWithGoogle();
      }
    });
  }

  if (commentLoginPrompt) {
    commentLoginPrompt.addEventListener("click", signInWithGoogle);
  }

  // =====================================================
  // CROSS-DEVICE SYNC (My List, History, Watched Episodes)
  // =====================================================
  function mergeLists(localArr, cloudArr, limit = 100) {
    const map = new Map();
    [...localArr, ...cloudArr].forEach((item) => {
      if (!item || !item.id) return;
      const key = `${item.media_type || "movie"}:${item.id}`;
      if (!map.has(key)) map.set(key, item);
    });
    return Array.from(map.values()).slice(0, limit);
  }

  function mergeWatched(localObj, cloudObj) {
    const merged = { ...cloudObj };
    Object.keys(localObj || {}).forEach((k) => {
      if (localObj[k]) merged[k] = true;
    });
    return merged;
  }

  async function pullAndMergeSync() {
    if (!sb || !currentUser) return;
    const { data, error } = await sb
      .from("user_sync")
      .select("watchlist, continue_watching, watched_episodes")
      .eq("user_id", currentUser.id)
      .maybeSingle();

    if (error) return;

    const localWatchlist = getJson("fx_watchlist", []);
    const localContinue = getJson("fx_continue", []);
    const localWatched = getJson("fx_watched", {});

    if (data) {
      setJson("fx_watchlist", mergeLists(localWatchlist, data.watchlist || [], 200));
      setJson("fx_continue", mergeLists(localContinue, data.continue_watching || [], 20));
      setJson("fx_watched", mergeWatched(localWatched, data.watched_episodes || {}));
    }

    await pushSync();
    if (window.FlixivoApp && window.FlixivoApp.refreshSyncedViews) {
      window.FlixivoApp.refreshSyncedViews();
    }
  }

  let syncDebounce = null;
  function pushSync() {
    if (!sb || !currentUser) return;
    clearTimeout(syncDebounce);
    syncDebounce = setTimeout(async () => {
      await sb.from("user_sync").upsert(
        {
          user_id: currentUser.id,
          watchlist: getJson("fx_watchlist", []),
          continue_watching: getJson("fx_continue", []),
          watched_episodes: getJson("fx_watched", {}),
          updated_at: new Date().toISOString()
        },
        { onConflict: "user_id" }
      );
    }, 600);
  }

  function markWatched(tvId, season, episode) {
    const watched = getJson("fx_watched", {});
    watched[`${tvId}:${season}:${episode}`] = true;
    setJson("fx_watched", watched);
    pushSync();
  }

  function isWatched(tvId, season, episode) {
    const watched = getJson("fx_watched", {});
    return Boolean(watched[`${tvId}:${season}:${episode}`]);
  }

  // =====================================================
  // LIKES & COMMENTS UNDER THE PLAYER
  // =====================================================
  function updateLikeUI() {
    if (!likeBtn || !likeCountEl) return;
    likeBtn.classList.toggle("active", userLiked);
    likeCountEl.textContent = String(likeCount);
  }

  async function loadLikes(mediaKey) {
    likeCount = 0;
    userLiked = false;
    updateLikeUI();
    if (!sb || !mediaKey) return;

    const { count } = await sb
      .from("likes")
      .select("*", { count: "exact", head: true })
      .eq("media_key", mediaKey);

    likeCount = count || 0;

    if (currentUser) {
      const { data } = await sb
        .from("likes")
        .select("id")
        .eq("media_key", mediaKey)
        .eq("user_id", currentUser.id)
        .maybeSingle();
      userLiked = Boolean(data);
    }
    updateLikeUI();
  }

  if (likeBtn) {
    likeBtn.addEventListener("click", async () => {
      if (!sb) return toast("Connect Supabase in js/community.js to enable Likes");
      if (!currentUser) return signInWithGoogle();
      if (!currentMediaKey) return;

      if (userLiked) {
        userLiked = false;
        likeCount = Math.max(0, likeCount - 1);
        updateLikeUI();
        await sb
          .from("likes")
          .delete()
          .eq("media_key", currentMediaKey)
          .eq("user_id", currentUser.id);
      } else {
        userLiked = true;
        likeCount += 1;
        updateLikeUI();
        await sb.from("likes").insert({
          media_key: currentMediaKey,
          user_id: currentUser.id
        });
      }
    });
  }

  async function loadComments(mediaKey) {
    if (!commentList || !commentCountEl) return;
    commentList.innerHTML = "";
    commentCountEl.textContent = "0";
    if (!sb || !mediaKey) {
      commentList.innerHTML = '<p class="muted-note">Connect Supabase to enable community comments.</p>';
      return;
    }

    const { data, error } = await sb
      .from("comments")
      .select("*")
      .eq("media_key", mediaKey)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      commentList.innerHTML = '<p class="muted-note">Could not load comments.</p>';
      return;
    }

    const items = data || [];
    commentCountEl.textContent = String(items.length);

    if (!items.length) {
      commentList.innerHTML = '<p class="muted-note">No comments yet. Be the first to share your review!</p>';
      return;
    }

    items.forEach((c) => {
      const card = document.createElement("div");
      card.className = "comment-item";

      const head = document.createElement("div");
      head.className = "comment-head";

      const authorWrap = document.createElement("div");
      authorWrap.className = "comment-author-wrap";

      if (c.user_avatar) {
        const av = document.createElement("img");
        av.className = "comment-avatar";
        av.src = c.user_avatar;
        av.alt = "";
        authorWrap.appendChild(av);
      }

      const nameEl = document.createElement("span");
      nameEl.className = "comment-author";
      nameEl.textContent = c.user_name || "User";

      const timeEl = document.createElement("span");
      timeEl.className = "comment-time";
      timeEl.textContent = timeAgo(c.created_at);

      authorWrap.append(nameEl, timeEl);
      head.appendChild(authorWrap);

      if (currentUser && c.user_id === currentUser.id) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "comment-del";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", async () => {
          await sb.from("comments").delete().eq("id", c.id);
          loadComments(mediaKey);
        });
        head.appendChild(delBtn);
      }

      const body = document.createElement("p");
      body.className = "comment-body";
      body.textContent = c.content;

      card.append(head, body);
      commentList.appendChild(card);
    });
  }

  if (commentForm) {
    commentForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!sb || !currentUser || !currentMediaKey) return;
      const text = commentInput.value.trim();
      if (!text) return;

      const meta = currentUser.user_metadata || {};
      const userName = meta.full_name || meta.name || currentUser.email.split("@")[0];
      commentInput.disabled = true;

      const { error } = await sb.from("comments").insert({
        media_key: currentMediaKey,
        user_id: currentUser.id,
        user_name: userName,
        user_avatar: meta.avatar_url || null,
        content: text
      });

      commentInput.disabled = false;
      if (error) {
        toast("Could not post comment");
        return;
      }
      commentInput.value = "";
      toast("Comment posted!");
      loadComments(currentMediaKey);
    });
  }

  // =====================================================
  // BUILT-IN REQUEST & BROKEN LINK REPORT BOARD
  // =====================================================
  function renderSelectedRequestPreview() {
    if (!reqSelectedBox) return;
    reqSelectedBox.innerHTML = "";
    if (!selectedRequestTitle) {
      reqSelectedBox.style.display = "none";
      return;
    }
    reqSelectedBox.style.display = "flex";

    const img = document.createElement("img");
    img.src = selectedRequestTitle.poster_path
      ? `${IMG_THUMB}${selectedRequestTitle.poster_path}`
      : "https://via.placeholder.com/40x60/1b1e2e/98a0b8?text=N/A";
    img.alt = "";

    const info = document.createElement("div");
    info.className = "req-selected-info";
    const t = document.createElement("strong");
    t.textContent = selectedRequestTitle.title;
    const sub = document.createElement("small");
    sub.textContent = `${selectedRequestTitle.media_type === "tv" ? "TV Series" : "Movie"} • TMDB #${selectedRequestTitle.tmdb_id}`;
    info.append(t, sub);

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "comment-del";
    clearBtn.textContent = "Change";
    clearBtn.addEventListener("click", () => {
      selectedRequestTitle = null;
      renderSelectedRequestPreview();
      reqSearchInput.focus();
    });

    reqSelectedBox.append(img, info, clearBtn);
  }

  async function loadRequestBoard() {
    if (!reqBoardList) return;
    reqBoardList.innerHTML = "";
    if (!sb) {
      reqBoardList.innerHTML = '<p class="muted-note">Connect Supabase to view and submit requests.</p>';
      return;
    }

    const { data, error } = await sb
      .from("requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(20);

    if (error || !data || !data.length) {
      reqBoardList.innerHTML = '<p class="muted-note">No requests yet. Search a movie or series above to submit one.</p>';
      return;
    }

    data.forEach((r) => {
      const row = document.createElement("div");
      row.className = "req-board-item";

      const badge = document.createElement("span");
      badge.className = `req-badge ${r.request_type === "report" ? "is-report" : "is-request"}`;
      badge.textContent = r.request_type === "report" ? "Broken Link" : "Request";

      const main = document.createElement("div");
      main.className = "req-board-main";

      const title = document.createElement("div");
      title.className = "req-board-title";
      title.textContent = r.title;

      const meta = document.createElement("div");
      meta.className = "req-board-meta";
      meta.textContent = `${r.user_name} • ${timeAgo(r.created_at)}${r.note ? ` — ${r.note}` : ""}`;

      main.append(title, meta);
      row.append(badge, main);

      if (r.tmdb_id && window.FlixivoApp && window.FlixivoApp.openPlayer) {
        const playBtn = document.createElement("button");
        playBtn.type = "button";
        playBtn.className = "btn-glass req-open-btn";
        playBtn.textContent = "Open";
        playBtn.addEventListener("click", () => {
          closeRequestModal();
          window.FlixivoApp.openPlayer({
            id: r.tmdb_id,
            media_type: r.media_type || "movie",
            title: r.title,
            poster_path: r.poster_path || null
          });
        });
        row.appendChild(playBtn);
      }

      reqBoardList.appendChild(row);
    });
  }

  function openRequestModal(prefill = {}) {
    if (!requestModal) return;
    if (reqTypeSelect) reqTypeSelect.value = prefill.mode === "report" ? "report" : "request";

    if (prefill.item && prefill.item.id) {
      selectedRequestTitle = {
        tmdb_id: prefill.item.id,
        media_type: prefill.mediaType || prefill.item.media_type || "movie",
        title: prefill.item.title || prefill.item.name || `Title #${prefill.item.id}`,
        poster_path: prefill.item.poster_path || null
      };
    } else {
      selectedRequestTitle = null;
    }

    if (reqNoteInput) {
      if (prefill.mode === "report" && prefill.serverName) {
        const ep = prefill.mediaType === "tv" ? ` (S${prefill.season || 1}E${prefill.episode || 1})` : "";
        reqNoteInput.value = `${prefill.serverName} not loading${ep}`;
      } else {
        reqNoteInput.value = "";
      }
    }

    if (reqSearchInput) reqSearchInput.value = "";
    if (reqSearchResults) reqSearchResults.innerHTML = "";
    renderSelectedRequestPreview();
    requestModal.classList.add("open");
    loadRequestBoard();
  }

  function closeRequestModal() {
    if (requestModal) requestModal.classList.remove("open");
  }

  if (openRequestsBtn) openRequestsBtn.addEventListener("click", () => openRequestModal({ mode: "request" }));
  if (requestClose) requestClose.addEventListener("click", closeRequestModal);
  if (requestModal) {
    requestModal.addEventListener("click", (e) => {
      if (e.target === requestModal) closeRequestModal();
    });
  }

  if (reqSearchInput) {
    reqSearchInput.addEventListener("input", () => {
      const q = reqSearchInput.value.trim();
      clearTimeout(reqSearchTimer);
      if (q.length < 2) {
        reqSearchResults.innerHTML = "";
        return;
      }
      reqSearchTimer = setTimeout(async () => {
        try {
          const res = await fetch(
            `/api/tmdb?endpoint=${encodeURIComponent("/search/multi")}&query=${encodeURIComponent(q)}&page=1`
          );
          const data = await res.json();
          const items = (data.results || [])
            .filter((x) => x.media_type === "movie" || x.media_type === "tv")
            .slice(0, 5);
          reqSearchResults.innerHTML = "";
          items.forEach((m) => {
            const row = document.createElement("div");
            row.className = "req-pick-item";
            const yr = (m.release_date || m.first_air_date || "").slice(0, 4);
            const label = m.title || m.name;
            row.textContent = `${label}${yr ? ` (${yr})` : ""} — ${m.media_type === "tv" ? "Series" : "Movie"}`;
            row.addEventListener("click", () => {
              selectedRequestTitle = {
                tmdb_id: m.id,
                media_type: m.media_type,
                title: label,
                poster_path: m.poster_path || null
              };
              reqSearchResults.innerHTML = "";
              reqSearchInput.value = "";
              renderSelectedRequestPreview();
            });
            reqSearchResults.appendChild(row);
          });
        } catch {
          reqSearchResults.innerHTML = "";
        }
      }, 300);
    });
  }

  if (reqSubmitBtn) {
    reqSubmitBtn.addEventListener("click", async () => {
      if (!sb) return toast("Connect Supabase in js/community.js first");
      if (!currentUser) return signInWithGoogle();

      const typedTitle = reqSearchInput ? reqSearchInput.value.trim() : "";
      const finalTitle = selectedRequestTitle ? selectedRequestTitle.title : typedTitle;
      if (!finalTitle) {
        toast("Search and pick a movie or series first");
        return;
      }

      const meta = currentUser.user_metadata || {};
      const userName = meta.full_name || meta.name || currentUser.email.split("@")[0];
      reqSubmitBtn.disabled = true;

      const { error } = await sb.from("requests").insert({
        user_id: currentUser.id,
        user_name: userName,
        request_type: reqTypeSelect ? reqTypeSelect.value : "request",
        tmdb_id: selectedRequestTitle ? selectedRequestTitle.tmdb_id : null,
        media_type: selectedRequestTitle ? selectedRequestTitle.media_type : null,
        title: finalTitle,
        poster_path: selectedRequestTitle ? selectedRequestTitle.poster_path : null,
        note: reqNoteInput ? reqNoteInput.value.trim() : ""
      });

      reqSubmitBtn.disabled = false;
      if (error) {
        toast("Could not submit request");
        return;
      }

      selectedRequestTitle = null;
      if (reqSearchInput) reqSearchInput.value = "";
      if (reqNoteInput) reqNoteInput.value = "";
      renderSelectedRequestPreview();
      toast("Submitted to Request Board!");
      loadRequestBoard();
    });
  }

  // =====================================================
  // INIT & PUBLIC BRIDGE FOR app.js
  // =====================================================
  if (sb) {
    sb.auth.onAuthStateChange((_event, session) => {
      currentUser = session ? session.user : null;
      renderAuthButton();
      if (currentUser) pullAndMergeSync();
      if (currentMediaKey) {
        loadLikes(currentMediaKey);
        loadComments(currentMediaKey);
      }
    });
  } else {
    renderAuthButton();
  }

  window.FlixivoCommunity = {
    pushSync,
    markWatched,
    isWatched,
    openRequestModal,
    onMediaOpen: (item, mediaType) => {
      currentMediaKey = item && item.id ? `${mediaType}:${item.id}` : null;
      loadLikes(currentMediaKey);
      loadComments(currentMediaKey);
    }
  };
})();
