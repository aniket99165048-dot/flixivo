/**
 * Flixivo V25 — Scalable Source Registry
 * Classifications:
 *   "direct-hls"        -> Authorized direct .m3u8 played in first-party Ad-Free ArtPlayer + HLS.js
 *   "direct-mp4"        -> Authorized direct .mp4 played in first-party Ad-Free HTML5/ArtPlayer
 *   "third-party-embed" -> External iframe embed (clearly badged; never claimed as ad-free direct HLS)
 *   "offline" | "unverified" | "unsupported"
 */
function makeEmbed(id, name, group, lang, quality, resolution, buildUrl, sandbox = false) {
  return {
    id,
    name,
    group,
    lang,
    quality,
    resolution,
    format: "third-party-embed",
    kind: "embed",
    adFreeGuaranteed: false,
    sandbox,
    health: { status: "yellow", latencyMs: null, reason: "Unchecked", checkedAt: null },
    async resolve(ctx) {
      return {
        url: buildUrl(ctx.id, ctx.mediaType, ctx.season || 1, ctx.episode || 1),
        kind: "embed",
        format: "third-party-embed",
        sandbox
      };
    }
  };
}

const DEFAULT_ADAPTERS = [
  makeEmbed("srv-01-vidbolt", "Server 1 \u00b7 Fast HD", "Primary Fast Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidbolt.st/tv/${id}/${s}/${e}` : `https://vidbolt.st/movie/${id}`)),
  makeEmbed("srv-02-vidcore", "Server 2 \u00b7 Core 4K", "Primary Fast Embeds", "Multi-Audio", "4K / HD", "2160p", (id, t, s, e) => (t === "tv" ? `https://vidcore.org/embed/tv/${id}/${s}/${e}?autoplay=true&theme=e50914` : `https://vidcore.org/embed/movie/${id}?autoplay=true&theme=e50914`)),
  makeEmbed("srv-03-vidplus", "Server 3 \u00b7 Plus HD", "Primary Fast Embeds", "Multi-Sub", "4K / HD", "2160p", (id, t, s, e) => (t === "tv" ? `https://player.vidplus.to/embed/tv/${id}/${s}/${e}?autoplay=true&primarycolor=E50914` : `https://player.vidplus.to/embed/movie/${id}?autoplay=true&primarycolor=E50914`)),
  makeEmbed("srv-04-vidking", "Server 4 \u00b7 King 4K", "Primary Fast Embeds", "Multi-Sub", "4K / HD", "2160p", (id, t, s, e) => (t === "tv" ? `https://www.vidking.net/embed/tv/${id}/${s}/${e}?color=e50914&autoPlay=true&nextEpisode=true&episodeSelector=true` : `https://www.vidking.net/embed/movie/${id}?color=e50914&autoPlay=true`)),
  makeEmbed("srv-05-vidfast", "Server 5 \u00b7 Fast 4K", "Primary Fast Embeds", "Multi-Sub", "4K / HD", "2160p", (id, t, s, e) => (t === "tv" ? `https://vidfast.pro/tv/${id}/${s}/${e}?autoPlay=true&nextButton=true&autoNext=true` : `https://vidfast.pro/movie/${id}?autoPlay=true`)),
  makeEmbed("srv-06-vidlink", "Server 6 \u00b7 Link HD", "Primary Fast Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidlink.pro/tv/${id}/${s}/${e}?primaryColor=e50914&autoplay=true&nextbutton=true` : `https://vidlink.pro/movie/${id}?primaryColor=e50914&autoplay=true`)),
  makeEmbed("srv-07-vidrock", "Server 7 \u00b7 Rock HD", "Primary Fast Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidrock.net/tv/${id}/${s}/${e}` : `https://vidrock.net/movie/${id}`)),
  makeEmbed("srv-08-vidy", "Server 8 \u00b7 Turbo", "Primary Fast Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://www.vidy.st/tv/${id}/${s}/${e}` : `https://www.vidy.st/movie/${id}`)),
  makeEmbed("srv-09-videasy", "Server 9 \u00b7 Easy 4K", "4K, Hindi & Multi-Audio", "Multi-Audio", "4K / HD", "2160p", (id, t, s, e) => (t === "tv" ? `https://player.videasy.net/tv/${id}/${s}/${e}?color=e50914&nextEpisode=true&episodeSelector=true` : `https://player.videasy.net/movie/${id}?color=e50914`)),
  makeEmbed("srv-10-cinezo", "Server 10 \u00b7 Cinema", "4K, Hindi & Multi-Audio", "Multi-Audio", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://player.cinezo.live/embed/tv/${id}/${s}/${e}?autoplay=false&poster=true&chromecast=true&servericon=true&setting=true&pip=true&primarycolor=e50914&secondarycolor=0a0a12&iconcolor=ffffff` : `https://player.cinezo.live/embed/movie/${id}?autoplay=false&poster=true&chromecast=true&servericon=true&setting=true&pip=true&primarycolor=e50914&secondarycolor=0a0a12&iconcolor=ffffff`)),
  makeEmbed("srv-11-vidmario", "Server 11 \u00b7 Ultra", "4K, Hindi & Multi-Audio", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://player.vidmario.net/embed/tv/${id}/${s}/${e}` : `https://player.vidmario.net/embed/movie/${id}`)),
  makeEmbed("srv-12-vidqueen", "Server 12 \u00b7 Queen 4K", "4K, Hindi & Multi-Audio", "Multi-Sub", "4K / HD", "2160p", (id, t, s, e) => (t === "tv" ? `https://vidqueen.st/embed/tv/${id}/${s}/${e}` : `https://vidqueen.st/embed/movie/${id}`)),
  makeEmbed("srv-13-vidzee", "Server 13 \u00b7 Hindi / 4K", "4K, Hindi & Multi-Audio", "Hindi / Eng", "4K / HD", "2160p", (id, t, s, e) => (t === "tv" ? `https://player.vidzee.wtf/embed/tv/${id}/${s}/${e}` : `https://player.vidzee.wtf/embed/movie/${id}`)),
  makeEmbed("srv-14-autoembed", "Server 14 \u00b7 Hindi / Auto", "4K, Hindi & Multi-Audio", "Hindi / Eng", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://autoembed.co/tv/tmdb/${id}-${s}-${e}` : `https://autoembed.co/movie/tmdb/${id}`)),
  makeEmbed("srv-15-rivestream", "Server 15 \u00b7 Rive", "4K, Hindi & Multi-Audio", "Multi-Audio", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://rivestream.org/embed?type=tv&id=${id}&season=${s}&episode=${e}` : `https://rivestream.org/embed?type=movie&id=${id}`)),
  makeEmbed("srv-16-mapple", "Server 16 \u00b7 Mapple 4K", "4K, Hindi & Multi-Audio", "Multi-Sub", "4K / HD", "2160p", (id, t, s, e) => (t === "tv" ? `https://mapple.uk/watch/tv/${id}-${s}-${e}` : `https://mapple.uk/watch/movie/${id}`)),
  makeEmbed("srv-17-smashystream", "Server 17 \u00b7 Smashy", "4K, Hindi & Multi-Audio", "Hindi / Multi", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://player.smashy.stream/tv/${id}?s=${s}&e=${e}` : `https://player.smashy.stream/movie/${id}`)),
  makeEmbed("srv-18-vidnest", "Server 18 \u00b7 Nest HD", "4K, Hindi & Multi-Audio", "Multi-Audio", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidnest.fun/tv/${id}/${s}/${e}` : `https://vidnest.fun/movie/${id}`)),
  makeEmbed("srv-19-vidsrc-pm", "Server 19 \u00b7 Prime", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidsrc.pm/embed/tv/${id}/${s}/${e}` : `https://vidsrc.pm/embed/movie/${id}`)),
  makeEmbed("srv-20-vidsrc-cc", "Server 20 \u00b7 Cloud", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidsrc.cc/v2/embed/tv/${id}/${s}/${e}` : `https://vidsrc.cc/v2/embed/movie/${id}`)),
  makeEmbed("srv-21-vidsrc-ru", "Server 21 \u00b7 Global", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidsrcme.ru/embed/tv/${id}/${s}/${e}` : `https://vidsrcme.ru/embed/movie/${id}`)),
  makeEmbed("srv-22-vidsrc-to", "Server 22 \u00b7 Classic", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidsrc.to/embed/tv/${id}/${s}/${e}` : `https://vidsrc.to/embed/movie/${id}`)),
  makeEmbed("srv-23-vidsrc-vip", "Server 23 \u00b7 VIP", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidsrc.vip/embed/tv/${id}/${s}/${e}` : `https://vidsrc.vip/embed/movie/${id}`)),
  makeEmbed("srv-24-moviesapi", "Server 24 \u00b7 Archive", "Global & Backup Embeds", "English", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://moviesapi.to/tv/${id}-${s}-${e}` : `https://moviesapi.to/movie/${id}`)),
  makeEmbed("srv-25-multiembed", "Server 25 \u00b7 Super", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://multiembed.mov/directstream.php?video_id=${id}&tmdb=1&s=${s}&e=${e}` : `https://multiembed.mov/directstream.php?video_id=${id}&tmdb=1`)),
  makeEmbed("srv-26-2embed-skin", "Server 26 \u00b7 Mirror", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://www.2embed.skin/embedtv/${id}&s=${s}&e=${e}` : `https://www.2embed.skin/embed/${id}`)),
  makeEmbed("srv-27-nontongo", "Server 27 \u00b7 Asian / Anime", "Global & Backup Embeds", "Asian / Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://www.nontongo.win/embed/tv/${id}/${s}/${e}` : `https://www.nontongo.win/embed/movie/${id}`)),
  makeEmbed("srv-28-vidsrc-xyz", "Server 28 \u00b7 XYZ", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidsrc.xyz/embed/tv/${id}/${s}/${e}` : `https://vidsrc.xyz/embed/movie/${id}`)),
  makeEmbed("srv-29-111movies", "Server 29 \u00b7 Studio HD", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://111movies.com/tv/${id}/${s}/${e}` : `https://111movies.com/movie/${id}`)),
  makeEmbed("srv-30-pstream", "Server 30 \u00b7 Backup", "Global & Backup Embeds", "Multi-Sub", "1080p", "1080p", (id, t, s, e) => (t === "tv" ? `https://vidsrc.su/embed/tv/${id}/${s}/${e}` : `https://vidsrc.su/embed/movie/${id}`))
];

window.FlixivoSources = {
  HEALTH_API_URL: "/api/check-sources",
  HEALTH_WORKER_URL: "",
  // Optional: point to your own authorized direct HLS/MP4 catalog JSON endpoint:
  // Expected response: { streams: [{ id, name, group, lang, quality, resolution, url, kind: "hls"|"mp4", subtitles: [] }] }
  DIRECT_CATALOG_API: "",
  HEALTH_CACHE_TTL_MS: 5 * 60 * 1000,
  PROBE_TIMEOUT_MS: 3500,
  STALL_FAILOVER_MS: 9000,
  MAX_FAILOVER_ATTEMPTS: 6,
  adapters: [...DEFAULT_ADAPTERS],

  registerAdapter(adapter) {
    if (!adapter || !adapter.id || typeof adapter.resolve !== "function") return false;
    const idx = this.adapters.findIndex((a) => a.id === adapter.id);
    if (idx >= 0) this.adapters[idx] = adapter;
    else this.adapters.unshift(adapter);
    return true;
  },

  registerBatch(list) {
    if (!Array.isArray(list)) return 0;
    let added = 0;
    list.forEach((a) => {
      if (this.registerAdapter(a)) added++;
    });
    return added;
  }
};
