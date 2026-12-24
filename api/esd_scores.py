from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from datetime import datetime, timezone
import json
import re
import time


def _safe_int(val):
    if val is None or isinstance(val, bool):
        return None
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def _parse_iso_ts(val):
    if val is None:
        return None
    if isinstance(val, (int, float)):
        v = int(val)
        return v // 1000 if v > 10**12 else v
    if isinstance(val, datetime):
        if val.tzinfo is None:
            val = val.replace(tzinfo=timezone.utc)
        return int(val.timestamp())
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
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return int(val)
    m = re.search(r"(\d+)", str(val))
    return int(m.group(1)) if m else None


def _period_initial_seconds(status_desc, time_obj):
    initial = getattr(time_obj, "initial", None) if time_obj is not None else None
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


def _enum_str(val):
    if val is None:
        return ""
    if hasattr(val, "value"):
        return str(val.value or "")
    return str(val)


def _fetch_sofascore(live_only, date_str):
    import esd

    client = esd.SofascoreClient()
    events = []

    if live_only:
        events = client.get_events(live=True) or []
    else:
        seen = {}
        try:
            for ev in (client.get_events(live=True) or []):
                ev_id = getattr(ev, "id", None)
                seen[str(ev_id) if ev_id is not None else id(ev)] = ev
        except Exception:
            pass

        try:
            if date_str:
                try:
                    day_events = client.get_events(date=date_str) or []
                except TypeError:
                    day_events = client.get_events(live=False) or []
            else:
                day_events = client.get_events(live=False) or []
            for ev in day_events:
                ev_id = getattr(ev, "id", None)
                key = str(ev_id) if ev_id is not None else id(ev)
                if key not in seen:
                    seen[key] = ev
        except Exception:
            pass

        events = list(seen.values())

    matches = []
    for ev in events:
        home_team = getattr(ev, "home_team", None)
        away_team = getattr(ev, "away_team", None)
        home_name = getattr(home_team, "name", "") or ""
        away_name = getattr(away_team, "name", "") or ""
        if not home_name or not away_name:
            continue

        status = getattr(ev, "status", None)
        status_type = _enum_str(getattr(status, "type", "")).lower()
        status_desc = _enum_str(getattr(status, "description", ""))

        home_score_obj = getattr(ev, "home_score", None)
        away_score_obj = getattr(ev, "away_score", None)
        home_score = _safe_int(
            getattr(home_score_obj, "current", None)
            if home_score_obj is not None and not isinstance(home_score_obj, (int, float))
            else home_score_obj
        )
        away_score = _safe_int(
            getattr(away_score_obj, "current", None)
            if away_score_obj is not None and not isinstance(away_score_obj, (int, float))
            else away_score_obj
        )

        time_obj = getattr(ev, "time", None)
        period_start = _parse_iso_ts(
            getattr(time_obj, "current_period_start_timestamp", None)
            or getattr(time_obj, "current_period_start", None)
            or getattr(ev, "current_period_start_timestamp", None)
        )
        start_ts = _parse_iso_ts(
            getattr(ev, "start_timestamp", None)
            or getattr(ev, "start_time", None)
        )
        initial_sec = _period_initial_seconds(status_desc, time_obj)

        matches.append({
            "id": str(getattr(ev, "id", "")),
            "home": home_name,
            "away": away_name,
            "homeScore": home_score,
            "awayScore": away_score,
            "startTimestamp": start_ts,
            "statusType": status_type,
            "statusDesc": status_desc,
            "periodStart": period_start,
            "initialSec": initial_sec,
            "minute": _parse_minute(getattr(time_obj, "played", None)),
        })

    return matches


