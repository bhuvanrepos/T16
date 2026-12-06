from __future__ import annotations

import asyncio
import json
import random
import re
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

import httpx
from bs4 import BeautifulSoup

from backend.config import DB_PATH, SOURCE_TRUST_BASE
from backend.database import (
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
from backend.geo_india import INDIAN_CITIES, resolve_location
from backend.ml_engine import get_ml_engine
from backend.sample_media import ensure_sample_media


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
    broadcast: bool = True,
    db_path: Path = DB_PATH,
) -> dict[str, Any]:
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
    if dup:
        verification_status = "duplicate"
        duplicate_of_id = dup["duplicate_of_id"]
        similarity_score = dup["similarity_score"]
        reasons.insert(
            0,
            f"Near-duplicate ({similarity_score}% text & spatio-temporal match) of event {duplicate_of_id}",
        )

    record = {
        "id": f"EVT-{uuid.uuid4().hex[:10].upper()}",
        "source_type": source_type,
        "source_handle": source_handle,
        "source_trust_score": SOURCE_TRUST_BASE.get(source_type, 60.0),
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
        "severity": cred["severity"],
        "telemetry_snapshot": telemetry,
        "admin_notes": None,
    }

    inserted = insert_event(record, db_path=db_path)
    if broadcast:
        SSE_HUB.publish("new_event", inserted)
    return inserted


def _wmo_to_category_and_label(code: int, temp_c: float, rain_mm: float, wind_kmh: float) -> tuple[str, str]:
    if code in (95, 96, 99):
        return "Thunderstorms", "Thunderstorm Activity"
    if code in (45, 48):
        return "Fog", "Dense Fog / Mist"
    if rain_mm >= 15.0 or code in (65, 82):
        return "Flooding" if rain_mm >= 35.0 else "Rainfall", "Heavy Rain"
    if rain_mm > 0.2 or code in (51, 53, 55, 61, 63, 80, 81):
        return "Rainfall", "Rain / Showers"
    if wind_kmh >= 38.0:
        return "Strong Winds", "High Surface Winds"
    if temp_c >= 40.0:
        return "Heatwaves", "Extreme Heatwave"
    if temp_c >= 35.0 and wind_kmh >= 24.0:
        return "Dust Storms", "Hot Dusty Gusts"
    return "Rainfall" if code >= 50 else "Strong Winds", "Active Weather Observation"


