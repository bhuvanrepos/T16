from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend.auth import create_access_token, require_admin, verify_admin_credentials
from backend.config import (
    CARTO_API_KEY,
    EVENT_CATEGORIES,
    FRONTEND_DIST_DIR,
    SOURCE_TYPES,
    UPLOADS_DIR,
    VERIFICATION_STATUSES,
)
from backend.database import (
    delete_event,
    get_all_city_telemetry,
    get_audit_logs,
    get_city_telemetry,
    get_connectors,
    get_event_by_id,
    get_recent_events_for_dedup,
    init_db,
    log_audit,
    query_events,
    toggle_connector_status,
    update_event_status,
    utc_now_iso,
)
from backend.geo_india import get_states_and_cities, resolve_location
from backend.historical import query_historical_events, sync_all_historical
from backend.ingestion import (
    SSE_HUB,
    bootstrap_real_data_if_empty,
    ingest_single_record,
    sync_all_real_sources,
    sync_gdacs_rss,
    sync_google_news_imd,
    sync_mastodon_imd,
    sync_open_meteo_india,
)
from backend.ml_engine import MODEL_VERSION, get_ml_engine

START_TIME = time.time()
AUTO_SYNC_INTERVAL_SECONDS = 600  # 10 minutes genuine live refresh


async def _auto_live_sync_loop() -> None:
    """Periodically fetch genuine live telemetry, news, #IMD social, and disaster bulletins."""
    await asyncio.sleep(5)
    while True:
        try:
            await sync_all_real_sources(respect_paused=True)
        except asyncio.CancelledError:
            raise
        except Exception:
            pass
        await asyncio.sleep(AUTO_SYNC_INTERVAL_SECONDS)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    get_ml_engine()
    await bootstrap_real_data_if_empty()
    hist = query_historical_events(limit=1)
    if hist["kpis"]["total_records"] == 0:
        await sync_all_historical()
    sync_task: Optional[asyncio.Task] = None
    if not os.getenv("PYTEST_CURRENT_TEST") and not os.getenv("MAUSAMPULSE_DISABLE_AUTO_SYNC"):
        sync_task = asyncio.create_task(_auto_live_sync_loop())
    try:
        yield
    finally:
        if sync_task is not None:
            sync_task.cancel()
            try:
                await sync_task
            except asyncio.CancelledError:
                pass


