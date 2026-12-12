from __future__ import annotations

import asyncio
import hashlib
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

import httpx
from bs4 import BeautifulSoup

from backend.database import db_session, utc_now_iso
from backend.geo_india import PRIMARY_STATE_CITIES, haversine_km, resolve_location
from backend.ml_engine import get_ml_engine

SEASON_DEFINITIONS = [
    {
        "id": "Summer",
        "label": "Summer / Pre-Monsoon (Mar – May)",
        "months": [3, 4, 5],
        "typical_hazards": ["Heatwaves", "Dust Storms", "Thunderstorms"],
        "summary": "Severe heatwaves (Loo) across North/West/Central plains, Thar dust storms (Andhi), and Kalbaisakhi lightning squalls in East India.",
        "precautions": {
            "before": [
                "Track IMD Heatwave Yellow/Orange/Red alerts and monitor local wet-bulb/humidity stress.",
                "Stock Oral Rehydration Salts (ORS), drinking water stations, and insulate tin/concrete roofs with white reflective paint.",
                "Secure loose rooftop sheets, hoardings, and weak tree branches before pre-monsoon dust/thunder squalls.",
            ],
            "during": [
                "Avoid outdoor labor or travel between 12:00 PM and 4:00 PM when temperatures exceed 40°C.",
                "During Andhi dust storms or lightning, stay indoors away from windows, metal poles, and isolated trees.",
                "Watch for heatstroke signs (dizziness, hot dry skin, confusion) — move victim to shade and cool immediately.",
            ],
            "rescue_and_helplines": [
                "Emergency: 112 | Medical Ambulance: 108 | Disaster Helpline: 1078",
                "Heatwave shelters & water kiosks coordinated via nearest District Rescue & Weather Station.",
            ],
        },
    },
    {
        "id": "Monsoon",
        "label": "Southwest Monsoon (Jun – Sep)",
        "months": [6, 7, 8, 9],
        "typical_hazards": ["Flooding", "Rainfall", "Thunderstorms"],
        "summary": "Prolonged riverine floods (Assam, Bihar, UP, WB), coastal/urban inundation (Mumbai, Gujarat, Goa), and Himalayan/Western Ghats cloudbursts & landslides.",
        "precautions": {
            "before": [
                "Clear local stormwater drains and check elevation/flood-zone status before peak monsoon months.",
                "Prepare a waterproof Go-Bag with medicines, torch, power bank, dry food, and copies of ID documents.",
                "Avoid non-essential hill travel during IMD Red alerts for Uttarakhand, Himachal, Sikkim, and Kerala ghats.",
            ],
            "during": [
                "Never walk or drive through moving floodwater or submerged underpasses (30 cm of moving water can sweep vehicles).",
                "Switch off main electricity and gas valves if floodwater enters ground-floor rooms.",
                "Evacuate immediately to higher ground if landslide cracks, muddy spring water, or river danger-mark alerts appear.",
            ],
            "rescue_and_helplines": [
                "Emergency: 112 | NDRF / State Disaster Control: 1070 / 1078",
                "Pin exact victim location on MausamPulse Citizen Portal to alert the nearest Rescue & Weather Station.",
            ],
        },
    },
    {
        "id": "Post-Monsoon",
        "label": "Post-Monsoon & Cyclone Season (Oct – Nov)",
        "months": [10, 11],
        "typical_hazards": ["Strong Winds", "Flooding", "Rainfall"],
        "summary": "Peak Bay of Bengal & Arabian Sea tropical cyclones, coastal storm surges (Odisha, AP, WB, TN, Puducherry, Gujarat), and Northeast Monsoon rain.",
        "precautions": {
            "before": [
                "Fishermen and coastal boats must strictly heed IMD marine gale warnings and return to harbor early.",
                "Reinforce shutters/glass, trim overhanging trees, and charge backup batteries before cyclone landfall.",
                "Identify your nearest cyclone shelter and evacuation route along eastern and western coastal districts.",
            ],
            "during": [
                "Do not step outside during the calm 'eye' of a cyclone—destructive winds reverse rapidly right after.",
                "Stay away from coastal beaches, tidal creeks, and snapped overhead power lines.",
                "Follow official NDRF/SDRF evacuation orders in low-lying storm-surge zones without delay.",
            ],
            "rescue_and_helplines": [
                "Emergency: 112 | Cyclone / Coast Guard Search & Rescue: 1554 | Disaster: 1078",
                "Coastal Rescue & Weather Stations coordinate evacuations and post-cyclone relief.",
            ],
        },
    },
    {
        "id": "Winter",
        "label": "Winter (Dec – Feb)",
        "months": [12, 1, 2],
        "typical_hazards": ["Fog", "Strong Winds", "Rainfall"],
        "summary": "Persistent dense fog (<50m visibility) & cold waves across the Indo-Gangetic belt, plus Himalayan snowfall, frost, and avalanches.",
        "precautions": {
            "before": [
                "Check rail, flight, and highway visibility advisories before early-morning travel across North India.",
                "Ensure vehicles have working yellow fog lamps, reflective strips, and defoggers.",
                "Store warm layered clothing and safe heating gear in Himalayan/northern districts.",
            ],
            "during": [
                "Drive slowly in dense fog using low-beam headlights and hazard distance markers—never stop on expressway lanes.",
                "Never burn coal or charcoal sigris inside closed unventilated rooms (fatal carbon monoxide risk).",
                "Avoid snowbound steep slopes during avalanche warnings in J&K, Ladakh, HP, and Uttarakhand.",
            ],
            "rescue_and_helplines": [
                "Emergency: 112 | Highway Patrol: 1033 | Disaster Helpline: 1078",
                "Check Cold Wave shelter availability via local municipal & Rescue Response Hubs.",
            ],
        },
    },
]