async def sync_open_meteo_india(db_path: Path = DB_PATH) -> dict[str, Any]:
    """Fetch live real-time weather across 16 key Indian cities from Open-Meteo (free, no key)."""
    t0 = time.perf_counter()
    target_cities = INDIAN_CITIES[:16]
    lat_str = ",".join(str(c.lat) for c in target_cities)
    lon_str = ",".join(str(c.lon) for c in target_cities)
    url = (
        "https://api.open-meteo.com/v1/forecast"
        f"?latitude={lat_str}&longitude={lon_str}"
        "&current=temperature_2m,relative_humidity_2m,precipitation,weather_code,wind_speed_10m"
        "&timezone=Asia%2FKolkata"
    )

    ingested_events: list[dict[str, Any]] = []
    live_online = False

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(url)
            resp.raise_for_status()
            payload = resp.json()
            live_online = True
            items = payload if isinstance(payload, list) else [payload]

            for city_obj, item in zip(target_cities, items):
                cur = item.get("current", {})
                temp_c = float(cur.get("temperature_2m", 28.0))
                humidity = float(cur.get("relative_humidity_2m", 60.0))
                rain_mm = float(cur.get("precipitation", 0.0))
                wind_kmh = float(cur.get("wind_speed_10m", 12.0))
                wmo_code = int(cur.get("weather_code", 0))
                category, cond_label = _wmo_to_category_and_label(wmo_code, temp_c, rain_mm, wind_kmh)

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
                    "observed_at": utc_now_iso(),
                }
                upsert_city_telemetry(snap, db_path=db_path)

                # Emit notable or sampled telemetry alerts
                if rain_mm > 0.2 or temp_c >= 38.0 or wind_kmh >= 24.0 or wmo_code in (45, 48, 95, 96, 99):
                    title = f"Open-Meteo Station {city_obj.city}: {cond_label} ({temp_c}°C)"
                    content = (
                        f"Live telemetry from {city_obj.city}, {city_obj.state}: "
                        f"Temp {temp_c}°C, Precipitation {rain_mm} mm, Wind {wind_kmh} km/h, "
                        f"Humidity {humidity}%. WMO code {wmo_code}. #IMD #OpenMeteo"
                    )
                    evt = ingest_single_record(
                        title=title,
                        content=content,
                        source_type="open_meteo",
                        source_handle="Open-Meteo India Grid",
                        city=city_obj.city,
                        state=city_obj.state,
                        latitude=city_obj.lat,
                        longitude=city_obj.lon,
                        hashtags=["#IMD", "#OpenMeteo", f"#{city_obj.city.replace(' ', '')}"],
                        telemetry_override=snap,
                        forced_category=category,
                        db_path=db_path,
                    )
                    ingested_events.append(evt)
    except Exception:
        live_online = False

    # If external network unreachable or no threshold exceeded, emit 2 fresh station snapshots from cache
    if not ingested_events:
        sample_cities = random.sample(target_cities, 2)
        for city_obj in sample_cities:
            cached = get_city_telemetry(city_obj.city, db_path=db_path) or {
                "temperature_c": 31.4,
                "humidity_pct": 64.0,
                "precipitation_mm": 4.2,
                "wind_speed_kmh": 19.5,
                "weather_code": 61,
                "condition_label": "Station Sync",
                "source": "open-meteo-cache",
                "observed_at": utc_now_iso(),
            }
            evt = ingest_single_record(
                title=f"Automated Telemetry Update — {city_obj.city} ({cached.get('temperature_c', 30)}°C)",
                content=(
                    f"Continuous station sync for {city_obj.city}, {city_obj.state}: "
                    f"Temp {cached.get('temperature_c')}°C, Rain {cached.get('precipitation_mm')} mm, "
                    f"Wind {cached.get('wind_speed_kmh')} km/h. #IMD #Telemetry"
                ),
                source_type="open_meteo",
                source_handle="Open-Meteo India Grid",
                city=city_obj.city,
                state=city_obj.state,
                latitude=city_obj.lat,
                longitude=city_obj.lon,
                hashtags=["#IMD", "#Telemetry"],
                telemetry_override=cached,
                db_path=db_path,
            )
            ingested_events.append(evt)

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    upsert_connector(
        {
            "id": "conn_open_meteo",
            "name": "Open-Meteo Live India API",
            "source_type": "open_meteo",
            "endpoint": "https://api.open-meteo.com/v1/forecast",
            "status": "active",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": len(ingested_events),
            "avg_latency_ms": latency_ms,
            "description": "Free key-less meteorological telemetry across Indian cities",
        },
        db_path=db_path,
    )
    SSE_HUB.publish("pipeline_sync", {"connector": "conn_open_meteo", "count": len(ingested_events), "live_online": live_online})
    return {"live_online": live_online, "ingested": len(ingested_events), "latency_ms": latency_ms}


