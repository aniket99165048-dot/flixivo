from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from urllib.request import Request, urlopen
from datetime import datetime, timezone
import gzip
import json
import re
import time


DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip",
}


def _safe_int(val):
    if val is None or isinstance(val, bool):
        return None
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return None


def _parse_iso_ts(val):
    if val is None:
        return None
    if isinstance(val, (int, float)):
        v = int(val)
        return v // 1000 if v > 10**12 else v
    s = str(val).strip()
    if not s:
        return None
    if s.isdigit():
        v = int(s)
        return v // 1000 if v > 10**12 else v
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return int(dt.timestamp())
    except ValueError:
        return None


def _parse_minute(val):
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        v = int(val)
        return v if v >= 0 else None
    m = re.search(r"(\d+)", str(val))
    return int(m.group(1)) if m else None


def _http_get_json(url, extra_headers=None, timeout=4.5):
    headers = dict(DEFAULT_HEADERS)
    if extra_headers:
        headers.update(extra_headers)
    req = Request(url, headers=headers)
    with urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
        if (resp.headers.get("Content-Encoding") or "").lower() == "gzip":
            raw = gzip.decompress(raw)
        return json.loads(raw.decode("utf-8"))


def _period_initial_seconds(status_desc, time_obj):
    if isinstance(time_obj, dict):
        initial = time_obj.get("initial")
        if isinstance(initial, (int, float)):
            return int(initial)
    desc = (status_desc or "").lower()
    if "2nd half" in desc or "second half" in desc or "2h" in desc:
        return 45 * 60
    if "1st extra" in desc or "extra time 1" in desc:
        return 90 * 60
    if "2nd extra" in desc or "extra time 2" in desc:
        return 105 * 60
    return 0


def _fetch_sofascore(live_only, date_str):
    base = "https://api.sofascore.com/api/v1/sport/football"
    headers = {
        "Origin": "https://www.sofascore.com",
        "Referer": "https://www.sofascore.com/",
    }
    target_date = date_str or datetime.now(timezone.utc).strftime("%Y-%m-%d")

    events_map = {}
    urls = [f"{base}/events/live"]
    if not live_only:
        urls.append(f"{base}/scheduled-events/{target_date}")

    for u in urls:
        try:
            payload = _http_get_json(u, extra_headers=headers, timeout=3.5)
            for ev in (payload.get("events") or []):
                ev_id = str(ev.get("id") or "")
                if ev_id and ev_id not in events_map:
                    events_map[ev_id] = ev
        except Exception:
            if live_only:
                raise

    matches = []
    for ev in events_map.values():
        home_name = ((ev.get("homeTeam") or {}).get("name") or "").strip()
        away_name = ((ev.get("awayTeam") or {}).get("name") or "").strip()
        if not home_name or not away_name:
            continue

        st = ev.get("status") or {}
        status_type = str(st.get("type") or "").lower()
        status_desc = str(st.get("description") or "")

        hs = ev.get("homeScore") or {}
        as_ = ev.get("awayScore") or {}
        home_score = _safe_int(hs.get("current") if isinstance(hs, dict) else hs)
        away_score = _safe_int(as_.get("current") if isinstance(as_, dict) else as_)

        t = ev.get("time") or {}
        period_start = _parse_iso_ts(
            t.get("currentPeriodStartTimestamp")
            or ev.get("currentPeriodStartTimestamp")
        )
        start_ts = _parse_iso_ts(ev.get("startTimestamp"))
        initial_sec = _period_initial_seconds(status_desc, t)

        matches.append({
            "id": str(ev.get("id") or f"{home_name}-{away_name}"),
            "home": home_name,
            "away": away_name,
            "homeScore": home_score,
            "awayScore": away_score,
            "startTimestamp": start_ts,
            "statusType": status_type,
            "statusDesc": status_desc,
            "periodStart": period_start,
            "initialSec": initial_sec,
            "minute": _parse_minute(t.get("played")),
        })

    return matches