app = FastAPI(
    title="MausamPulse — National Weather Big Data Analytics Platform",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


# ────────────────────────────── Schemas ──────────────────────────────


class MLAnalyzeRequest(BaseModel):
    text: str = Field(..., min_length=5, max_length=2000)
    city: Optional[str] = None
    state: Optional[str] = None
    source_type: str = "social_imd"


class AdminLoginRequest(BaseModel):
    email: str
    password: str


class ModerateEventRequest(BaseModel):
    verification_status: str
    admin_notes: Optional[str] = None
    duplicate_of_id: Optional[str] = None


class BulkModerateRequest(BaseModel):
    event_ids: list[str]
    verification_status: str
    admin_notes: Optional[str] = None


class ConnectorToggleRequest(BaseModel):
    status: str


class BulkImportRecord(BaseModel):
    title: str
    content: str
    source_type: str = "public_dataset"
    source_handle: str = "Imported Dataset"
    city: Optional[str] = None
    state: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    event_timestamp: Optional[str] = None
    hashtags: Optional[list[str]] = None


class BulkImportRequest(BaseModel):
    records: list[BulkImportRecord]


class SyncRequest(BaseModel):
    mode: str = "all"  # "all" | "open_meteo" | "rss" | "social"


# ────────────────────────────── Public & Dashboard Endpoints ──────────────────────────────


@app.get("/api/health")
def health() -> dict[str, Any]:
    engine = get_ml_engine()
    _, total = query_events(limit=1)
    return {
        "status": "ok",
        "service": "MausamPulse India Analytics Engine",
        "uptime_seconds": round(time.time() - START_TIME, 1),
        "total_events": total,
        "ml_model": {
            "version": MODEL_VERSION,
            "cv_accuracy": engine.cv_accuracy,
            "training_samples": engine.training_samples_count,
            "categories": EVENT_CATEGORIES,
        },
        "source_types": SOURCE_TYPES,
        "verification_statuses": VERIFICATION_STATUSES,
    }


@app.get("/api/geo/india")
def geo_india() -> dict[str, Any]:
    return {
        "states": get_states_and_cities(),
        "telemetry": get_all_city_telemetry(),
        "map_config": {
            "carto_api_key": CARTO_API_KEY,
        },
    }


@app.get("/api/historical")
def get_historical(
    season: Optional[str] = None,
    region: Optional[str] = None,
    state: Optional[str] = None,
    category: Optional[str] = None,
    record_kind: Optional[str] = None,
    limit: int = Query(300, ge=1, le=1000),
) -> dict[str, Any]:
    return query_historical_events(
        season=season,
        region=region,
        state=state,
        category=category,
        record_kind=record_kind,
        limit=limit,
    )


@app.post("/api/historical/sync")
async def trigger_historical_sync() -> dict[str, Any]:
    res = await sync_all_historical()
    return {"status": "synced", "results": res, "timestamp": utc_now_iso()}


@app.get("/api/events")
def list_events(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    category: Optional[str] = None,
    state: Optional[str] = None,
    city: Optional[str] = None,
    status: Optional[str] = None,
    source_type: Optional[str] = None,
    hashtag: Optional[str] = None,
    severity: Optional[str] = None,
    search: Optional[str] = None,
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
) -> dict[str, Any]:
    items, total = query_events(
        date_from=date_from,
        date_to=date_to,
        category=category,
        state=state,
        city=city,
        status=status,
        source_type=source_type,
        hashtag=hashtag,
        severity=severity,
        search=search,
        limit=limit,
        offset=offset,
    )
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@app.get("/api/events/{event_id}")
def get_event_detail(event_id: str) -> dict[str, Any]:
    evt = get_event_by_id(event_id)
    if not evt:
        raise HTTPException(status_code=404, detail="Event not found")
    # Fetch linked duplicates if any
    all_items, _ = query_events(limit=500)
    duplicates = [e for e in all_items if e.get("duplicate_of_id") == event_id]
    parent = get_event_by_id(evt["duplicate_of_id"]) if evt.get("duplicate_of_id") else None
    return {
        "event": evt,
        "duplicates": duplicates,
        "canonical_parent": parent,
    }


@app.get("/api/analytics")
def analytics(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    category: Optional[str] = None,
    state: Optional[str] = None,
    city: Optional[str] = None,
    status: Optional[str] = None,
    source_type: Optional[str] = None,
    hashtag: Optional[str] = None,
    severity: Optional[str] = None,
    search: Optional[str] = None,
) -> dict[str, Any]:
    items, total = query_events(
        date_from=date_from,
        date_to=date_to,
        category=category,
        state=state,
        city=city,
        status=status,
        source_type=source_type,
        hashtag=hashtag,
        severity=severity,
        search=search,
        limit=2000,
        offset=0,
    )

    by_status = {s: 0 for s in VERIFICATION_STATUSES}
    by_category = {c: {"category": c, "count": 0, "severe": 0, "verified": 0} for c in EVENT_CATEGORIES}
    by_source = {s: 0 for s in SOURCE_TYPES}
    state_map: dict[str, dict[str, Any]] = {}
    day_map: dict[str, dict[str, Any]] = {}
    hashtag_counts: dict[str, int] = {}

    cred_sum = 0.0
    conf_sum = 0.0
    states_set: set[str] = set()

    for ev in items:
        st = ev["verification_status"]
        by_status[st] = by_status.get(st, 0) + 1

        cat = ev["event_category"]
        if cat not in by_category:
            by_category[cat] = {"category": cat, "count": 0, "severe": 0, "verified": 0}
        by_category[cat]["count"] += 1
        if ev["severity"] in ("High", "Severe"):
            by_category[cat]["severe"] += 1
        if st == "verified":
            by_category[cat]["verified"] += 1

        src = ev["source_type"]
        by_source[src] = by_source.get(src, 0) + 1

        st_name = ev["state"]
        states_set.add(st_name)
        if st_name not in state_map:
            state_map[st_name] = {"state": st_name, "count": 0, "verified": 0, "flagged": 0, "severe": 0}
        state_map[st_name]["count"] += 1
        if st == "verified":
            state_map[st_name]["verified"] += 1
        if st == "flagged":
            state_map[st_name]["flagged"] += 1
        if ev["severity"] in ("High", "Severe"):
            state_map[st_name]["severe"] += 1

        day_key = str(ev["event_timestamp"])[:10]
        if day_key not in day_map:
            day_map[day_key] = {"date": day_key, "total": 0, "verified": 0, "flagged": 0, "duplicate": 0}
        day_map[day_key]["total"] += 1
        if st in ("verified", "flagged", "duplicate"):
            day_map[day_key][st] += 1

        for tag in ev.get("hashtags", []):
            norm = tag.upper() if tag.upper() == "#IMD" else tag
            hashtag_counts[norm] = hashtag_counts.get(norm, 0) + 1

        cred_sum += float(ev["credibility_score"])
        conf_sum += float(ev["ml_confidence"])

    top_states = sorted(state_map.values(), key=lambda x: x["count"], reverse=True)[:10]
    timeline = sorted(day_map.values(), key=lambda x: x["date"])
    top_hashtags = [
        {"tag": k, "count": v}
        for k, v in sorted(hashtag_counts.items(), key=lambda kv: kv[1], reverse=True)[:12]
    ]

    return {
        "kpis": {
            "total": total,
            "verified": by_status.get("verified", 0),
            "pending": by_status.get("pending", 0),
            "flagged": by_status.get("flagged", 0),
            "duplicate": by_status.get("duplicate", 0),
            "states_covered": len(states_set),
            "avg_credibility": round(cred_sum / len(items), 1) if items else 0.0,
            "avg_ml_confidence": round((conf_sum / len(items)) * 100, 1) if items else 0.0,
        },
        "by_category": list(by_category.values()),
        "by_status": by_status,
        "by_source": by_source,
        "top_states": top_states,
        "timeline": timeline,
        "top_hashtags": top_hashtags,
        "connectors": get_connectors(),
    }


@app.get("/api/export")
def export_events(
    format: str = Query("csv", pattern="^(csv|json)$"),
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    category: Optional[str] = None,
    state: Optional[str] = None,
    status: Optional[str] = None,
    source_type: Optional[str] = None,
):
    items, _ = query_events(
        date_from=date_from,
        date_to=date_to,
        category=category,
        state=state,
        status=status,
        source_type=source_type,
        limit=2000,
    )
    if format == "json":
        return JSONResponse(
            content={"exported_at": utc_now_iso(), "count": len(items), "events": items},
            headers={"Content-Disposition": 'attachment; filename="mausampulse_events.json"'},
        )

    buf = io.StringIO()
    fieldnames = [
        "id", "event_timestamp", "source_type", "source_handle", "event_category",
        "severity", "verification_status", "credibility_score", "ml_confidence",
        "city", "state", "latitude", "longitude", "hashtags", "title", "content",
    ]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for ev in items:
        row = {k: ev.get(k, "") for k in fieldnames}
        row["hashtags"] = " ".join(ev.get("hashtags", []))
        writer.writerow(row)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="mausampulse_events.csv"'},
    )