async def sync_public_rss(db_path: Path = DB_PATH) -> dict[str, Any]:
    """Fetch open weather/disaster RSS bulletins (GDACS / ReliefWeb) and classify India items."""
    t0 = time.perf_counter()
    rss_urls = [
        "https://www.gdacs.org/xml/rss.xml",
    ]
    ingested = 0
    online_ok = False
    try:
        async with httpx.AsyncClient(timeout=6.0) as client:
            for url in rss_urls:
                resp = await client.get(url)
                if resp.status_code != 200:
                    continue
                online_ok = True
                soup = BeautifulSoup(resp.text, "xml")
                items = soup.find_all("item")[:20]
                for item in items:
                    title_el = item.find("title")
                    desc_el = item.find("description")
                    title = title_el.get_text(" ", strip=True) if title_el else ""
                    desc = desc_el.get_text(" ", strip=True) if desc_el else ""
                    combined = f"{title} {desc}".lower()
                    if any(k in combined for k in ("india", "bengal", "arabian sea", "odisha", "assam", "kerala", "maharashtra", "delhi")):
                        ingest_single_record(
                            title=title[:170] or "GDACS Regional Weather Bulletin",
                            content=f"{desc[:400]} #IMD #GDACS",
                            source_type="rss_news",
                            source_handle="GDACS Disaster RSS",
                            hashtags=["#IMD", "#GDACS"],
                            db_path=db_path,
                        )
                        ingested += 1
                        if ingested >= 3:
                            break
    except Exception:
        online_ok = False

    if ingested == 0:
        fallback_bulletins = [
            (
                "IMD Coastal Bulletin: Squally winds and rough sea conditions along Odisha & Andhra coast",
                "Public meteorological bulletin advises fishermen off Puri and Visakhapatnam as surface gusts reach 62 km/h. #IMD #WindWarning",
                "Puri",
                "Odisha",
            ),
            (
                "IMD Agromet Advisory: Heavy rainfall & isolated thunderstorm alert for Assam Valley",
                "Regional weather bulletin forecasts 75mm rain and lightning squalls across Guwahati and upper Assam. #IMD #AssamRain",
                "Guwahati",
                "Assam",
            ),
        ]
        title, content, city, state = random.choice(fallback_bulletins)
        ingest_single_record(
            title=title,
            content=content,
            source_type="rss_news",
            source_handle="India Weather RSS Aggregator",
            city=city,
            state=state,
            hashtags=["#IMD", "#WeatherBulletin"],
            db_path=db_path,
        )
        ingested = 1

    latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    upsert_connector(
        {
            "id": "conn_public_rss",
            "name": "Public Weather & Disaster RSS",
            "source_type": "rss_news",
            "endpoint": "https://www.gdacs.org/xml/rss.xml",
            "status": "active",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": ingested,
            "avg_latency_ms": latency_ms,
            "description": "Open XML/RSS feeds for weather advisories & disaster alerts",
        },
        db_path=db_path,
    )
    return {"online_ok": online_ok, "ingested": ingested, "latency_ms": latency_ms}


SOCIAL_STREAM_POOL = [
    ("Heavy showers & waterlogging near Dadar TT circle right now, slow traffic #IMD #MumbaiRains", "Mumbai", "Maharashtra", "@mumbai_commuter", "/media/mumbai_rain.svg"),
    ("Severe thunderstorm with loud thunderclaps and lightning flashes over Patna Boring Road #IMD #Thunderstorm", "Patna", "Bihar", "@patna_skywatch", "/media/patna_storm.svg"),
    ("Blistering afternoon heat at 45.4C in Jaipur, hot loo winds blowing across MI Road #IMD #Heatwave", "Jaipur", "Rajasthan", "@jaipur_met", "/media/delhi_heat.svg"),
    ("Dense morning fog dropped visibility under 35m near Amritsar bypass, headlights on #IMD #FogAlert", "Amritsar", "Punjab", "@punjab_highway", "/media/amritsar_fog.svg"),
    ("Fierce dust storm andhi turning skies orange in Jodhpur, dust haze everywhere #IMD #DustStorm", "Jodhpur", "Rajasthan", "@thar_observer", "/media/jaipur_dust.svg"),
    ("High velocity winds around 72 km/h shaking coastal hoardings near Visakhapatnam RK Beach #IMD #StrongWinds", "Visakhapatnam", "Andhra Pradesh", "@vizag_coast", "/media/puri_winds.svg"),
    ("Water entering ground level shops in Velachery after continuous downpour #IMD #ChennaiFloods", "Chennai", "Tamil Nadu", "@chennai_citizen", "/media/chennai_flood.svg"),
    ("BREAKING NASA confirms 500 km/h snowstorm blizzard hitting Chennai Marina Beach tonight forward to 10 groups!", "Chennai", "Tamil Nadu", "@viral_forward_bot", None),
]


