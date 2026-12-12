from __future__ import annotations

import asyncio
import hashlib
import json
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import httpx
from bs4 import BeautifulSoup

from backend import config
from backend.database import (
    event_exists,
    get_city_telemetry,
    get_connectors,
    get_recent_events_for_dedup,
    insert_event,
    log_audit,
    query_events,
    upsert_city_telemetry,
    upsert_connector,
    utc_now_iso,
)
from backend.geo_india import INDIAN_CITIES, PRIMARY_STATE_CITIES, resolve_location
from backend.ml_engine import get_ml_engine


class SSEHub:
    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[str]] = set()

    def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=100)
        self._subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        self._subscribers.discard(q)

    def publish(self, event_type: str, payload: dict[str, Any]) -> None:
        msg = f"event: {event_type}\ndata: {json.dumps(payload)}\n\n"
        dead: list[asyncio.Queue[str]] = []
        for q in self._subscribers:
            try:
                q.put_nowait(msg)
            except asyncio.QueueFull:
                dead.append(q)
        for q in dead:
            self._subscribers.discard(q)


SSE_HUB = SSEHub()


def extract_hashtags(text: str, explicit: Optional[list[str]] = None) -> list[str]:
    found = re.findall(r"#([A-Za-z0-9_]+)", text)
    tags = [f"#{t}" for t in found]
    if explicit:
        for t in explicit:
            cleaned = t.strip()
            if not cleaned:
                continue
            if not cleaned.startswith("#"):
                cleaned = f"#{cleaned}"
            if cleaned.lower() not in [x.lower() for x in tags]:
                tags.append(cleaned)
    return tags or ["#IMD"]


def _deterministic_id(prefix: str, unique_key: str) -> str:
    digest = hashlib.sha1(unique_key.encode("utf-8")).hexdigest()[:10].upper()
    return f"{prefix}-{digest}"


def ingest_single_record(
    *,
    title: str,
    content: str,
    source_type: str,
    source_handle: str,
    city: Optional[str] = None,
    state: Optional[str] = None,
    latitude: Optional[float] = None,
    longitude: Optional[float] = None,
    event_timestamp: Optional[str] = None,
    hashtags: Optional[list[str]] = None,
    media_type: str = "none",
    media_url: Optional[str] = None,
    telemetry_override: Optional[dict[str, Any]] = None,
    forced_category: Optional[str] = None,
    forced_severity: Optional[str] = None,
    custom_id: Optional[str] = None,
    broadcast: bool = True,
    db_path: Optional[Path] = None,
) -> Optional[dict[str, Any]]:
    if custom_id and event_exists(custom_id, db_path=db_path):
        return None

    engine = get_ml_engine()
    combined_text = f"{title}. {content}".strip()
    city_info = resolve_location(
        text=combined_text,
        city=city,
        state=state,
        lat=latitude,
        lon=longitude,
    )
    lat = float(latitude) if latitude is not None else city_info.lat
    lon = float(longitude) if longitude is not None else city_info.lon
    ts = event_timestamp or utc_now_iso()
    tags = extract_hashtags(combined_text, hashtags)

    ml_cat = engine.classify_event(combined_text)
    category = forced_category or ml_cat["category"]

    telemetry = telemetry_override or get_city_telemetry(city_info.city, db_path=db_path) or {}
    cred = engine.assess_credibility(
        text=combined_text,
        source_type=source_type,
        predicted_category=category,
        city_info=city_info,
        telemetry=telemetry,
        has_media=media_type != "none" and bool(media_url),
        hashtags=tags,
    )

    candidates = get_recent_events_for_dedup(
        city=city_info.city,
        state=city_info.state,
        limit=120,
        db_path=db_path,
    )
    dup = engine.find_duplicate(
        text=combined_text,
        city_info=city_info,
        event_timestamp=ts,
        candidates=candidates,
    )

    verification_status = cred["verification_status"]
    duplicate_of_id = None
    similarity_score = 0.0
    reasons = list(cred["reasons"])
    if dup and source_type != "open_meteo":
        verification_status = "duplicate"
        duplicate_of_id = dup["duplicate_of_id"]
        similarity_score = dup["similarity_score"]
        reasons.insert(
            0,
            f"Near-duplicate ({similarity_score}% text & spatio-temporal match) of event {duplicate_of_id}",
        )

    record = {
        "id": custom_id or f"EVT-{uuid.uuid4().hex[:10].upper()}",
        "source_type": source_type,
        "source_handle": source_handle,
        "source_trust_score": config.SOURCE_TRUST_BASE.get(source_type, 60.0),
        "title": title.strip()[:180],
        "content": content.strip(),
        "hashtags": tags,
        "event_category": category,
        "ml_confidence": ml_cat["confidence"],
        "ml_keywords": ml_cat["keywords"],
        "city": city_info.city,
        "state": city_info.state,
        "region": city_info.region,
        "latitude": round(lat, 5),
        "longitude": round(lon, 5),
        "event_timestamp": ts,
        "ingested_at": utc_now_iso(),
        "media_type": media_type,
        "media_url": media_url,
        "verification_status": verification_status,
        "credibility_score": cred["credibility_score"],
        "fake_risk_reasons": reasons,
        "duplicate_of_id": duplicate_of_id,
        "similarity_score": similarity_score,
        "severity": forced_severity or cred["severity"],
        "telemetry_snapshot": telemetry,
        "admin_notes": None,
    }

    inserted = insert_event(record, db_path=db_path)
    if broadcast:
        SSE_HUB.publish("new_event", inserted)
    return inserted