SEASON_BY_MONTH = {
    12: "Winter", 1: "Winter", 2: "Winter",
    3: "Summer", 4: "Summer", 5: "Summer",
    6: "Monsoon", 7: "Monsoon", 8: "Monsoon", 9: "Monsoon",
    10: "Post-Monsoon", 11: "Post-Monsoon",
}


def get_season_precautions() -> list[dict[str, Any]]:
    return SEASON_DEFINITIONS


def _hist_id(prefix: str, key: str) -> str:
    return f"{prefix}-{hashlib.sha1(key.encode('utf-8')).hexdigest()[:10].upper()}"


def _extract_impact_numbers(text: str) -> tuple[int, int, str]:
    low = text.lower()
    deaths = 0
    affected = 0
    damage_parts: list[str] = []

    m_death = re.search(r"(\d[\d,]*)\s*(?:people\s+)?(?:dead|deaths?|killed|fatalities|died|lost lives)", low)
    if m_death:
        val = int(m_death.group(1).replace(",", ""))
        if not (2020 <= val <= 2030):
            deaths = val
    else:
        m_death2 = re.search(r"death toll[^0-9]{0,20}(\d[\d,]*)", low)
        if m_death2:
            val = int(m_death2.group(1).replace(",", ""))
            if not (2020 <= val <= 2030):
                deaths = val

    m_aff = re.search(r"(\d[\d,]*)\s*(?:people\s+)?(?:evacuated|displaced|affected|stranded|homeless)", low)
    if m_aff:
        val = int(m_aff.group(1).replace(",", ""))
        if not (2020 <= val <= 2030):
            affected = val
    elif "thousands" in low and any(w in low for w in ("evacuated", "homeless", "affected", "displaced")):
        affected = 2000

    for kw, label in [
        ("crore", "Economic / property loss reported"),
        ("home", "Residential & house damage"),
        ("farmland", "Crop & farmland damage"),
        ("crop", "Agricultural crop loss"),
        ("road", "Road / infrastructure disruption"),
        ("bridge", "Bridge / transport damage"),
        ("power", "Power & grid disruption"),
        ("evacuat", "Mass evacuation executed"),
    ]:
        if kw in low and label not in damage_parts:
            damage_parts.append(label)

    return deaths, affected, "; ".join(damage_parts) if damage_parts else "Reported severe weather impact"