@app.get("/api/stream")
async def stream_events():
    queue = SSE_HUB.subscribe()

    async def event_generator():
        try:
            yield f"event: connected\ndata: {json.dumps({'connected_at': utc_now_iso()})}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield f"event: heartbeat\ndata: {json.dumps({'ts': utc_now_iso()})}\n\n"
        finally:
            SSE_HUB.unsubscribe(queue)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# ────────────────────────────── Citizen Reports & ML Lab ──────────────────────────────


@app.post("/api/reports", status_code=status.HTTP_201_CREATED)
async def submit_citizen_report(
    title: str = Form(..., min_length=4, max_length=180),
    content: str = Form(..., min_length=10, max_length=2000),
    city: Optional[str] = Form(None),
    state: Optional[str] = Form(None),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    hashtags: Optional[str] = Form("#IMD"),
    reporter_name: str = Form("Citizen Observer"),
    event_timestamp: Optional[str] = Form(None),
    media: Optional[UploadFile] = File(None),
) -> dict[str, Any]:
    media_type = "none"
    media_url: Optional[str] = None

    if media and media.filename:
        ext = Path(media.filename).suffix.lower()
        allowed_img = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"}
        allowed_vid = {".mp4", ".webm", ".mov"}
        if ext not in allowed_img and ext not in allowed_vid:
            raise HTTPException(
                status_code=400,
                detail="Unsupported media format. Upload PNG, JPG, WEBP, SVG, MP4, or WEBM.",
            )
        raw_bytes = await media.read()
        if len(raw_bytes) > 15 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="Media file must be <= 15 MB")
        safe_name = f"{uuid.uuid4().hex}{ext}"
        dest = UPLOADS_DIR / safe_name
        dest.write_bytes(raw_bytes)
        media_type = "video" if ext in allowed_vid else "image"
        media_url = f"/uploads/{safe_name}"

    tag_list = [t.strip() for t in (hashtags or "").replace(",", " ").split() if t.strip()]
    created = ingest_single_record(
        title=title,
        content=content,
        source_type="citizen_report",
        source_handle=reporter_name.strip() or "Citizen Observer",
        city=city,
        state=state,
        latitude=latitude,
        longitude=longitude,
        event_timestamp=event_timestamp or utc_now_iso(),
        hashtags=tag_list,
        media_type=media_type,
        media_url=media_url,
    )
    return {"message": "Report ingested and analyzed by ML pipeline", "event": created}


