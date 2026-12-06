# SPEC.md — MausamPulse: National Weather Big Data Analytics Platform

> **Status**: `FINALIZED`
>
> ⚠️ **Planning Lock**: Specification finalized against the National SIH Problem Statement (T16 National SIH 69).

## Vision
MausamPulse is a scalable, 100% open-source National Weather Big Data Analytics Platform for India. It continuously collects, normalizes, deduplicates, verifies, and categorizes real-time weather events across Indian states and cities from public meteorological APIs (Open-Meteo), public news/disaster RSS feeds, `#IMD` social media streams, public datasets, and geo-tagged citizen reports—presenting actionable geospatial intelligence, ML verification diagnostics, and an Admin moderation console in a refined web interface.

## Goals
1. **Multi-Source Real-Time Ingestion** — Collect weather posts, telemetry, `#IMD`-tagged social reports, and citizen submissions with full metadata (timestamp, city, state, GPS coordinates, media attachments, source provenance, hashtags).
2. **ML Classification, Deduplication & Fake-Report Verification** — Automatically classify events into the 7 core categories (`Rainfall`, `Thunderstorms`, `Flooding`, `Heatwaves`, `Fog`, `Dust Storms`, `Strong Winds`), detect near-duplicates via fuzzy/SimHash similarity + spatio-temporal clustering, and score credibility via NLP misinformation signals + live weather telemetry cross-verification.
3. **Centralized Database & Big Data Pipeline Observability** — Persist normalized events, duplicate clusters, connector states, and audit logs in an indexed SQLite WAL store with real-time Server-Sent Events (SSE) streaming and JSON/CSV export.
4. **Classy Interactive Dashboard, Citizen Portal & Admin Panel** — Provide date-wise, event-wise, location-wise, and verification-status filtering, an interactive India Leaflet map, real-time analytics charts, a live ML analyzer lab, a geo-tagged citizen submission portal, and an authenticated Admin moderation panel.

## Non-Goals (Out of Scope)
- Paid proprietary APIs (Twitter/X Enterprise API, Google Maps API, paid LLM APIs) — strictly 100% free and open-source stack.
- Distributed multi-node cloud cluster deployment (Kafka/Spark clusters) — emulated cleanly via modular async ingestion workers, batch/stream pipeline metrics, and indexed local persistence ready for scale-out.

## Constraints
- **Zero Cost / Free Resources Only**: Open-Meteo (no API key), OpenStreetMap / CartoDB free tiles, open RSS feeds, local `scikit-learn` + `RapidFuzz`, SQLite WAL, React + Vite + Tailwind CSS.
- **Offline Resilience**: Works seamlessly even if external internet feeds are rate-limited or unreachable, using seeded + simulated `#IMD` stream data alongside live API sync when online.
- **Verification Discipline**: Every backend endpoint, ML pipeline, frontend build, and live UI flow must be empirically verified.

## Success Criteria
- [ ] All 7 weather categories (`Rainfall`, `Thunderstorms`, `Flooding`, `Heatwaves`, `Fog`, `Dust Storms`, `Strong Winds`) are classified by a trained `scikit-learn` TF-IDF model with explainable confidence and keywords.
- [ ] Near-duplicate detection identifies and clusters duplicate/reposted reports across `#IMD` and citizen feeds.
- [ ] Verification engine scores credibility (0–100) using source trust, linguistic misinformation risk, and live Open-Meteo telemetry cross-check.
- [ ] Dashboard supports date-wise, event-wise, state/city location-wise, source-wise, and verification-status filtering with live SSE updates and interactive India map.
- [ ] Citizen Report Portal accepts text, hashtags, state/city, GPS coordinates (map click), and photo/video upload, returning immediate ML classification & verification results.
- [ ] Admin Panel supports role-based login, moderation queue (Verify / Flag / Merge Duplicate / Delete), bulk actions, connector triggers, bulk JSON/CSV import, and audit logging.
- [ ] All pytest backend tests, Vite production build, and live browser UI verification pass.

## Technical Requirements

| Requirement | Priority | Notes |
|-------------|----------|-------|
| FastAPI + SQLite WAL centralized store | Must-have | Indexed on timestamp, state, city, category, verification_status |
| `scikit-learn` event classifier + misinformation scorer | Must-have | Saved/loaded via `joblib`, deterministic training on India weather corpus |
| `RapidFuzz` + spatio-temporal duplicate detector | Must-have | Links `duplicate_of_id` + similarity score |
| Open-Meteo India live weather connector + RSS + `#IMD` stream | Must-have | Free, zero API key, async `httpx` with offline fallback |
| SSE real-time stream (`/api/stream`) | Must-have | Live dashboard updates without polling overhead |
| React + TypeScript + Tailwind + Leaflet + Recharts UI | Must-have | Light/Dark theme, responsive, classy civic-meteorological aesthetic |
| Citizen Report Portal with image/video upload & map pin | Must-have | Multipart upload stored in `backend/uploads/` |
| Admin Panel with auth, moderation, connectors & audit log | Must-have | Signed session token, full CRUD & bulk import/export |

---

*Last updated: 2026-12-06*