def _upsert_historical_batch(records: list[dict[str, Any]], db_path: Optional[Path] = None) -> int:
    if not records:
        return 0
    inserted = 0
    with db_session(db_path) as conn:
        for rec in records:
            conn.execute(
                """
                INSERT INTO historical_events (
                    id, title, summary, season, event_category, event_date, month_num,
                    city, state, region, latitude, longitude, source_name, source_url,
                    record_kind, severity, deaths_reported, affected_reported, damage_summary,
                    peak_temp_c, min_temp_c, rain_mm, wind_kmh, created_at
                ) VALUES (
                    :id, :title, :summary, :season, :event_category, :event_date, :month_num,
                    :city, :state, :region, :latitude, :longitude, :source_name, :source_url,
                    :record_kind, :severity, :deaths_reported, :affected_reported, :damage_summary,
                    :peak_temp_c, :min_temp_c, :rain_mm, :wind_kmh, :created_at
                )
                ON CONFLICT(id) DO UPDATE SET
                    deaths_reported = MAX(historical_events.deaths_reported, excluded.deaths_reported),
                    affected_reported = MAX(historical_events.affected_reported, excluded.affected_reported),
                    damage_summary = CASE
                        WHEN length(excluded.damage_summary) > length(historical_events.damage_summary)
                        THEN excluded.damage_summary ELSE historical_events.damage_summary
                    END
                """,
                rec,
            )
            inserted += 1
    return inserted