@app.post("/api/ml/analyze")
def ml_analyze(req: MLAnalyzeRequest) -> dict[str, Any]:
    engine = get_ml_engine()
    city_info = resolve_location(text=req.text, city=req.city, state=req.state)
    cat = engine.classify_event(req.text)
    telemetry = get_city_telemetry(city_info.city) or {}
    cred = engine.assess_credibility(
        text=req.text,
        source_type=req.source_type,
        predicted_category=cat["category"],
        city_info=city_info,
        telemetry=telemetry,
        has_media=False,
        hashtags=["#IMD"] if "#imd" in req.text.lower() else [],
    )
    candidates = get_recent_events_for_dedup(city=city_info.city, state=city_info.state, limit=120)
    dup = engine.find_duplicate(
        text=req.text,
        city_info=city_info,
        event_timestamp=utc_now_iso(),
        candidates=candidates,
    )
    return {
        "resolved_location": {
            "city": city_info.city,
            "state": city_info.state,
            "region": city_info.region,
            "climate_zone": city_info.climate_zone,
            "latitude": city_info.lat,
            "longitude": city_info.lon,
        },
        "classification": cat,
        "credibility": cred,
        "duplicate_match": dup,
        "telemetry_reference": telemetry,
        "model_version": MODEL_VERSION,
        "cv_accuracy": engine.cv_accuracy,
    }


@app.post("/api/ingest/sync")
async def trigger_live_sync(req: SyncRequest) -> dict[str, Any]:
    if req.mode == "all":
        results = await sync_all_real_sources()
    elif req.mode == "open_meteo":
        results = {"open_meteo": await sync_open_meteo_india()}
    elif req.mode == "rss":
        results = {
            "google_news_imd": await sync_google_news_imd(),
            "gdacs_rss": await sync_gdacs_rss(),
        }
    elif req.mode == "social":
        results = {"mastodon_imd": await sync_mastodon_imd()}
    else:
        results = await sync_all_real_sources()
    return {"status": "synced", "results": results, "timestamp": utc_now_iso()}


# ────────────────────────────── Admin Panel Endpoints ──────────────────────────────


@app.post("/api/admin/login")
def admin_login(req: AdminLoginRequest) -> dict[str, Any]:
    if not verify_admin_credentials(req.email, req.password):
        raise HTTPException(status_code=401, detail="Invalid email or password")
    token = create_access_token(req.email.strip().lower(), role="admin")
    log_audit(actor=req.email.strip().lower(), action="ADMIN_LOGIN", details="Admin session authenticated")
    return {"access_token": token, "token_type": "bearer", "email": req.email.strip().lower(), "role": "admin"}


@app.get("/api/admin/me")
def admin_me(admin: dict = Depends(require_admin)) -> dict[str, Any]:
    return {"email": admin["sub"], "role": admin["role"]}


