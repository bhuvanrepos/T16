from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator, Optional

from backend import config

_DB_LOCK = threading.RLock()


def _resolve_db(db_path: Optional[Path]) -> Path:
    return db_path if db_path is not None else config.DB_PATH


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    conn = sqlite3.connect(str(_resolve_db(db_path)), check_same_thread=False, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA synchronous=NORMAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


@contextmanager
def db_session(db_path: Optional[Path] = None) -> Iterator[sqlite3.Connection]:
    with _DB_LOCK:
        conn = get_connection(db_path)
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def init_db(db_path: Optional[Path] = None) -> None:
    with db_session(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS weather_events (
                id TEXT PRIMARY KEY,
                source_type TEXT NOT NULL,
                source_handle TEXT NOT NULL,
                source_trust_score REAL NOT NULL,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                hashtags TEXT NOT NULL DEFAULT '[]',
                event_category TEXT NOT NULL,
                ml_confidence REAL NOT NULL,
                ml_keywords TEXT NOT NULL DEFAULT '[]',
                city TEXT NOT NULL,
                state TEXT NOT NULL,
                region TEXT NOT NULL DEFAULT 'India',
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                event_timestamp TEXT NOT NULL,
                ingested_at TEXT NOT NULL,
                media_type TEXT NOT NULL DEFAULT 'none',
                media_url TEXT,
                verification_status TEXT NOT NULL DEFAULT 'pending',
                credibility_score REAL NOT NULL,
                fake_risk_reasons TEXT NOT NULL DEFAULT '[]',
                duplicate_of_id TEXT,
                similarity_score REAL DEFAULT 0.0,
                severity TEXT NOT NULL DEFAULT 'Moderate',
                telemetry_snapshot TEXT NOT NULL DEFAULT '{}',
                admin_notes TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_events_timestamp ON weather_events(event_timestamp DESC);
            CREATE INDEX IF NOT EXISTS idx_events_category ON weather_events(event_category);
            CREATE INDEX IF NOT EXISTS idx_events_state ON weather_events(state);
            CREATE INDEX IF NOT EXISTS idx_events_city ON weather_events(city);
            CREATE INDEX IF NOT EXISTS idx_events_status ON weather_events(verification_status);
            CREATE INDEX IF NOT EXISTS idx_events_source ON weather_events(source_type);

            CREATE TABLE IF NOT EXISTS city_telemetry_cache (
                city TEXT PRIMARY KEY,
                state TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                temperature_c REAL,
                humidity_pct REAL,
                precipitation_mm REAL,
                wind_speed_kmh REAL,
                weather_code INTEGER,
                condition_label TEXT,
                source TEXT NOT NULL,
                observed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS source_connectors (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                source_type TEXT NOT NULL,
                endpoint TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                last_run_at TEXT,
                total_ingested INTEGER NOT NULL DEFAULT 0,
                last_run_count INTEGER NOT NULL DEFAULT 0,
                avg_latency_ms REAL NOT NULL DEFAULT 0.0,
                description TEXT NOT NULL DEFAULT ''
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                actor TEXT NOT NULL,
                action TEXT NOT NULL,
                target_id TEXT,
                details TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS historical_events (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                summary TEXT NOT NULL,
                season TEXT NOT NULL,
                event_category TEXT NOT NULL,
                event_date TEXT NOT NULL,
                month_num INTEGER NOT NULL,
                city TEXT NOT NULL,
                state TEXT NOT NULL,
                region TEXT NOT NULL,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                source_name TEXT NOT NULL,
                source_url TEXT,
                record_kind TEXT NOT NULL DEFAULT 'archive_weather',
                severity TEXT NOT NULL DEFAULT 'Moderate',
                deaths_reported INTEGER DEFAULT 0,
                affected_reported INTEGER DEFAULT 0,
                damage_summary TEXT DEFAULT '',
                peak_temp_c REAL,
                min_temp_c REAL,
                rain_mm REAL,
                wind_kmh REAL,
                created_at TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_hist_season ON historical_events(season);
            CREATE INDEX IF NOT EXISTS idx_hist_state ON historical_events(state);
            CREATE INDEX IF NOT EXISTS idx_hist_region ON historical_events(region);
            CREATE INDEX IF NOT EXISTS idx_hist_date ON historical_events(event_date DESC);
            """
        )


def _deserialize_event(row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    for json_field, fallback in (
        ("hashtags", []),
        ("ml_keywords", []),
        ("fake_risk_reasons", []),
        ("telemetry_snapshot", {}),
    ):
        raw = d.get(json_field)
        if isinstance(raw, str):
            try:
                d[json_field] = json.loads(raw)
            except json.JSONDecodeError:
                d[json_field] = fallback
    return d


def insert_event(event: dict[str, Any], db_path: Optional[Path] = None) -> dict[str, Any]:
    with db_session(db_path) as conn:
        conn.execute(
            """
            INSERT INTO weather_events (
                id, source_type, source_handle, source_trust_score, title, content,
                hashtags, event_category, ml_confidence, ml_keywords, city, state,
                region, latitude, longitude, event_timestamp, ingested_at,
                media_type, media_url, verification_status, credibility_score,
                fake_risk_reasons, duplicate_of_id, similarity_score, severity,
                telemetry_snapshot, admin_notes
            ) VALUES (
                :id, :source_type, :source_handle, :source_trust_score, :title, :content,
                :hashtags, :event_category, :ml_confidence, :ml_keywords, :city, :state,
                :region, :latitude, :longitude, :event_timestamp, :ingested_at,
                :media_type, :media_url, :verification_status, :credibility_score,
                :fake_risk_reasons, :duplicate_of_id, :similarity_score, :severity,
                :telemetry_snapshot, :admin_notes
            )
            """,
            {
                "id": event["id"],
                "source_type": event["source_type"],
                "source_handle": event["source_handle"],
                "source_trust_score": float(event["source_trust_score"]),
                "title": event["title"],
                "content": event["content"],
                "hashtags": json.dumps(event.get("hashtags", [])),
                "event_category": event["event_category"],
                "ml_confidence": float(event["ml_confidence"]),
                "ml_keywords": json.dumps(event.get("ml_keywords", [])),
                "city": event["city"],
                "state": event["state"],
                "region": event.get("region", "India"),
                "latitude": float(event["latitude"]),
                "longitude": float(event["longitude"]),
                "event_timestamp": event["event_timestamp"],
                "ingested_at": event["ingested_at"],
                "media_type": event.get("media_type", "none"),
                "media_url": event.get("media_url"),
                "verification_status": event["verification_status"],
                "credibility_score": float(event["credibility_score"]),
                "fake_risk_reasons": json.dumps(event.get("fake_risk_reasons", [])),
                "duplicate_of_id": event.get("duplicate_of_id"),
                "similarity_score": float(event.get("similarity_score", 0.0)),
                "severity": event.get("severity", "Moderate"),
                "telemetry_snapshot": json.dumps(event.get("telemetry_snapshot", {})),
                "admin_notes": event.get("admin_notes"),
            },
        )
        row = conn.execute("SELECT * FROM weather_events WHERE id = ?", (event["id"],)).fetchone()
        return _deserialize_event(row)


def query_events(
    *,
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
    limit: int = 100,
    offset: int = 0,
    db_path: Optional[Path] = None,
) -> tuple[list[dict[str, Any]], int]:
    clauses: list[str] = []
    params: list[Any] = []

    if date_from:
        clauses.append("event_timestamp >= ?")
        params.append(date_from)
    if date_to:
        clauses.append("event_timestamp <= ?")
        params.append(date_to if "T" in date_to else f"{date_to}T23:59:59Z")
    if category:
        cats = [c.strip() for c in category.split(",") if c.strip()]
        if cats:
            placeholders = ",".join("?" for _ in cats)
            clauses.append(f"event_category IN ({placeholders})")
            params.extend(cats)
    if state:
        clauses.append("LOWER(state) = LOWER(?)")
        params.append(state.strip())
    if city:
        clauses.append("LOWER(city) = LOWER(?)")
        params.append(city.strip())
    if status:
        statuses = [s.strip() for s in status.split(",") if s.strip()]
        if statuses:
            placeholders = ",".join("?" for _ in statuses)
            clauses.append(f"verification_status IN ({placeholders})")
            params.extend(statuses)
    if source_type:
        sources = [s.strip() for s in source_type.split(",") if s.strip()]
        if sources:
            placeholders = ",".join("?" for _ in sources)
            clauses.append(f"source_type IN ({placeholders})")
            params.extend(sources)
    if hashtag:
        tag = hashtag.strip()
        if not tag.startswith("#"):
            tag = f"#{tag}"
        clauses.append("LOWER(hashtags) LIKE LOWER(?)")
        params.append(f"%{tag}%")
    if severity:
        clauses.append("LOWER(severity) = LOWER(?)")
        params.append(severity.strip())
    if search:
        q = f"%{search.strip()}%"
        clauses.append(
            "(LOWER(title) LIKE LOWER(?) OR LOWER(content) LIKE LOWER(?) OR LOWER(city) LIKE LOWER(?) OR LOWER(state) LIKE LOWER(?) OR LOWER(source_handle) LIKE LOWER(?) OR LOWER(hashtags) LIKE LOWER(?))"
        )
        params.extend([q, q, q, q, q, q])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with db_session(db_path) as conn:
        total = conn.execute(
            f"SELECT COUNT(*) FROM weather_events {where_sql}",
            params,
        ).fetchone()[0]
        rows = conn.execute(
            f"""
            SELECT * FROM weather_events
            {where_sql}
            ORDER BY event_timestamp DESC, ingested_at DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()
        return [_deserialize_event(r) for r in rows], int(total)


def get_event_by_id(event_id: str, db_path: Optional[Path] = None) -> Optional[dict[str, Any]]:
    with db_session(db_path) as conn:
        row = conn.execute("SELECT * FROM weather_events WHERE id = ?", (event_id,)).fetchone()
        return _deserialize_event(row) if row else None


def event_exists(event_id: str, db_path: Optional[Path] = None) -> bool:
    with db_session(db_path) as conn:
        row = conn.execute("SELECT 1 FROM weather_events WHERE id = ?", (event_id,)).fetchone()
        return row is not None


def get_recent_events_for_dedup(
    city: Optional[str] = None,
    state: Optional[str] = None,
    limit: int = 120,
    db_path: Optional[Path] = None,
) -> list[dict[str, Any]]:
    with db_session(db_path) as conn:
        if state:
            rows = conn.execute(
                """
                SELECT id, title, content, city, state, latitude, longitude, event_timestamp, event_category, verification_status
                FROM weather_events
                WHERE verification_status != 'duplicate' AND (LOWER(state) = LOWER(?) OR LOWER(city) = LOWER(?))
                ORDER BY event_timestamp DESC
                LIMIT ?
                """,
                (state, city or "", limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, title, content, city, state, latitude, longitude, event_timestamp, event_category, verification_status
                FROM weather_events
                WHERE verification_status != 'duplicate'
                ORDER BY event_timestamp DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [dict(r) for r in rows]


def update_event_status(
    event_id: str,
    verification_status: str,
    admin_notes: Optional[str] = None,
    duplicate_of_id: Optional[str] = None,
    db_path: Optional[Path] = None,
) -> Optional[dict[str, Any]]:
    with db_session(db_path) as conn:
        existing = conn.execute("SELECT * FROM weather_events WHERE id = ?", (event_id,)).fetchone()
        if not existing:
            return None
        new_cred = existing["credibility_score"]
        if verification_status == "verified":
            new_cred = max(float(new_cred), 88.0)
        elif verification_status == "flagged":
            new_cred = min(float(new_cred), 28.0)
        conn.execute(
            """
            UPDATE weather_events
            SET verification_status = ?,
                credibility_score = ?,
                admin_notes = COALESCE(?, admin_notes),
                duplicate_of_id = COALESCE(?, duplicate_of_id)
            WHERE id = ?
            """,
            (verification_status, new_cred, admin_notes, duplicate_of_id, event_id),
        )
        updated = conn.execute("SELECT * FROM weather_events WHERE id = ?", (event_id,)).fetchone()
        return _deserialize_event(updated)


def delete_event(event_id: str, db_path: Optional[Path] = None) -> bool:
    with db_session(db_path) as conn:
        cur = conn.execute("DELETE FROM weather_events WHERE id = ?", (event_id,))
        return cur.rowcount > 0


def upsert_city_telemetry(record: dict[str, Any], db_path: Optional[Path] = None) -> None:
    with db_session(db_path) as conn:
        conn.execute(
            """
            INSERT INTO city_telemetry_cache (
                city, state, latitude, longitude, temperature_c, humidity_pct,
                precipitation_mm, wind_speed_kmh, weather_code, condition_label,
                source, observed_at
            ) VALUES (
                :city, :state, :latitude, :longitude, :temperature_c, :humidity_pct,
                :precipitation_mm, :wind_speed_kmh, :weather_code, :condition_label,
                :source, :observed_at
            )
            ON CONFLICT(city) DO UPDATE SET
                temperature_c = excluded.temperature_c,
                humidity_pct = excluded.humidity_pct,
                precipitation_mm = excluded.precipitation_mm,
                wind_speed_kmh = excluded.wind_speed_kmh,
                weather_code = excluded.weather_code,
                condition_label = excluded.condition_label,
                source = excluded.source,
                observed_at = excluded.observed_at
            """,
            record,
        )


def get_city_telemetry(city: str, db_path: Optional[Path] = None) -> Optional[dict[str, Any]]:
    with db_session(db_path) as conn:
        row = conn.execute(
            "SELECT * FROM city_telemetry_cache WHERE LOWER(city) = LOWER(?)",
            (city,),
        ).fetchone()
        return dict(row) if row else None


def get_all_city_telemetry(db_path: Optional[Path] = None) -> list[dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute("SELECT * FROM city_telemetry_cache ORDER BY city ASC").fetchall()
        return [dict(r) for r in rows]


def log_audit(
    actor: str,
    action: str,
    target_id: Optional[str] = None,
    details: str = "",
    db_path: Optional[Path] = None,
) -> None:
    with db_session(db_path) as conn:
        conn.execute(
            """
            INSERT INTO audit_logs (actor, action, target_id, details, created_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (actor, action, target_id, details, utc_now_iso()),
        )


def get_audit_logs(limit: int = 50, db_path: Optional[Path] = None) -> list[dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute(
            "SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]


def upsert_connector(connector: dict[str, Any], db_path: Optional[Path] = None) -> None:
    with db_session(db_path) as conn:
        conn.execute(
            """
            INSERT INTO source_connectors (
                id, name, source_type, endpoint, status, last_run_at,
                total_ingested, last_run_count, avg_latency_ms, description
            ) VALUES (
                :id, :name, :source_type, :endpoint, :status, :last_run_at,
                :total_ingested, :last_run_count, :avg_latency_ms, :description
            )
            ON CONFLICT(id) DO UPDATE SET
                status = excluded.status,
                last_run_at = COALESCE(excluded.last_run_at, source_connectors.last_run_at),
                total_ingested = source_connectors.total_ingested + excluded.last_run_count,
                last_run_count = excluded.last_run_count,
                avg_latency_ms = excluded.avg_latency_ms
            """,
            connector,
        )


def get_connectors(db_path: Optional[Path] = None) -> list[dict[str, Any]]:
    with db_session(db_path) as conn:
        rows = conn.execute("SELECT * FROM source_connectors ORDER BY id ASC").fetchall()
        return [dict(r) for r in rows]


def toggle_connector_status(connector_id: str, status: str, db_path: Optional[Path] = None) -> Optional[dict[str, Any]]:
    with db_session(db_path) as conn:
        conn.execute("UPDATE source_connectors SET status = ? WHERE id = ?", (status, connector_id))
        row = conn.execute("SELECT * FROM source_connectors WHERE id = ?", (connector_id,)).fetchone()
        return dict(row) if row else None