WMO_LABELS: dict[int, str] = {
    0: "Clear Sky",
    1: "Mainly Clear",
    2: "Partly Cloudy",
    3: "Overcast",
    45: "Fog",
    48: "Depositing Rime Fog",
    51: "Light Drizzle",
    53: "Moderate Drizzle",
    55: "Dense Drizzle",
    61: "Light Rain",
    63: "Moderate Rain",
    65: "Heavy Rain",
    71: "Light Snow",
    73: "Moderate Snow",
    75: "Heavy Snow",
    80: "Rain Showers",
    81: "Moderate Showers",
    82: "Violent Showers",
    95: "Thunderstorm",
    96: "Thunderstorm with Hail",
    99: "Severe Hailstorm",
}


def _wmo_to_category_and_severity(
    code: int, temp_c: float, rain_mm: float, wind_kmh: float, humidity: float
) -> tuple[Optional[str], str, str]:
    label = WMO_LABELS.get(code, f"WMO-{code}")
    if code in (95, 96, 99):
        return "Thunderstorms", label, "Severe" if code == 99 else "High"
    if code in (45, 48):
        return "Fog", label, "High" if code == 48 else "Moderate"
    if rain_mm >= 35.0 or code == 82:
        return "Flooding", label, "Severe"
    if rain_mm > 0.1 or code in (51, 53, 55, 61, 63, 65, 80, 81):
        sev = "High" if rain_mm >= 15.0 or code == 65 else "Moderate" if rain_mm >= 2.0 else "Low"
        return "Rainfall", label, sev
    if temp_c >= 38.0:
        return "Heatwaves", label, "Severe" if temp_c >= 44.0 else "High"
    if wind_kmh >= 24.0:
        return "Strong Winds", label, "Severe" if wind_kmh >= 60.0 else "High" if wind_kmh >= 40.0 else "Moderate"
    if temp_c >= 33.0 and humidity < 25.0 and wind_kmh >= 16.0:
        return "Dust Storms", label, "Moderate"
    if humidity >= 86.0 and temp_c <= 17.0:
        return "Fog", f"{label} (Mist/Fog Watch)", "Low"
    # Calm clear weather updates live 36-State station telemetry without emitting a false weather alert
    return None, label, "Low"