@app.patch("/api/admin/events/{event_id}")
def admin_moderate_event(
    event_id: str,
    req: ModerateEventRequest,
    admin: dict = Depends(require_admin),
) -> dict[str, Any]:
    if req.verification_status not in VERIFICATION_STATUSES:
        raise HTTPException(status_code=400, detail=f"Status must be one of {VERIFICATION_STATUSES}")
    updated = update_event_status(
        event_id=event_id,
        verification_status=req.verification_status,
        admin_notes=req.admin_notes,
        duplicate_of_id=req.duplicate_of_id,
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Event not found")
    log_audit(
        actor=admin["sub"],
        action=f"MODERATE_{req.verification_status.upper()}",
        target_id=event_id,
        details=req.admin_notes or "",
    )
    SSE_HUB.publish("event_updated", updated)
    return {"event": updated}


@app.post("/api/admin/events/bulk-moderate")
def admin_bulk_moderate(
    req: BulkModerateRequest,
    admin: dict = Depends(require_admin),
) -> dict[str, Any]:
    if req.verification_status not in VERIFICATION_STATUSES:
        raise HTTPException(status_code=400, detail=f"Status must be one of {VERIFICATION_STATUSES}")
    updated_count = 0
    for eid in req.event_ids:
        res = update_event_status(
            event_id=eid,
            verification_status=req.verification_status,
            admin_notes=req.admin_notes,
        )
        if res:
            updated_count += 1
            SSE_HUB.publish("event_updated", res)
    log_audit(
        actor=admin["sub"],
        action=f"BULK_MODERATE_{req.verification_status.upper()}",
        details=f"Updated {updated_count} records",
    )
    return {"updated": updated_count}


@app.delete("/api/admin/events/{event_id}")
def admin_delete_event(
    event_id: str,
    admin: dict = Depends(require_admin),
) -> dict[str, Any]:
    ok = delete_event(event_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Event not found")
    log_audit(actor=admin["sub"], action="DELETE_EVENT", target_id=event_id)
    SSE_HUB.publish("event_deleted", {"id": event_id})
    return {"deleted": True, "id": event_id}


@app.post("/api/admin/import")
def admin_bulk_import(
    req: BulkImportRequest,
    admin: dict = Depends(require_admin),
) -> dict[str, Any]:
    created = []
    for rec in req.records[:200]:
        evt = ingest_single_record(
            title=rec.title,
            content=rec.content,
            source_type=rec.source_type if rec.source_type in SOURCE_TYPES else "public_dataset",
            source_handle=rec.source_handle,
            city=rec.city,
            state=rec.state,
            latitude=rec.latitude,
            longitude=rec.longitude,
            event_timestamp=rec.event_timestamp,
            hashtags=rec.hashtags,
        )
        created.append(evt["id"])
    log_audit(
        actor=admin["sub"],
        action="BULK_IMPORT",
        details=f"Imported {len(created)} dataset records through ML pipeline",
    )
    return {"imported": len(created), "ids": created}


@app.get("/api/admin/connectors")
def admin_connectors(admin: dict = Depends(require_admin)) -> dict[str, Any]:
    return {"connectors": get_connectors()}


@app.patch("/api/admin/connectors/{connector_id}")
def admin_toggle_connector(
    connector_id: str,
    req: ConnectorToggleRequest,
    admin: dict = Depends(require_admin),
) -> dict[str, Any]:
    if req.status not in ("active", "paused"):
        raise HTTPException(status_code=400, detail="Connector status must be 'active' or 'paused'")
    updated = toggle_connector_status(connector_id, req.status)
    if not updated:
        raise HTTPException(status_code=404, detail="Connector not found")
    log_audit(actor=admin["sub"], action=f"CONNECTOR_{req.status.upper()}", target_id=connector_id)
    return {"connector": updated}


@app.get("/api/admin/audit-logs")
def admin_audit_logs(
    limit: int = Query(60, ge=1, le=200),
    admin: dict = Depends(require_admin),
) -> dict[str, Any]:
    return {"logs": get_audit_logs(limit=limit)}


# ────────────────────────────── SPA Static Serving ──────────────────────────────

if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend_assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("uploads/"):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = FRONTEND_DIST_DIR / full_path
        if full_path and candidate.is_file():
            return FileResponse(str(candidate))
        return FileResponse(str(FRONTEND_DIST_DIR / "index.html"))
