# MausamPulse India — National Weather Big Data Analytics Platform

A 100% free & open-source **National Weather Big Data Analytics Platform** for India built for Smart India Hackathon (T16 National SIH 69).

## Architecture & Free Tech Stack

| Layer | Technology (100% Free & Open-Source) |
|---|---|
| **Backend & Stream Hub** | Python `FastAPI`, `Uvicorn`, Server-Sent Events (`/api/stream`) |
| **Centralized Store** | `SQLite` (WAL mode) indexed by timestamp, state, city, event category, source, and status |
| **ML & NLP Pipeline** | `scikit-learn` (TF-IDF + LogisticRegression 7-class event classifier & misinformation detector), `RapidFuzz` near-duplicate clustering |
| **Live Free Data Feeds** | `Open-Meteo` India API (no API key), Public Disaster/Weather XML RSS (`GDACS`), `#IMD` social stream & Citizen uploads |
| **Frontend & Geo-Map** | `React 18`, `TypeScript`, `Vite`, `Tailwind CSS`, `Leaflet` + `OpenStreetMap / CARTO` tiles, `Recharts` |

## Key Features

- **Multi-Source Ingestion:** Collects live Open-Meteo telemetry across Indian cities, public RSS advisories, `#IMD`-tagged social posts, bulk JSON dataset imports, and geo-tagged Citizen Reports with photo/video uploads.
- **ML Event Categorization:** Automatically classifies text into **Rainfall**, **Thunderstorms**, **Flooding**, **Heatwaves**, **Fog**, **Dust Storms**, and **Strong Winds** with confidence scores and top keyword drivers.
- **Fake Report & Misinformation Verification:** Combines source trust scoring, NLP hoax detection, climatological plausibility checks, and real-time Open-Meteo telemetry cross-verification.
- **Deduplication Engine:** Uses `RapidFuzz` token-set similarity + spatio-temporal proximity (72h / 120km) to cluster reposts and link `duplicate_of_id`.
- **Interactive Dashboard & Admin Panel:**
  - Date-wise, Event-wise, State/City location-wise, Source-wise, `#IMD` hashtag, and Verification-status filtering
  - Interactive India Leaflet Geo-Map with severity & status markers
  - Real-time SSE updates, Recharts analytics, CSV/JSON export
  - Citizen Report Portal with click-to-pin GPS map & photo/video upload
  - ML Inspector Lab for live model diagnostics
  - Authenticated Admin Console (`admin@mausampulse.in` / `IMD@Admin2026`) with moderation queue, bulk actions, connector controls, bulk dataset import, and audit logs

## Quick Start

### 1. Run Backend + Production Frontend (Single Server)
```powershell
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```
Then open **http://127.0.0.1:8000** in your browser.

### 2. Development Mode (Hot Reload)
Terminal 1 (Backend):
```powershell
python -m uvicorn backend.main:app --reload --port 8000
```
Terminal 2 (Frontend):
```powershell
cd frontend
npm run dev
```

### 3. Run Automated Tests
```powershell
python -m pytest backend/tests/test_platform.py -v
```