def ingest_imd_social_batch(count: int = 3, db_path: Path = DB_PATH) -> list[dict[str, Any]]:
    t0 = time.perf_counter()
    chosen = random.sample(SOCIAL_STREAM_POOL, min(count, len(SOCIAL_STREAM_POOL)))
    created: list[dict[str, Any]] = []
    for text, city, state, handle, media in chosen:
        evt = ingest_single_record(
            title=f"{city} Live Social Update ({handle})",
            content=text,
            source_type="social_imd",
            source_handle=handle,
            city=city,
            state=state,
            media_type="image" if media else "none",
            media_url=media,
            db_path=db_path,
        )
        created.append(evt)
    latency_ms = round((time.perf_counter() - t0) * 1000.0, 1)
    upsert_connector(
        {
            "id": "conn_social_imd",
            "name": "#IMD Social Hashtag Collector",
            "source_type": "social_imd",
            "endpoint": "stream://hashtags/#IMD,#IndiaWeather",
            "status": "active",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": len(created),
            "avg_latency_ms": latency_ms,
            "description": "Collects geo-tagged #IMD & regional weather social posts",
        },
        db_path=db_path,
    )
    return created


def seed_initial_data(db_path: Path = DB_PATH) -> None:
    ensure_sample_media()

    # Always ensure all 5 connectors exist
    default_connectors = [
        {
            "id": "conn_open_meteo",
            "name": "Open-Meteo Live India API",
            "source_type": "open_meteo",
            "endpoint": "https://api.open-meteo.com/v1/forecast",
            "status": "active",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 145.0,
            "description": "Free key-less meteorological telemetry across Indian cities",
        },
        {
            "id": "conn_social_imd",
            "name": "#IMD Social Hashtag Collector",
            "source_type": "social_imd",
            "endpoint": "stream://hashtags/#IMD,#IndiaWeather",
            "status": "active",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 42.0,
            "description": "Collects geo-tagged #IMD & regional weather social posts",
        },
        {
            "id": "conn_public_rss",
            "name": "Public Weather & Disaster RSS",
            "source_type": "rss_news",
            "endpoint": "https://www.gdacs.org/xml/rss.xml",
            "status": "active",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 210.0,
            "description": "Open XML/RSS feeds for weather advisories & disaster alerts",
        },
        {
            "id": "conn_citizen_portal",
            "name": "Citizen Crowdsource Portal",
            "source_type": "citizen_report",
            "endpoint": "POST /api/reports",
            "status": "active",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 28.0,
            "description": "Geo-tagged public field reports with photo/video uploads",
        },
        {
            "id": "conn_public_datasets",
            "name": "Open Weather Datasets (IMD/Data.gov)",
            "source_type": "public_dataset",
            "endpoint": "batch://datasets/india_weather_archive",
            "status": "active",
            "last_run_at": utc_now_iso(),
            "total_ingested": 0,
            "last_run_count": 0,
            "avg_latency_ms": 65.0,
            "description": "Bulk open-data station records & historical baselines",
        },
    ]
    if not get_connectors(db_path=db_path):
        for c in default_connectors:
            upsert_connector(c, db_path=db_path)

    # Seed baseline city telemetry so ML cross-verification always has realistic context
    baseline_telemetry = [
        ("New Delhi", "Delhi", 28.6139, 77.2090, 44.8, 19.0, 0.0, 18.0, 0, "Extreme Heat"),
        ("Mumbai", "Maharashtra", 19.0760, 72.8777, 27.4, 92.0, 28.5, 34.0, 65, "Heavy Monsoon Rain"),
        ("Chennai", "Tamil Nadu", 13.0827, 80.2707, 31.2, 84.0, 18.2, 26.0, 63, "Coastal Rain"),
        ("Bengaluru", "Karnataka", 12.9716, 77.5946, 23.6, 82.0, 6.4, 16.0, 61, "Moderate Rain"),
        ("Kolkata", "West Bengal", 22.5726, 88.3639, 30.1, 88.0, 12.0, 42.0, 95, "Thunderstorm"),
        ("Hyderabad", "Telangana", 17.3850, 78.4867, 29.5, 76.0, 8.0, 29.0, 95, "Thunderstorm"),
        ("Ahmedabad", "Gujarat", 23.0225, 72.5714, 43.2, 22.0, 0.0, 22.0, 0, "Hot & Dry"),
        ("Jaipur", "Rajasthan", 26.9124, 75.7873, 44.6, 16.0, 0.0, 36.0, 1, "Dusty Heat"),
        ("Jodhpur", "Rajasthan", 26.2389, 73.0243, 43.9, 14.0, 0.0, 44.0, 2, "Dust Storm Belt"),
        ("Patna", "Bihar", 25.5941, 85.1376, 31.0, 86.0, 14.5, 38.0, 95, "Severe Thunderstorm"),
        ("Guwahati", "Assam", 26.1445, 91.7362, 26.8, 94.0, 42.0, 21.0, 65, "Flood-Inducing Rain"),
        ("Bhubaneswar", "Odisha", 20.2961, 85.8245, 29.2, 87.0, 16.0, 64.0, 82, "Gale Squalls"),
        ("Puri", "Odisha", 19.8135, 85.8312, 28.5, 90.0, 22.0, 76.0, 82, "Coastal Gale Winds"),
        ("Amritsar", "Punjab", 31.6340, 74.8723, 11.2, 96.0, 0.0, 5.0, 45, "Dense Fog"),
        ("Lucknow", "Uttar Pradesh", 26.8467, 80.9462, 13.5, 93.0, 0.0, 6.5, 45, "Morning Fog"),
        ("Srinagar", "Jammu and Kashmir", 34.0837, 74.7973, 4.8, 91.0, 1.2, 11.0, 45, "Valley Fog"),
        ("Cherrapunji", "Meghalaya", 25.2702, 91.7323, 21.4, 98.0, 88.0, 24.0, 65, "Extreme Orographic Rain"),
        ("Visakhapatnam", "Andhra Pradesh", 17.6868, 83.2185, 29.0, 86.0, 11.0, 62.0, 80, "High Coastal Winds"),
    ]
    for city, state, lat, lon, temp, hum, rain, wind, code, label in baseline_telemetry:
        if not get_city_telemetry(city, db_path=db_path):
            upsert_city_telemetry(
                {
                    "city": city,
                    "state": state,
                    "latitude": lat,
                    "longitude": lon,
                    "temperature_c": temp,
                    "humidity_pct": hum,
                    "precipitation_mm": rain,
                    "wind_speed_kmh": wind,
                    "weather_code": code,
                    "condition_label": label,
                    "source": "imd-baseline-sync",
                    "observed_at": utc_now_iso(),
                },
                db_path=db_path,
            )

    _, existing_count = query_events(limit=1, db_path=db_path)
    if existing_count > 0:
        return

    now = datetime.now(timezone.utc)

    def ago(hours: float) -> str:
        return (now - timedelta(hours=hours)).isoformat()

    seed_records = [
        # Verified Rainfall & Flooding
        ("IMD Colaba: 124mm Heavy Rainfall", "Continuous monsoon rainfall lashes Mumbai suburbs overnight with 124mm recorded at Colaba station #IMD #MumbaiRains", "open_meteo", "IMD Automatic Weather Station", "Mumbai", "Maharashtra", ago(1.5), "image", "/media/mumbai_rain.svg"),
        ("Sion & Hindmata Waterlogging Alert", "Severe urban flooding and knee-deep waterlogging submerge Sion railway underpass after incessant downpour #IMD #MumbaiFloods", "citizen_report", "Rohan Deshmukh (Citizen)", "Mumbai", "Maharashtra", ago(1.2), "image", "/media/mumbai_rain.svg"),
        ("Duplicate Repost: Mumbai Sion Flooding", "Severe urban flooding and knee deep waterlogging submerge Sion railway underpass after incessant downpour #IMD #MumbaiFloods", "social_imd", "@urban_alerts_in", "Mumbai", "Maharashtra", ago(1.0), "none", None),
        ("Cherrapunji Extreme Orographic Rain", "Orographic rainfall intensifies across Cherrapunji exceeding 210mm in 12 hours triggering hillside runoff #IMD #Meghalaya", "public_dataset", "IMD Northeast Dataset", "Cherrapunji", "Meghalaya", ago(3.0), "image", "/media/mumbai_rain.svg"),
        ("Brahmaputra Flood Watch in Guwahati", "Brahmaputra river crosses danger mark triggering flash floods in low-lying Guwahati riverside wards #IMD #FloodAlert", "rss_news", "Assam State Disaster RSS", "Guwahati", "Assam", ago(4.5), "image", "/media/chennai_flood.svg"),
        ("Chennai Velachery Street Inundation", "Heavy waterlogging and drainage overflow submerge residential streets across Velachery Chennai #IMD #ChennaiFloods", "social_imd", "@tn_weather_watch", "Chennai", "Tamil Nadu", ago(6.0), "image", "/media/chennai_flood.svg"),
        ("Kochi Coastal Monsoon Showers", "Persistent monsoon showers soak Kochi and Ernakulam port corridor with 48mm rainfall #IMD #KeralaRains", "open_meteo", "Open-Meteo India Grid", "Kochi", "Kerala", ago(8.0), "none", None),
        ("Bengaluru Evening Rain Spell", "Moderate rain showers and overcast skies across Bengaluru Indiranagar and Outer Ring Road #IMD #BengaluruRains", "citizen_report", "Ananya Rao (Citizen)", "Bengaluru", "Karnataka", ago(10.0), "none", None),
        # Thunderstorms
        ("Patna Severe Lightning & Thunderstorm", "Severe thunderstorm with frequent cloud-to-ground lightning hits Patna and adjoining Gangetic plains #IMD #Lightning", "open_meteo", "IMD Doppler Radar Patna", "Patna", "Bihar", ago(2.2), "image", "/media/patna_storm.svg"),
        ("Kolkata Kalbaisakhi Norwester Squall", "Kalbaisakhi norwester thunderstorm with hailstorm and thunderclaps strikes Kolkata metropolitan region #IMD #Storm", "rss_news", "Eastern Weather Bulletin", "Kolkata", "West Bengal", ago(5.4), "image", "/media/patna_storm.svg"),
        ("Hyderabad Convective Lightning Alert", "Intense convective thunderclouds bring loud thunderclaps and lightning streaks across Hyderabad #IMD #Thunderstorm", "social_imd", "@hyd_met_live", "Hyderabad", "Telangana", ago(12.0), "image", "/media/patna_storm.svg"),
        ("Shimla Hill Hailstorm & Thunder", "Evening hailstorm and thunderstorm squall hit Shimla and Solan ridges affecting apple orchards #IMD #Himachal", "citizen_report", "Vikram Thakur (Citizen)", "Shimla", "Himachal Pradesh", ago(16.0), "none", None),
        ("Ranchi Electrical Storm Observation", "Squally thunderstorm activity with continuous lightning bolts observed over Ranchi plateau #IMD #Thunderstorm", "public_dataset", "Jharkhand Met Archive", "Ranchi", "Jharkhand", ago(24.0), "none", None),
        # Heatwaves
        ("Delhi NCR Red Alert Heatwave 45.8C", "Severe heatwave grips New Delhi as Safdarjung and Mungeshpur touch 45.8C maximum temperature #IMD #Heatwave", "open_meteo", "IMD Safdarjung Station", "New Delhi", "Delhi", ago(2.8), "image", "/media/delhi_heat.svg"),
        ("Duplicate Forward: Delhi 45.8C Heatwave", "Severe heatwave grips New Delhi as Safdarjung and Mungeshpur touch 45.8C maximum temperature #IMD #Heatwave", "social_imd", "@delhi_news_rt", "New Delhi", "Delhi", ago(2.5), "none", None),
        ("Jaisalmer Extreme Loo 47.6C", "Scorching loo winds push Jaisalmer desert mercury past 47.6 degrees Celsius under severe heatwave #IMD #Loo", "public_dataset", "Rajasthan Met Grid", "Jaisalmer", "Rajasthan", ago(7.0), "image", "/media/delhi_heat.svg"),
        ("Ahmedabad Daytime Heat Stress 44.5C", "Hot dry heatwave persists over Ahmedabad with daytime temperature reaching 44.5C #IMD #HeatAlert", "open_meteo", "Open-Meteo India Grid", "Ahmedabad", "Gujarat", ago(14.0), "image", "/media/delhi_heat.svg"),
        ("Nagpur Vidarbha Heatwave Advisory", "Warm night and extreme heatwave advisory issued for Nagpur and Vidarbha belt at 45.1C #IMD #Heatwave", "rss_news", "Central India Met RSS", "Nagpur", "Maharashtra", ago(28.0), "none", None),
        # Fog
        ("Delhi IGI Airport CAT-III Dense Fog", "Dense to very dense winter fog reduces runway visibility below 30 meters at IGI Airport New Delhi #IMD #FogAlert", "open_meteo", "IMD Palam Observatory", "New Delhi", "Delhi", ago(18.0), "image", "/media/amritsar_fog.svg"),
        ("Amritsar Zero Visibility Highway Fog", "Thick radiation fog shrouds Amritsar highways dropping visibility under 25 meters delaying morning trains #IMD #Fog", "social_imd", "@punjab_rail_watch", "Amritsar", "Punjab", ago(20.0), "image", "/media/amritsar_fog.svg"),
        ("Lucknow Expressway Morning Fog", "Dense morning fog blankets Lucknow and Agra expressway corridor forcing traffic crawl #IMD #DenseFog", "citizen_report", "Saurabh Verma (Citizen)", "Lucknow", "Uttar Pradesh", ago(32.0), "image", "/media/amritsar_fog.svg"),
        ("Srinagar Valley Freezing Mist & Fog", "Visibility drops under 50m across Srinagar valley amid freezing early morning fog #IMD #KashmirWeather", "public_dataset", "IMD Srinagar Station", "Srinagar", "Jammu and Kashmir", ago(40.0), "none", None),
        # Dust Storms
        ("Jodhpur Severe Andhi Dust Storm", "Violent dust storm andhi hits Jodhpur turning afternoon skies orange and dropping visibility #IMD #DustStorm", "social_imd", "@marwar_sky", "Jodhpur", "Rajasthan", ago(3.8), "image", "/media/jaipur_dust.svg"),
        ("Jaipur Thar Dust Plume Alert", "Blowing sand and convective dust storm sweep across Jaipur urban corridor #IMD #Andhi", "open_meteo", "Open-Meteo India Grid", "Jaipur", "Rajasthan", ago(9.5), "image", "/media/jaipur_dust.svg"),
        ("Bhopal Pre-Monsoon Dusty Squall", "Dry dust-raising winds whip across Bhopal and central plains reducing air clarity #IMD #DustAlert", "citizen_report", "Meera Patel (Citizen)", "Bhopal", "Madhya Pradesh", ago(36.0), "none", None),
        # Strong Winds
        ("Puri Coast 82 km/h Cyclonic Gale Winds", "Cyclonic gale-force strong winds at 82 km/h lash Puri coastline ahead of Bay of Bengal depression #IMD #StrongWinds", "open_meteo", "IMD Cyclone Warning Centre", "Puri", "Odisha", ago(1.8), "image", "/media/puri_winds.svg"),
        ("Bhubaneswar High Velocity Wind Squall", "High-velocity gusts exceeding 68 km/h snap power lines across Bhubaneswar coastal belt #IMD #WindAlert", "rss_news", "Odisha Disaster RSS", "Bhubaneswar", "Odisha", ago(5.0), "image", "/media/puri_winds.svg"),
        ("Visakhapatnam Port Wind Warning", "Squally coastal strong winds at 64 km/h churn rough waves off Visakhapatnam harbor #IMD #StrongWinds", "social_imd", "@vizag_port_met", "Visakhapatnam", "Andhra Pradesh", ago(15.0), "image", "/media/puri_winds.svg"),
        ("Mumbai Marine Drive Squally Gusts", "Strong onshore winds reaching 58 km/h sweep across Mumbai Marine Drive promenade #IMD #WindWarning", "citizen_report", "Karan Mehta (Citizen)", "Mumbai", "Maharashtra", ago(22.0), "none", None),
        # Additional multi-day spread for rich time-series & state coverage
        ("Uttarakhand Cloudburst Flash Flood", "Flash flood alert issued in Dehradun foothills after intense cloudburst swells mountain streams #IMD #FlashFlood", "rss_news", "Himalayan Alert RSS", "Dehradun", "Uttarakhand", ago(48.0), "image", "/media/chennai_flood.svg"),
        ("Varanasi Heavy Rain & Lightning", "Evening thunderstorm and heavy rain showers soak Varanasi ghats with frequent lightning #IMD #UPWeather", "social_imd", "@kashi_weather", "Varanasi", "Uttar Pradesh", ago(54.0), "none", None),
        ("Surat Coastal Strong Breeze & Rain", "Pre-monsoon rain squalls and strong coastal gusts sweep across Surat diamond corridor #IMD #GujaratRain", "public_dataset", "Gujarat Met Dataset", "Surat", "Gujarat", ago(62.0), "none", None),
        ("Pune Ghat Section Heavy Rainfall", "Widespread heavy rainfall lashes Pune and Lonavala ghat sections triggering waterfall runoff #IMD #PuneRains", "citizen_report", "Aditi Kulkarni (Citizen)", "Pune", "Maharashtra", ago(72.0), "image", "/media/mumbai_rain.svg"),
        ("Panaji Monsoon Downpour", "Steady southwest monsoon rainfall continues across Panaji and North Goa coast #IMD #GoaWeather", "open_meteo", "Open-Meteo India Grid", "Panaji", "Goa", ago(84.0), "none", None),
        ("Chandigarh Morning Radiation Fog", "Dense winter fog covers Chandigarh tricity slowing early highway commuters #IMD #FogAlert", "public_dataset", "Punjab-Haryana Met Archive", "Chandigarh", "Chandigarh", ago(96.0), "image", "/media/amritsar_fog.svg"),
        ("Leh High Altitude Strong Winds", "Howling mountain winds at 62 km/h sweep across Leh passes under clear cold skies #IMD #HighWinds", "open_meteo", "IMD Leh Station", "Leh", "Ladakh", ago(108.0), "none", None),
        # Intentional Fake / Misleading / Hoax entries caught by ML verification
        ("BREAKING: Snowstorm Blizzard in Chennai!", "URGENT forward to 10 groups: Snowstorm and -15C blizzard hitting Chennai Marina Beach tonight! #IMD #Viral", "social_imd", "@fake_weather_spam", "Chennai", "Tamil Nadu", ago(2.0), "none", None),
        ("Hoax: 500 km/h Super Cyclone in Jaipur", "BREAKING NASA confirms 500 km/h super cyclone destroying Jaipur desert in 2 hours click bit.ly/scam! #IMD", "social_imd", "@clickbait_alerts", "Jaipur", "Rajasthan", ago(4.0), "none", None),
        ("Recycled Video Claim: Bhubaneswar Submerged", "SHOCKING viral video from 2015 reused claiming Bhubaneswar completely submerged under 50ft water send money to relief link! #IMD", "social_imd", "@rumor_mill_in", "Bhubaneswar", "Odisha", ago(6.5), "none", None),
        ("Unverified Claim: 70C Heatwave Tomorrow", "WhatsApp forward: Earth axis tilted causing 70 degree Celsius heatwave in Hyderabad tomorrow switch off phones! #IMD", "citizen_report", "Anonymous Forward", "Hyderabad", "Telangana", ago(11.0), "none", None),
    ]

    for title, content, src_type, handle, city, state, ts, m_type, m_url in seed_records:
        ingest_single_record(
            title=title,
            content=content,
            source_type=src_type,
            source_handle=handle,
            city=city,
            state=state,
            event_timestamp=ts,
            media_type=m_type,
            media_url=m_url,
            broadcast=False,
            db_path=db_path,
        )

    log_audit(
        actor="system",
        action="SEED_INITIAL_DATA",
        details=f"Seeded {len(seed_records)} initial multi-source India weather records",
        db_path=db_path,
    )