def _fetch_scores365(live_only, date_str):
    import esd

    client = esd.Scores365Client()
    games = client.get_games(date_str or "today") or []
    matches = []

    for g in games:
        home_obj = getattr(g, "home_competitor", None) or getattr(g, "home_team", None) or getattr(g, "home", None)
        away_obj = getattr(g, "away_competitor", None) or getattr(g, "away_team", None) or getattr(g, "away", None)
        home_name = getattr(home_obj, "name", "") if home_obj is not None else ""
        away_name = getattr(away_obj, "name", "") if away_obj is not None else ""
        if not home_name or not away_name:
            continue

        status_text = _enum_str(getattr(g, "status_text", None) or getattr(g, "status", ""))
        status_lower = status_text.lower()
        is_live = bool(getattr(g, "is_live", False)) or any(
            k in status_lower for k in ("live", "1st", "2nd", "half", "extra", "'")
        )
        if live_only and not is_live:
            continue

        home_score = _safe_int(getattr(home_obj, "score", None) if home_obj is not None else getattr(g, "home_score", None))
        away_score = _safe_int(getattr(away_obj, "score", None) if away_obj is not None else getattr(g, "away_score", None))
        if home_score is not None and home_score < 0:
            home_score = None
        if away_score is not None and away_score < 0:
            away_score = None

        start_ts = _parse_iso_ts(getattr(g, "start_time", None) or getattr(g, "start_timestamp", None))
        minute = _parse_minute(getattr(g, "game_time", None) or getattr(g, "minute", None) or status_text)

        if any(k in status_lower for k in ("final", "ended", "ft", "finished")):
            status_type = "finished"
        elif is_live:
            status_type = "inprogress"
        else:
            status_type = "notstarted"

        matches.append({
            "id": str(getattr(g, "id", f"{home_name}-{away_name}")),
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


def _fetch_besoccer(live_only, date_str):
    import esd

    client = esd.BeSoccerClient()
    games = client.get_matches(date_str or "today") or []
    matches = []

    for g in games:
        home_obj = getattr(g, "home_team", None) or getattr(g, "home", None)
        away_obj = getattr(g, "away_team", None) or getattr(g, "away", None)
        home_name = home_obj if isinstance(home_obj, str) else (getattr(home_obj, "name", "") or "")
        away_name = away_obj if isinstance(away_obj, str) else (getattr(away_obj, "name", "") or "")
        if not home_name or not away_name:
            continue

        status_text = _enum_str(getattr(g, "status", "") or getattr(g, "state", ""))
        status_lower = status_text.lower()
        minute = _parse_minute(getattr(g, "minute", None) or status_text)
        is_live = any(k in status_lower for k in ("live", "play", "half", "1st", "2nd")) or (
            minute is not None and "fin" not in status_lower and "ft" not in status_lower
        )
        if live_only and not is_live:
            continue

        home_score = _safe_int(getattr(g, "home_score", None) or getattr(g, "result_home", None))
        away_score = _safe_int(getattr(g, "away_score", None) or getattr(g, "result_away", None))
        start_ts = _parse_iso_ts(getattr(g, "start_timestamp", None) or getattr(g, "date", None) or getattr(g, "kickoff", None))

        if any(k in status_lower for k in ("fin", "ft", "end")):
            status_type = "finished"
        elif is_live:
            status_type = "inprogress"
        else:
            status_type = "notstarted"

        matches.append({
            "id": str(getattr(g, "id", f"{home_name}-{away_name}")),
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



def _fetch_espn_fallback(live_only, date_str):
    import urllib.request

    url = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard"
    if date_str:
        url += "?dates=" + date_str.replace("-", "")
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=6) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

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

        home_name = (home_c.get("team") or {}).get("displayName") or (home_c.get("team") or {}).get("name") or ""
        away_name = (away_c.get("team") or {}).get("displayName") or (away_c.get("team") or {}).get("name") or ""
        if not home_name or not away_name:
            continue

        st = (comp.get("status") or ev.get("status") or {})
        st_type_obj = st.get("type") or {}
        state = str(st_type_obj.get("state") or "").lower()  # pre, in, post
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
            ("besoccer", _fetch_besoccer),
            ("espn", _fetch_espn_fallback),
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
            "error": last_err or "EasySoccerData providers unavailable",
        }).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)