async def sync_open_meteo_india(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Fetch REAL live meteorological data across all 79 stations in all 36 Indian States & UTs."""
    t0 = time.perf_counter()
    cities = INDIAN_CITIES  # All stations across all 28 States + 8 UTs (including 5 in Gujarat)
    chunk_size = 20
    ingested_count = 0
    telemetry_updated = 0
    error_msg: Optional[str] = None
    today_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            for i in range(0, len(cities), chunk_size):
                batch = cities[i : i + chunk_size]
                lat_str = ",".join(str(c.lat) for c in batch)
                lon_str = ",".join(str(c.lon) for c in batch)
                url = (
                    "https://api.open-meteo.com/v1/forecast"
                    f"?latitude={lat_str}&longitude={lon_str}"
                    "&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m"
                    "&daily=weather_code,temperature_2m_max,precipitation_sum,wind_speed_10m_max"
                    "&past_days=2&forecast_days=1"
                    "&timezone=Asia%2FKolkata"
                )
                resp = await client.get(url)
                resp.raise_for_status()
                payload = resp.json()
                items = payload if isinstance(payload, list) else [payload]

                for city_obj, item in zip(batch, items):
                    cur = item.get("current", {})
                    temp_c = float(cur.get("temperature_2m", 0.0))
                    humidity = float(cur.get("relative_humidity_2m", 0.0))
                    rain_mm = float(cur.get("precipitation", 0.0))
                    wind_kmh = float(cur.get("wind_speed_10m", 0.0))
                    gusts_kmh = float(cur.get("wind_gusts_10m", wind_kmh))
                    wmo_code = int(cur.get("weather_code", 0))
                    obs_time = str(cur.get("time") or utc_now_iso())
                    if len(obs_time) == 16:
                        obs_time = f"{obs_time}:00+05:30"

                    category, cond_label, severity = _wmo_to_category_and_severity(
                        wmo_code, temp_c, rain_mm, wind_kmh, humidity
                    )

                    snap = {
                        "city": city_obj.city,
                        "state": city_obj.state,
                        "latitude": city_obj.lat,
                        "longitude": city_obj.lon,
                        "temperature_c": temp_c,
                        "humidity_pct": humidity,
                        "precipitation_mm": rain_mm,
                        "wind_speed_kmh": wind_kmh,
                        "weather_code": wmo_code,
                        "condition_label": cond_label,
                        "source": "open-meteo.com",
                        "observed_at": obs_time,
                    }
                    upsert_city_telemetry(snap, db_path=db_path)
                    telemetry_updated += 1

                    # Ingest notable live weather alert for this State/UT (calm clear days stay in 36 Stations telemetry)
                    if category is not None:
                        cid = _deterministic_id("OM", f"{city_obj.city}-{today_date}-{category}")
                        title = f"{city_obj.city} ({city_obj.state}): {cond_label} · {temp_c}°C"
                        content = (
                            f"Live Open-Meteo station reading for {city_obj.city}, {city_obj.state}: "
                            f"Temp {temp_c}°C, Humidity {humidity}%, Precipitation {rain_mm} mm, "
                            f"Wind {wind_kmh} km/h (gusts {gusts_kmh} km/h), WMO {wmo_code} ({cond_label}). "
                            f"#IMD #OpenMeteo #{city_obj.state.replace(' ', '')}"
                        )
                        res = ingest_single_record(
                            title=title,
                            content=content,
                            source_type="open_meteo",
                            source_handle="Open-Meteo India Grid",
                            city=city_obj.city,
                            state=city_obj.state,
                            latitude=city_obj.lat,
                            longitude=city_obj.lon,
                            event_timestamp=obs_time,
                            hashtags=["#IMD", "#OpenMeteo", f"#{city_obj.city.replace(' ', '')}"],
                            telemetry_override=snap,
                            forced_category=category,
                            forced_severity=severity,
                            custom_id=cid,
                            db_path=db_path,
                        )
                        if res:
                            ingested_count += 1

                    # Also ingest historical past-day notable weather observations from daily array
                    daily = item.get("daily", {})
                    d_times = daily.get("time", [])
                    d_codes = daily.get("weather_code", [])
                    d_tmax = daily.get("temperature_2m_max", [])
                    d_rain = daily.get("precipitation_sum", [])
                    d_wind = daily.get("wind_speed_10m_max", [])
                    for dt_str, d_code, tmax, d_r, d_w in zip(d_times, d_codes, d_tmax, d_rain, d_wind):
                        if dt_str >= today_date:
                            continue
                        d_r_val = float(d_r or 0.0)
                        d_t_val = float(tmax or 25.0)
                        d_w_val = float(d_w or 10.0)
                        d_c_val = int(d_code or 0)
                        d_cat, d_lbl, d_sev = _wmo_to_category_and_severity(
                            d_c_val, d_t_val, d_r_val, d_w_val, humidity
                        )
                        if d_cat is not None:
                            d_cid = _deterministic_id("OMD", f"{city_obj.city}-{dt_str}")
                            d_res = ingest_single_record(
                                title=f"{city_obj.city} Daily Met Summary ({dt_str}): {d_lbl}",
                                content=(
                                    f"Observed daily meteorological summary for {city_obj.city}, {city_obj.state} on {dt_str}: "
                                    f"Max Temp {d_t_val}°C, Total Rain {d_r_val} mm, Peak Wind {d_w_val} km/h ({d_lbl}). #IMD #OpenMeteo"
                                ),
                                source_type="public_dataset",
                                source_handle="Open-Meteo Archive Feed",
                                city=city_obj.city,
                                state=city_obj.state,
                                latitude=city_obj.lat,
                                longitude=city_obj.lon,
                                event_timestamp=f"{dt_str}T12:00:00+05:30",
                                hashtags=["#IMD", "#OpenMeteo", "#DailySummary"],
                                telemetry_override={
                                    "temperature_c": d_t_val,
                                    "precipitation_mm": d_r_val,
                                    "wind_speed_kmh": d_w_val,
                                    "condition_label": d_lbl,
                                    "source": "open-meteo.com",
                                },
                                forced_category=d_cat,
                                forced_severity=d_sev,
                                custom_id=d_cid,
                                db_path=db_path,
                            )
                            if d_res:
                                ingested_count += 1
    except Exception as exc:
        error_msg = str(exc)

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    upsert_connector(
        {
            "id": "conn_open_meteo",
            "name": "Open-Meteo 36-State India Grid",
            "source_type": "open_meteo",
            "endpoint": "https://api.open-meteo.com/v1/forecast",
            "status": "active" if not error_msg else "paused",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": ingested_count,
            "avg_latency_ms": latency_ms,
            "description": "Real-time & past-day meteorological telemetry for all 36 Indian States/UTs",
        },
        db_path=db_path,
    )
    if ingested_count > 0 or telemetry_updated > 0:
        SSE_HUB.publish(
            "pipeline_sync",
            {"connector": "conn_open_meteo", "count": ingested_count, "telemetry_updated": telemetry_updated},
        )
    return {
        "live_online": error_msg is None,
        "telemetry_updated": telemetry_updated,
        "ingested": ingested_count,
        "latency_ms": latency_ms,
        "error": error_msg,
    }


def _parse_rfc822_or_iso(raw: Optional[str]) -> str:
    if not raw:
        return utc_now_iso()
    try:
        from email.utils import parsedate_to_datetime

        dt = parsedate_to_datetime(raw.strip())
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return utc_now_iso()


async def sync_google_news_imd(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Fetch real India weather & IMD headlines from Google News RSS."""
    t0 = time.perf_counter()
    url = "https://news.google.com/rss/search?q=IMD+weather+India+rain+heatwave+cyclone+when:7d&hl=en-IN&gl=IN&ceid=IN:en"
    ingested = 0
    error_msg: Optional[str] = None

    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            soup = BeautifulSoup(resp.text, "xml")
            items = soup.find_all("item")[:18]
            for item in items:
                title = item.find("title").get_text(" ", strip=True) if item.find("title") else ""
                if not title:
                    continue
                pub = item.find("pubDate").get_text(strip=True) if item.find("pubDate") else None
                source_el = item.find("source")
                publisher = source_el.get_text(strip=True) if source_el else "India Weather News"
                link = item.find("link").get_text(strip=True) if item.find("link") else title
                cid = _deterministic_id("GNR", link)
                res = ingest_single_record(
                    title=title[:175],
                    content=f"{title}. Source: {publisher}. #IMD #IndiaWeather",
                    source_type="rss_news",
                    source_handle=publisher,
                    event_timestamp=_parse_rfc822_or_iso(pub),
                    hashtags=["#IMD", "#IndiaWeather"],
                    custom_id=cid,
                    db_path=db_path,
                )
                if res:
                    ingested += 1
    except Exception as exc:
        error_msg = str(exc)

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    upsert_connector(
        {
            "id": "conn_google_news_imd",
            "name": "Google News IMD India RSS",
            "source_type": "rss_news",
            "endpoint": "https://news.google.com/rss/search?q=IMD+weather+India",
            "status": "active" if not error_msg else "paused",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": ingested,
            "avg_latency_ms": latency_ms,
            "description": "Live Indian meteorological & IMD news bulletins via public RSS",
        },
        db_path=db_path,
    )
    return {"online_ok": error_msg is None, "ingested": ingested, "latency_ms": latency_ms, "error": error_msg}


WEATHER_FILTER_TERMS = (
    "rain", "monsoon", "weather", "cyclone", "storm", "flood", "heat", "fog",
    "wind", "dust", "thunder", "lightning", "imd", "temperature", "alert", "forecast",
)
INDIA_FILTER_TERMS = tuple(
    [c.city.lower() for c in INDIAN_CITIES]
    + [c.state.lower() for c in INDIAN_CITIES]
    + ["india", "imd", "kerala", "maharashtra", "delhi", "mumbai", "chennai", "bengaluru", "kolkata"]
)


async def sync_mastodon_imd(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Fetch real public #IMD and #IndiaWeather social posts from Mastodon RSS."""
    t0 = time.perf_counter()
    feeds = [
        "https://mastodon.social/tags/IndiaWeather.rss",
        "https://mastodon.social/tags/IMD.rss",
    ]
    ingested = 0
    error_msg: Optional[str] = None

    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            for feed_url in feeds:
                resp = await client.get(feed_url)
                if resp.status_code != 200:
                    continue
                soup = BeautifulSoup(resp.text, "xml")
                for item in soup.find_all("item")[:15]:
                    desc_raw = item.find("description").get_text(" ", strip=True) if item.find("description") else ""
                    plain = BeautifulSoup(desc_raw, "html.parser").get_text(" ", strip=True)
                    low = plain.lower()
                    if not any(w in low for w in WEATHER_FILTER_TERMS):
                        continue
                    if not any(loc in low for loc in INDIA_FILTER_TERMS):
                        continue
                    link = item.find("link").get_text(strip=True) if item.find("link") else plain[:80]
                    pub = item.find("pubDate").get_text(strip=True) if item.find("pubDate") else None
                    author = item.find("dc:creator") or item.find("author")
                    handle = author.get_text(strip=True) if author else "@mastodon_weather"
                    cid = _deterministic_id("MAS", link)
                    res = ingest_single_record(
                        title=plain[:110] + ("..." if len(plain) > 110 else ""),
                        content=plain,
                        source_type="social_imd",
                        source_handle=handle,
                        event_timestamp=_parse_rfc822_or_iso(pub),
                        custom_id=cid,
                        db_path=db_path,
                    )
                    if res:
                        ingested += 1
    except Exception as exc:
        error_msg = str(exc)

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    upsert_connector(
        {
            "id": "conn_social_imd",
            "name": "Mastodon #IMD & #IndiaWeather Stream",
            "source_type": "social_imd",
            "endpoint": "https://mastodon.social/tags/IndiaWeather.rss",
            "status": "active" if not error_msg else "paused",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": ingested,
            "avg_latency_ms": latency_ms,
            "description": "Live public social weather posts tagged #IMD / #IndiaWeather",
        },
        db_path=db_path,
    )
    return {"online_ok": error_msg is None, "ingested": ingested, "latency_ms": latency_ms, "error": error_msg}


async def sync_gdacs_rss(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Fetch real UN/EC GDACS disaster bulletins relevant to India."""
    t0 = time.perf_counter()
    url = "https://www.gdacs.org/xml/rss.xml"
    ingested = 0
    error_msg: Optional[str] = None

    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            soup = BeautifulSoup(resp.text, "xml")
            for item in soup.find_all("item")[:25]:
                title = item.find("title").get_text(" ", strip=True) if item.find("title") else ""
                desc = item.find("description").get_text(" ", strip=True) if item.find("description") else ""
                combined = f"{title} {desc}".lower()
                has_india_country = bool(re.search(r"\bindia\b", combined))
                has_india_region = any(
                    k in combined
                    for k in (
                        "bay of bengal", "arabian sea", "odisha", "assam", "kerala",
                        "maharashtra", "delhi", "tamil nadu", "gujarat", "west bengal",
                        "andhra pradesh", "karnataka", "uttarakhand", "himachal", "andaman",
                    )
                )
                if has_india_country or has_india_region:
                    link = item.find("link").get_text(strip=True) if item.find("link") else title
                    pub = item.find("pubDate").get_text(strip=True) if item.find("pubDate") else None
                    cid = _deterministic_id("GDC", link)
                    res = ingest_single_record(
                        title=title[:175],
                        content=f"{desc[:450]} #IMD #GDACS",
                        source_type="rss_news",
                        source_handle="GDACS Disaster Alert",
                        event_timestamp=_parse_rfc822_or_iso(pub),
                        hashtags=["#IMD", "#GDACS"],
                        custom_id=cid,
                        db_path=db_path,
                    )
                    if res:
                        ingested += 1
    except Exception as exc:
        error_msg = str(exc)

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    upsert_connector(
        {
            "id": "conn_gdacs_rss",
            "name": "GDACS Global Disaster RSS",
            "source_type": "rss_news",
            "endpoint": url,
            "status": "active" if not error_msg else "paused",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": ingested,
            "avg_latency_ms": latency_ms,
            "description": "UN/EC live cyclone, flood, and severe weather RSS alerts for India",
        },
        db_path=db_path,
    )
    return {"online_ok": error_msg is None, "ingested": ingested, "latency_ms": latency_ms, "error": error_msg}


def ensure_connectors_registered(db_path: Optional[Path] = None) -> None:
    if get_connectors(db_path=db_path):
        return
    defaults = [
        {
            "id": "conn_open_meteo",
            "name": "Open-Meteo 36-State India Grid",
            "source_type": "open_meteo",
            "endpoint": "https://api.open-meteo.com/v1/forecast",
            "status": "active",
            "last_run_at": None,
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 0.0,
            "description": "Real-time & past-day meteorological telemetry for all 36 Indian States/UTs",
        },
        {
            "id": "conn_google_news_imd",
            "name": "Google News IMD India RSS",
            "source_type": "rss_news",
            "endpoint": "https://news.google.com/rss/search?q=IMD+weather+India",
            "status": "active",
            "last_run_at": None,
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 0.0,
            "description": "Live Indian meteorological & IMD news bulletins via public RSS",
        },
        {
            "id": "conn_social_imd",
            "name": "Mastodon #IMD & #IndiaWeather Stream",
            "source_type": "social_imd",
            "endpoint": "https://mastodon.social/tags/IndiaWeather.rss",
            "status": "active",
            "last_run_at": None,
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 0.0,
            "description": "Live public social weather posts tagged #IMD / #IndiaWeather",
        },
        {
            "id": "conn_gdacs_rss",
            "name": "GDACS Global Disaster RSS",
            "source_type": "rss_news",
            "endpoint": "https://www.gdacs.org/xml/rss.xml",
            "status": "active",
            "last_run_at": None,
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 0.0,
            "description": "UN/EC live cyclone, flood, and severe weather RSS alerts for India",
        },
        {
            "id": "conn_citizen_portal",
            "name": "Citizen Crowdsource Portal",
            "source_type": "citizen_report",
            "endpoint": "POST /api/reports",
            "status": "active",
            "last_run_at": None,
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 0.0,
            "description": "Geo-tagged public field reports with photo/video uploads",
        },
    ]
    for c in defaults:
        upsert_connector(c, db_path=db_path)


async def sync_all_real_sources(
    db_path: Optional[Path] = None, respect_paused: bool = False
) -> dict[str, Any]:
    ensure_connectors_registered(db_path=db_path)
    status_by_id = {c["id"]: c["status"] for c in get_connectors(db_path=db_path)}

    async def _run_or_skip(conn_id: str, fn):
        if respect_paused and status_by_id.get(conn_id) == "paused":
            return {"skipped": True, "reason": "paused"}
        return await fn(db_path=db_path)

    om_res, gnr_res, mas_res, gdc_res = await asyncio.gather(
        _run_or_skip("conn_open_meteo", sync_open_meteo_india),
        _run_or_skip("conn_google_news_imd", sync_google_news_imd),
        _run_or_skip("conn_social_imd", sync_mastodon_imd),
        _run_or_skip("conn_gdacs_rss", sync_gdacs_rss),
    )
    if any(
        isinstance(r, dict) and r.get("ingested", 0) > 0
        for r in (gnr_res, mas_res, gdc_res)
    ):
        SSE_HUB.publish(
            "pipeline_sync",
            {
                "connector": "all_sources",
                "google_news_imd": gnr_res.get("ingested", 0) if isinstance(gnr_res, dict) else 0,
                "mastodon_imd": mas_res.get("ingested", 0) if isinstance(mas_res, dict) else 0,
                "gdacs_rss": gdc_res.get("ingested", 0) if isinstance(gdc_res, dict) else 0,
            },
        )
    return {
        "open_meteo": om_res,
        "google_news_imd": gnr_res,
        "mastodon_imd": mas_res,
        "gdacs_rss": gdc_res,
    }


async def bootstrap_real_data_if_empty(db_path: Optional[Path] = None) -> None:
    """On an empty database, fetch REAL live weather & news across India (no fake seed data)."""
    ensure_connectors_registered(db_path=db_path)
    _, count = query_events(limit=1, db_path=db_path)
    if count == 0:
        res = await sync_all_real_sources(db_path=db_path)
        log_audit(
            actor="system",
            action="REAL_DATA_BOOTSTRAP",
            details=json.dumps(res),
            db_path=db_path,
        )