async def sync_historical_open_meteo(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Fetch 365 days of REAL daily historical observations across all 36 State/UT stations."""
    end_dt = datetime.now(timezone.utc).date() - timedelta(days=5)
    start_dt = end_dt - timedelta(days=364)
    cities = PRIMARY_STATE_CITIES  # 36 cities (all 28 States + 8 UTs)
    chunk_size = 18
    records: list[dict[str, Any]] = []
    err_msg: Optional[str] = None

    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            for i in range(0, len(cities), chunk_size):
                batch = cities[i : i + chunk_size]
                lat_str = ",".join(str(c.lat) for c in batch)
                lon_str = ",".join(str(c.lon) for c in batch)
                url = (
                    "https://archive-api.open-meteo.com/v1/archive"
                    f"?latitude={lat_str}&longitude={lon_str}"
                    f"&start_date={start_dt.isoformat()}&end_date={end_dt.isoformat()}"
                    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max"
                    "&timezone=Asia%2FKolkata"
                )
                resp = await client.get(url)
                resp.raise_for_status()
                payload = resp.json()
                items = payload if isinstance(payload, list) else [payload]

                for city_obj, item in zip(batch, items):
                    daily = item.get("daily", {})
                    dates = daily.get("time", [])
                    codes = daily.get("weather_code", [])
                    tmax_arr = daily.get("temperature_2m_max", [])
                    tmin_arr = daily.get("temperature_2m_min", [])
                    rain_arr = daily.get("precipitation_sum", [])
                    wind_arr = daily.get("wind_speed_10m_max", [])

                    # Track peak extremes per (city, season) + notable extreme days (avoid 13k-row bloat)
                    for dt_str, code, tmax, tmin, rain, wind in zip(
                        dates, codes, tmax_arr, tmin_arr, rain_arr, wind_arr
                    ):
                        if tmax is None or tmin is None:
                            continue
                        tmax_v = float(tmax)
                        tmin_v = float(tmin)
                        rain_v = float(rain or 0.0)
                        wind_v = float(wind or 0.0)
                        code_v = int(code or 0)
                        month_num = int(dt_str[5:7])
                        season = SEASON_BY_MONTH[month_num]

                        category: Optional[str] = None
                        severity = "Moderate"
                        dmg = ""

                        if rain_v >= 65.0:
                            category = "Flooding"
                            severity = "Severe"
                            dmg = f"Extreme deluge ({rain_v:.1f} mm/day) — high urban/river flood risk"
                        elif rain_v >= 35.0:
                            category = "Rainfall"
                            severity = "High"
                            dmg = f"Heavy monsoon/storm rainfall ({rain_v:.1f} mm/day)"
                        elif code_v in (95, 96, 99):
                            category = "Thunderstorms"
                            severity = "High" if code_v >= 96 else "Moderate"
                            dmg = f"Convective thunderstorm activity (WMO {code_v})"
                        elif tmax_v >= 42.0:
                            category = "Heatwaves"
                            severity = "Severe" if tmax_v >= 45.0 else "High"
                            dmg = f"Extreme thermal stress ({tmax_v:.1f}°C peak)"
                        elif wind_v >= 38.0:
                            category = "Strong Winds"
                            severity = "Severe" if wind_v >= 55.0 else "High"
                            dmg = f"High surface wind gusts ({wind_v:.1f} km/h)"
                        elif season == "Winter" and (tmin_v <= 4.0 or code_v in (45, 48)):
                            category = "Fog"
                            severity = "High" if tmin_v <= 1.0 else "Moderate"
                            dmg = f"Cold wave / dense fog conditions (Min {tmin_v:.1f}°C)"
                        elif season == "Summer" and tmax_v >= 38.0 and wind_v >= 28.0:
                            category = "Dust Storms"
                            severity = "Moderate"
                            dmg = f"Hot dry dusty gusts ({tmax_v:.1f}°C, {wind_v:.1f} km/h)"

                        if category is None:
                            continue

                        records.append(
                            {
                                "id": _hist_id("ARCH", f"{city_obj.city}-{dt_str}-{category}"),
                                "title": f"{city_obj.city} ({city_obj.state}) — {category} Episode",
                                "summary": (
                                    f"Open-Meteo 1-Year Archive observation for {city_obj.city}, {city_obj.state} on {dt_str}: "
                                    f"Max {tmax_v:.1f}°C, Min {tmin_v:.1f}°C, Rain {rain_v:.1f} mm, Max Wind {wind_v:.1f} km/h."
                                ),
                                "season": season,
                                "event_category": category,
                                "event_date": dt_str,
                                "month_num": month_num,
                                "city": city_obj.city,
                                "state": city_obj.state,
                                "region": city_obj.region,
                                "latitude": city_obj.lat,
                                "longitude": city_obj.lon,
                                "source_name": "Open-Meteo Historical Archive",
                                "source_url": "https://open-meteo.com/en/docs/historical-weather-api",
                                "record_kind": "archive_weather",
                                "severity": severity,
                                "deaths_reported": 0,
                                "affected_reported": 0,
                                "damage_summary": dmg,
                                "peak_temp_c": round(tmax_v, 1),
                                "min_temp_c": round(tmin_v, 1),
                                "rain_mm": round(rain_v, 1),
                                "wind_kmh": round(wind_v, 1),
                                "created_at": utc_now_iso(),
                            }
                        )
    except Exception as exc:
        err_msg = str(exc)

    saved = _upsert_historical_batch(records, db_path=db_path)
    return {
        "source": "open_meteo_archive",
        "window": f"{start_dt.isoformat()} to {end_dt.isoformat()}",
        "saved": saved,
        "error": err_msg,
    }


async def sync_historical_disaster_impact(db_path: Optional[Path] = None) -> dict[str, Any]:
    """Fetch real documented Indian disaster impact reports (deaths, evacuations, damage) from ReliefWeb, NASA EONET & News RSS."""
    engine = get_ml_engine()
    records: list[dict[str, Any]] = []
    errors: list[str] = []

    foreign_countries = (
        "pakistan", "afghanistan", "myanmar", "nepal", "bangladesh",
        "bhutan", "china", "sri lanka", "tibet", "iran", "thailand", "maldives",
    )

    async with httpx.AsyncClient(timeout=12.0, follow_redirects=True) as client:
        # 1. NASA EONET India Events (past 365 days, strictly filtered to India)
        try:
            r_eonet = await client.get(
                "https://eonet.gsfc.nasa.gov/api/v3/events?days=365&status=all&bbox=68.0,37.5,97.5,6.5"
            )
            if r_eonet.status_code == 200:
                for ev in r_eonet.json().get("events", []):
                    title = ev.get("title", "NASA EONET India Event")
                    t_low = title.lower()
                    if any(fc in t_low for fc in foreign_countries):
                        continue
                    if ("wildfire in" in t_low or "flood in" in t_low) and "india" not in t_low:
                        continue
                    cat_raw = (ev.get("categories") or [{}])[0].get("title", "Severe Storms")
                    geoms = ev.get("geometry") or []
                    if not geoms:
                        continue
                    g = geoms[-1]
                    coords = g.get("coordinates") or []
                    if len(coords) < 2 or not isinstance(coords[0], (int, float)):
                        continue
                    lon, lat = float(coords[0]), float(coords[1])
                    city_info = resolve_location(text=title, lat=lat, lon=lon)
                    if "india" not in t_low and haversine_km(lat, lon, city_info.lat, city_info.lon) > 350.0:
                        continue
                    dt_str = str(g.get("date", utc_now_iso()))[:10]
                    month_num = int(dt_str[5:7]) if len(dt_str) >= 7 else 6
                    season = SEASON_BY_MONTH.get(month_num, "Monsoon")
                    mapped_cat = "Strong Winds" if "storm" in cat_raw.lower() else "Flooding" if "flood" in cat_raw.lower() else "Heatwaves"
                    records.append(
                        {
                            "id": _hist_id("EONET", ev.get("id", title)),
                            "title": title[:175],
                            "summary": f"NASA Earth Observatory (EONET) tracked {cat_raw} event near {city_info.city}, {city_info.state} on {dt_str}.",
                            "season": season,
                            "event_category": mapped_cat,
                            "event_date": dt_str,
                            "month_num": month_num,
                            "city": city_info.city,
                            "state": city_info.state,
                            "region": city_info.region,
                            "latitude": round(lat, 4),
                            "longitude": round(lon, 4),
                            "source_name": "NASA EONET",
                            "source_url": ev.get("link") or "https://eonet.gsfc.nasa.gov/",
                            "record_kind": "disaster_impact",
                            "severity": "Severe",
                            "deaths_reported": 0,
                            "affected_reported": 0,
                            "damage_summary": f"Satellite-tracked {cat_raw} hazard event",
                            "peak_temp_c": None,
                            "min_temp_c": None,
                            "rain_mm": None,
                            "wind_kmh": None,
                            "created_at": utc_now_iso(),
                        }
                    )
        except Exception as exc:
            errors.append(f"EONET: {exc}")

        # 2. ReliefWeb Official Disasters RSS (UN OCHA)
        try:
            r_rw = await client.get("https://reliefweb.int/disasters/rss.xml")
            if r_rw.status_code == 200:
                soup = BeautifulSoup(r_rw.text, "xml")
                for item in soup.find_all("item"):
                    raw_text = item.get_text(" ", strip=True)
                    if not re.search(r"\bindia\b", raw_text.lower()):
                        continue
                    title = item.find("title").get_text(" ", strip=True) if item.find("title") else "India Disaster"
                    desc_html = item.find("description").get_text(" ", strip=True) if item.find("description") else ""
                    desc = BeautifulSoup(desc_html, "html.parser").get_text(" ", strip=True)
                    link = item.find("link").get_text(strip=True) if item.find("link") else "https://reliefweb.int"
                    pub_dt = _parse_date_yyyy_mm_dd(item.find("pubDate").get_text(strip=True) if item.find("pubDate") else None)
                    month_num = int(pub_dt[5:7])
                    season = SEASON_BY_MONTH.get(month_num, "Monsoon")
                    city_info = resolve_location(text=f"{title} {desc}")
                    ml_cat = engine.classify_event(f"{title} {desc}")["category"]
                    deaths, affected, dmg = _extract_impact_numbers(f"{title} {desc}")
                    records.append(
                        {
                            "id": _hist_id("RWB", link),
                            "title": title[:175],
                            "summary": desc[:480] or title,
                            "season": season,
                            "event_category": ml_cat,
                            "event_date": pub_dt,
                            "month_num": month_num,
                            "city": city_info.city,
                            "state": city_info.state,
                            "region": city_info.region,
                            "latitude": city_info.lat,
                            "longitude": city_info.lon,
                            "source_name": "UN ReliefWeb",
                            "source_url": link,
                            "record_kind": "disaster_impact",
                            "severity": "Severe",
                            "deaths_reported": deaths,
                            "affected_reported": affected,
                            "damage_summary": dmg,
                            "peak_temp_c": None,
                            "min_temp_c": None,
                            "rain_mm": None,
                            "wind_kmh": None,
                            "created_at": utc_now_iso(),
                        }
                    )
        except Exception as exc:
            errors.append(f"ReliefWeb: {exc}")

        # 3. Real Seasonal Disaster Impact News RSS (deaths, evacuations, damage across India over 1 year)
        seasonal_queries = [
            "India+flood+OR+landslide+deaths+evacuated+when:1y",
            "India+cyclone+OR+heatwave+OR+cold+wave+deaths+damage+when:1y",
        ]
        skip_terms = (
            "nepal", "pakistan", "bangladesh", "sri lanka", "china", "myanmar",
            "five years", "between 2000", "25 years", "decade", "year of extremes",
        )
        for q in seasonal_queries:
            try:
                url = f"https://news.google.com/rss/search?q={q}&hl=en-IN&gl=IN&ceid=IN:en"
                r_gn = await client.get(url)
                if r_gn.status_code != 200:
                    continue
                soup = BeautifulSoup(r_gn.text, "xml")
                for item in soup.find_all("item")[:20]:
                    title = item.find("title").get_text(" ", strip=True) if item.find("title") else ""
                    if not title:
                        continue
                    t_low = title.lower()
                    if any(st in t_low for st in skip_terms):
                        continue
                    if not re.search(r"\bindia\b|\bassam\b|\bkerala\b|\bodisha\b|\bgujarat\b|\bmumbai\b|\bdelhi\b|\bchennai\b|\bbihar\b|\buttar pradesh\b|\bandhra\b|\btamil nadu\b|\bhimachal\b|\buttarakhand\b|\brajasthan\b|\bwest bengal\b", t_low):
                        continue
                    link = item.find("link").get_text(strip=True) if item.find("link") else title
                    pub_dt = _parse_date_yyyy_mm_dd(item.find("pubDate").get_text(strip=True) if item.find("pubDate") else None)
                    source_el = item.find("source")
                    pub_name = source_el.get_text(strip=True) if source_el else "India Disaster Report"
                    month_num = int(pub_dt[5:7])
                    season = SEASON_BY_MONTH.get(month_num, "Monsoon")
                    if "southern india" in t_low or "south india" in t_low:
                        city_info = resolve_location(city="Chennai", state="Tamil Nadu")
                    elif "eastern india" in t_low or "east india" in t_low:
                        city_info = resolve_location(city="Bhubaneswar", state="Odisha")
                    elif "northeast" in t_low:
                        city_info = resolve_location(city="Guwahati", state="Assam")
                    elif "western india" in t_low or "west india" in t_low:
                        city_info = resolve_location(city="Mumbai", state="Maharashtra")
                    else:
                        city_info = resolve_location(text=title)
                    ml_cat = engine.classify_event(title)["category"]
                    deaths, affected, dmg = _extract_impact_numbers(title)
                    if deaths == 0 and affected == 0 and not any(w in t_low for w in ("flood", "cyclone", "heatwave", "cold", "landslide", "storm", "fog", "rain", "death", "damage")):
                        continue
                    records.append(
                        {
                            "id": _hist_id("IMP", link),
                            "title": title[:175],
                            "summary": f"Reported by {pub_name} on {pub_dt}: {title}",
                            "season": season,
                            "event_category": ml_cat,
                            "event_date": pub_dt,
                            "month_num": month_num,
                            "city": city_info.city,
                            "state": city_info.state,
                            "region": city_info.region,
                            "latitude": city_info.lat,
                            "longitude": city_info.lon,
                            "source_name": pub_name,
                            "source_url": link,
                            "record_kind": "disaster_impact",
                            "severity": "Severe" if deaths > 0 or affected > 0 else "High",
                            "deaths_reported": deaths,
                            "affected_reported": affected,
                            "damage_summary": dmg,
                            "peak_temp_c": None,
                            "min_temp_c": None,
                            "rain_mm": None,
                            "wind_kmh": None,
                            "created_at": utc_now_iso(),
                        }
                    )
            except Exception as exc:
                errors.append(f"NewsImpact: {exc}")

    saved = _upsert_historical_batch(records, db_path=db_path)
    return {"source": "disaster_impact", "saved": saved, "errors": errors}


def _parse_date_yyyy_mm_dd(raw: Optional[str]) -> str:
    if not raw:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")
    try:
        from email.utils import parsedate_to_datetime

        dt = parsedate_to_datetime(raw.strip())
        return dt.astimezone(timezone.utc).strftime("%Y-%m-%d")
    except Exception:
        return datetime.now(timezone.utc).strftime("%Y-%m-%d")


async def sync_all_historical(db_path: Optional[Path] = None) -> dict[str, Any]:
    arch_res, imp_res = await asyncio.gather(
        sync_historical_open_meteo(db_path=db_path),
        sync_historical_disaster_impact(db_path=db_path),
    )
    return {"archive": arch_res, "impact": imp_res}


def query_historical_events(
    *,
    season: Optional[str] = None,
    region: Optional[str] = None,
    state: Optional[str] = None,
    category: Optional[str] = None,
    record_kind: Optional[str] = None,
    limit: int = 300,
    db_path: Optional[Path] = None,
) -> dict[str, Any]:
    clauses: list[str] = []
    params: list[Any] = []
    if season and season != "All":
        clauses.append("season = ?")
        params.append(season)
    if region and region != "All":
        clauses.append("region = ?")
        params.append(region)
    if state:
        clauses.append("LOWER(state) = LOWER(?)")
        params.append(state)
    if category:
        clauses.append("event_category = ?")
        params.append(category)
    if record_kind:
        clauses.append("record_kind = ?")
        params.append(record_kind)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with db_session(db_path) as conn:
        rows = conn.execute(
            f"""
            SELECT * FROM historical_events
            {where_sql}
            ORDER BY (CASE WHEN deaths_reported > 0 OR affected_reported > 0 THEN 0 ELSE 1 END),
                     event_date DESC
            LIMIT ?
            """,
            [*params, limit],
        ).fetchall()
        items = [dict(r) for r in rows]

        agg = conn.execute(
            f"""
            SELECT
                COUNT(*) AS total_records,
                COALESCE(SUM(deaths_reported), 0) AS total_deaths,
                COALESCE(SUM(affected_reported), 0) AS total_affected,
                COUNT(DISTINCT state) AS states_affected,
                MAX(peak_temp_c) AS max_temp,
                MIN(min_temp_c) AS min_temp,
                MAX(rain_mm) AS max_rain,
                MAX(wind_kmh) AS max_wind
            FROM historical_events
            {where_sql}
            """,
            params,
        ).fetchone()

        month_rows = conn.execute(
            f"""
            SELECT month_num,
                   COUNT(*) AS events,
                   COALESCE(SUM(deaths_reported), 0) AS deaths
            FROM historical_events
            {where_sql}
            GROUP BY month_num
            ORDER BY month_num ASC
            """,
            params,
        ).fetchall()

        state_rows = conn.execute(
            f"""
            SELECT state, region,
                   COUNT(*) AS events,
                   COALESCE(SUM(deaths_reported), 0) AS deaths,
                   COALESCE(SUM(affected_reported), 0) AS affected
            FROM historical_events
            {where_sql}
            GROUP BY state, region
            ORDER BY deaths DESC, events DESC
            LIMIT 12
            """,
            params,
        ).fetchall()

        station_load_rows = conn.execute(
            f"""
            SELECT city, state, COUNT(*) AS episodes
            FROM historical_events
            {where_sql}
            GROUP BY city, state
            ORDER BY episodes DESC
            LIMIT 8
            """,
            params,
        ).fetchall()

        region_cat_rows = conn.execute(
            f"""
            SELECT region, event_category,
                   COUNT(*) AS cnt,
                   COALESCE(SUM(deaths_reported), 0) AS deaths,
                   COALESCE(SUM(affected_reported), 0) AS affected
            FROM historical_events
            {where_sql}
            GROUP BY region, event_category
            ORDER BY region ASC, cnt DESC
            """,
            params,
        ).fetchall()

    region_map: dict[str, dict[str, Any]] = {}
    for r in region_cat_rows:
        reg = r["region"]
        if reg not in region_map:
            region_map[reg] = {
                "region": reg,
                "total": 0,
                "deaths": 0,
                "affected": 0,
                "categories": [],
            }
        region_map[reg]["total"] += int(r["cnt"])
        region_map[reg]["deaths"] += int(r["deaths"])
        region_map[reg]["affected"] += int(r["affected"])
        region_map[reg]["categories"].append(
            {"category": r["event_category"], "count": int(r["cnt"])}
        )
    by_region = sorted(region_map.values(), key=lambda x: x["total"], reverse=True)

    month_names = ["", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    m_map = {int(r["month_num"]): {"events": int(r["events"]), "deaths": int(r["deaths"])} for r in month_rows}
    monthly_timeline = [
        {
            "month": month_names[m],
            "events": m_map.get(m, {}).get("events", 0),
            "deaths": m_map.get(m, {}).get("deaths", 0),
        }
        for m in range(1, 13)
    ]

    return {
        "items": items,
        "kpis": {
            "total_records": int(agg["total_records"] or 0),
            "total_deaths": int(agg["total_deaths"] or 0),
            "total_affected": int(agg["total_affected"] or 0),
            "states_affected": int(agg["states_affected"] or 0),
            "max_temp": agg["max_temp"],
            "min_temp": agg["min_temp"],
            "max_rain": agg["max_rain"],
            "max_wind": agg["max_wind"],
        },
        "monthly_timeline": monthly_timeline,
        "top_states": [dict(r) for r in state_rows],
        "top_rescue_stations": [dict(r) for r in station_load_rows],
        "by_region": by_region,
        "precautions": SEASON_DEFINITIONS,
    }