def _fetch_scores365(live_only, date_str):
    if date_str:
        y, m, d = date_str.split("-")
        dmy = f"{d}/{m}/{y}"
    else:
        dmy = datetime.now(timezone.utc).strftime("%d/%m/%Y")

    url = (
        "https://webws.365scores.com/web/games/allscores/"
        f"?appTypeId=5&langId=1&timezoneName=UTC&userCountryId=1&sports=1"
        f"&startDate={dmy}&endDate={dmy}"
    )
    payload = _http_get_json(
        url,
        extra_headers={"Origin": "https://www.365scores.com", "Referer": "https://www.365scores.com/"},
        timeout=4.5,
    )

    matches = []
    for g in (payload.get("games") or []):
        home_obj = g.get("homeCompetitor") or {}
        away_obj = g.get("awayCompetitor") or {}
        home_name = (home_obj.get("name") or "").strip()
        away_name = (away_obj.get("name") or "").strip()
        if not home_name or not away_name:
            continue

        status_group = _safe_int(g.get("statusGroup"))
        status_text = str(g.get("statusText") or "")
        status_lower = status_text.lower()

        if status_group == 3:
            status_type = "inprogress"
        elif status_group == 4 or any(k in status_lower for k in ("final", "ended", "ft", "finished")):
            status_type = "finished"
        elif any(k in status_lower for k in ("live", "1st", "2nd", "half", "extra")):
            status_type = "inprogress"
        else:
            status_type = "notstarted"

        if live_only and status_type != "inprogress":
            continue

        home_score = _safe_int(home_obj.get("score"))
        away_score = _safe_int(away_obj.get("score"))
        if home_score is not None and home_score < 0:
            home_score = None
        if away_score is not None and away_score < 0:
            away_score = None

        start_ts = _parse_iso_ts(g.get("startTime"))
        minute = _parse_minute(g.get("gameTime"))
        if minute is None:
            minute = _parse_minute(g.get("gameTimeDisplay") or status_text)

        matches.append({
            "id": str(g.get("id") or f"{home_name}-{away_name}"),
            "home": home_name,
            "away": away_name,
            "homeScore": home_score,
            "awayScore": away_score,
            "startTimestamp": start_ts,
            "statusType": status_type,
            "statusDesc": status_text,
            "periodStart": None,
            "initialSec": 0,
            "minute": minute,
        })

    return matches


def _fetch_espn(live_only, date_str):
    url = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard"
    if date_str:
        url += "?dates=" + date_str.replace("-", "")
    payload = _http_get_json(url, timeout=5.0)

    matches = []
    for ev in (payload.get("events") or []):
        comps = ev.get("competitions") or []
        if not comps:
            continue
        comp = comps[0]
        competitors = comp.get("competitors") or []
        home_c = next((c for c in competitors if c.get("homeAway") == "home"), None)
        away_c = next((c for c in competitors if c.get("homeAway") == "away"), None)
        if not home_c or not away_c:
            continue

        home_name = ((home_c.get("team") or {}).get("displayName") or (home_c.get("team") or {}).get("name") or "").strip()
        away_name = ((away_c.get("team") or {}).get("displayName") or (away_c.get("team") or {}).get("name") or "").strip()
        if not home_name or not away_name:
            continue

        st = comp.get("status") or ev.get("status") or {}
        st_type_obj = st.get("type") or {}
        state = str(st_type_obj.get("state") or "").lower()
        desc = str(st_type_obj.get("shortDetail") or st_type_obj.get("description") or "")

        if state == "in":
            status_type = "inprogress"
        elif state == "post":
            status_type = "finished"
        else:
            status_type = "notstarted"

        if live_only and status_type != "inprogress":
            continue

        home_score = _safe_int(home_c.get("score")) if status_type != "notstarted" else None
        away_score = _safe_int(away_c.get("score")) if status_type != "notstarted" else None
        start_ts = _parse_iso_ts(comp.get("date") or ev.get("date"))
        minute = _parse_minute(st.get("displayClock") or desc)

        matches.append({
            "id": str(ev.get("id") or f"{home_name}-{away_name}"),
            "home": home_name,
            "away": away_name,
            "homeScore": home_score,
            "awayScore": away_score,
            "startTimestamp": start_ts,
            "statusType": status_type,
            "statusDesc": desc,
            "periodStart": None,
            "initialSec": 0,
            "minute": minute,
        })

    return matches


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        query = parse_qs(urlparse(self.path).query)
        live_only = query.get("live", ["false"])[0].lower() == "true"
        date_str = (query.get("date", [""])[0] or "").strip()
        if date_str and not re.match(r"^\d{4}-\d{2}-\d{2}$", date_str):
            date_str = ""

        providers = [
            ("sofascore", _fetch_sofascore),
            ("scores365", _fetch_scores365),
            ("espn", _fetch_espn),
        ]

        last_err = None
        for source_name, fn in providers:
            try:
                matches = fn(live_only, date_str)
                if matches or source_name == "espn":
                    body = json.dumps({
                        "ok": True,
                        "source": source_name,
                        "serverTime": int(time.time()),
                        "matches": matches,
                    }).encode("utf-8")
                    self.send_response(200)
                    self.send_header("Content-Type", "application/json; charset=utf-8")
                    self.send_header("Access-Control-Allow-Origin", "*")
                    self.send_header("Cache-Control", "s-maxage=15, stale-while-revalidate=10")
                    self.end_headers()
                    self.wfile.write(body)
                    return
            except Exception as exc:
                last_err = str(exc)

        body = json.dumps({
            "ok": False,
            "source": None,
            "serverTime": int(time.time()),
            "matches": [],
            "error": last_err or "Live score providers unavailable",
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
