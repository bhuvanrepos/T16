# SPEC.md — MausamPulse: National Weather Big Data Analytics Platform

> **Status**: `FINALIZED`
>
> ⚠️ **Strict Real-Data Policy**: Zero fake, synthetic, or demo seed events in production storage. Every record originates from live public APIs (Open-Meteo across all 36 Indian States/UTs), real public RSS/social feeds (Google News IMD, GDACS, Mastodon `#IMD`), citizen submissions, or explicit admin imports.

## Vision
MausamPulse is a 100% free, open-source National Weather Big Data Analytics Platform for India. It ingests real meteorological observations across at least 1 city in every Indian State and Union Territory (36 States/UTs), real `#IMD` news/social bulletins, and geo-tagged citizen field reports—running ML classification, near-duplicate clustering, and telemetry cross-verification with an interactive meteorological command-center map.

## Goals
1. **100% Real Multi-Source Ingestion** — Live Open-Meteo telemetry for all 36 States/UTs, Google News IMD India RSS, GDACS Disaster RSS, Mastodon `#IMD` public RSS, and Citizen Reports.
2. **ML Classification, Deduplication & Verification** — 7-category `scikit-learn` TF-IDF classifier, `RapidFuzz` spatio-temporal deduplicator, and real-telemetry cross-verification.
3. **Advanced Geospatial Map & Classy UI** — Leaflet map with live RainViewer animated precipitation radar, CARTO/Esri Satellite/OpenTopoMap layer switcher, 36-State live telemetry markers, region quick-jump, and clean light/dark meteorological UI.
4. **Full Dashboard & Admin Control** — Date/event/location/status/source filters, Recharts analytics, ML Inspector Lab, Citizen Portal, and authenticated Admin moderation & connector console.

## Constraints
- Zero paid APIs.
- Zero synthetic/fake seed records in the live database.
- Graceful offline error reporting on connectors without fabricating fake events.

---

*Last updated: 2026-12-06*
