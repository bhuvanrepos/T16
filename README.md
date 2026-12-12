# MausamPulse India — National Weather Big Data Analytics Platform

A 100% free & open-source **National Weather Big Data Analytics Platform** for India built for Smart India Hackathon (T16 National SIH 69).

**Strict Real-Data Policy:** Zero synthetic or fake seed events in production storage. All weather observations, news bulletins, and social posts are ingested from live public sources across **all 28 Indian States + 8 Union Territories (36 States/UTs)**.

## Architecture & Free Tech Stack

| Layer | Technology (100% Free & Open-Source) |
|---|---|
| **Backend & Stream Hub** | Python `FastAPI`, `Uvicorn`, Server-Sent Events (`/api/stream`) |
| **Centralized Store** | `SQLite` (WAL mode) indexed by timestamp, state, city, event category, source, and status |
| **ML & NLP Pipeline** | `scikit-learn` (TF-IDF + LogisticRegression 7-class event classifier & misinformation detector), `RapidFuzz` near-duplicate clustering |
| **Live Free Data Feeds** | `Open-Meteo` 36-State India Grid (no API key), `Google News IMD` RSS, `Mastodon #IMD / #IndiaWeather` RSS, `GDACS` Disaster RSS, Citizen uploads |
| **Frontend & Geo-Map** | `React 18`, `TypeScript`, `Vite`, `Tailwind CSS`, `Leaflet` + `CARTO / Esri Satellite / OpenTopoMap` + `RainViewer` Live Radar, `Recharts` |

## Key Features

- **Real Multi-Source Ingestion Across All 36 States/UTs:** Collects live Open-Meteo telemetry (at least 1 primary city per Indian State & Union Territory), Google News IMD bulletins, GDACS alerts, Mastodon `#IMD` posts, bulk JSON imports, and geo-tagged Citizen Reports with photo/video uploads.
- **Advanced Meteorological India Map:** Switchable **Vector / Esri Satellite / OpenTopoMap Terrain** layers, live animated **RainViewer** Doppler precipitation radar with Play/Pause timeline, live **36-State Station Temperature Badges**, pulsing Severe event markers, region quick-jump (`North`, `West`, `South`, `East`, `Northeast`, `Islands`), and fullscreen mode.
- **ML Event Categorization:** Classifies text into **Rainfall**, **Thunderstorms**, **Flooding**, **Heatwaves**, **Fog**, **Dust Storms**, and **Strong Winds** with confidence scores and top keyword drivers.
- **Fake Report & Misinformation Verification:** Combines source trust scoring, NLP hoax detection, climatological plausibility checks, and real-time Open-Meteo telemetry cross-verification.
- **Deduplication Engine:** Uses `RapidFuzz` token-set similarity + spatio-temporal proximity (72h / 120km) to cluster reposts and link `duplicate_of_id`.
- **Interactive Dashboard & Admin Panel:**
  - Date-wise, Event-wise, State/City location-wise, Source-wise, `#IMD` hashtag, and Verification-status filtering
  - 36-State Live Station Telemetry Strip + Recharts analytics + CSV/JSON export
  - Citizen Report Portal with click-to-pin GPS map & photo/video upload
  - Read-only ML Inspector Lab for live model evaluation
  - Authenticated Admin Console (`admin@mausampulse.in` / `IMD@Admin2026`) with moderation queue, bulk actions, connector controls, bulk dataset import, and audit logs

## Quick Start

### 1. Run Backend + Production Frontend (Single Server)
```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```
Or run `.\run.ps1`, then open **http://127.0.0.1:8000** in your browser.

### 2. Run Automated Tests
```powershell
python -m pytest backend/tests/test_platform.py -v
```
