from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Path, monkeypatch):
    test_db = tmp_path / "test_mausampulse.db"
    monkeypatch.setenv("MAUSAMPULSE_DB_PATH", str(test_db))

    import backend.config as cfg
    import backend.ingestion as ing
    import backend.main as app_mod

    monkeypatch.setattr(cfg, "DB_PATH", test_db)

    # Keep unit tests offline-deterministic by skipping live external HTTP calls on startup
    async def _noop_bootstrap(*_args, **_kwargs):
        ing.ensure_connectors_registered(db_path=test_db)

    monkeypatch.setattr(app_mod, "bootstrap_real_data_if_empty", _noop_bootstrap)

    async def _noop_hist(*_args, **_kwargs):
        return {}

    monkeypatch.setattr(app_mod, "sync_all_historical", _noop_hist)

    with TestClient(app_mod.app) as c:
        yield c


def test_health_and_36_state_geo_catalog(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["total_events"] == 0  # Zero fake seed records on empty DB
    assert body["ml_model"]["cv_accuracy"] >= 0.75
    assert len(body["ml_model"]["categories"]) == 7

    geo = client.get("/api/geo/india")
    assert geo.status_code == 200
    assert len(geo.json()["states"]) >= 36  # All 28 States + 8 UTs


def test_ml_classification_all_seven_categories(client: TestClient):
    samples = [
        ("Heavy monsoon rain lashes Mumbai with 110mm rainfall #IMD", "Mumbai", "Rainfall"),
        ("Severe thunderstorm with loud thunderclaps and lightning hits Patna #IMD", "Patna", "Thunderstorms"),
        ("Flash floods and submerged streets inundate low-lying Chennai Velachery #IMD", "Chennai", "Flooding"),
        ("Extreme heatwave and scorching loo winds push Jaipur temperature to 47C #IMD", "Jaipur", "Heatwaves"),
        ("Dense winter fog drops runway visibility below 30m at Delhi IGI airport #IMD", "New Delhi", "Fog"),
        ("Fierce dust storm andhi turns Jodhpur desert skies orange #IMD", "Jodhpur", "Dust Storms"),
        ("Cyclonic gale strong winds at 85 km/h batter Puri Odisha coastline #IMD", "Puri", "Strong Winds"),
    ]
    for text, city, expected_cat in samples:
        r = client.post("/api/ml/analyze", json={"text": text, "city": city, "source_type": "social_imd"})
        assert r.status_code == 200
        data = r.json()
        assert data["classification"]["category"] == expected_cat, f"Got {data['classification']} for {text}"


def test_fake_report_flagged_and_duplicate_detected(client: TestClient):
    hoax = client.post(
        "/api/ml/analyze",
        json={
            "text": "BREAKING NASA confirms -15C snowstorm blizzard hitting Chennai Marina Beach tonight forward to 10 groups!",
            "city": "Chennai",
            "source_type": "social_imd",
        },
    )
    assert hoax.status_code == 200
    hoax_data = hoax.json()
    assert hoax_data["credibility"]["verification_status"] == "flagged"
    assert hoax_data["credibility"]["credibility_score"] < 45

    r1 = client.post(
        "/api/reports",
        data={
            "title": "Waterlogging at Dadar TT Circle",
            "content": "Continuous heavy rain caused severe waterlogging near Dadar TT circle in Mumbai today #IMD #MumbaiRains",
            "city": "Mumbai",
            "state": "Maharashtra",
            "hashtags": "#IMD #MumbaiRains",
            "reporter_name": "Tester",
        },
    )
    assert r1.status_code == 201
    ev1 = r1.json()["event"]

    r2 = client.post(
        "/api/reports",
        data={
            "title": "Waterlogging at Dadar TT Circle",
            "content": "Continuous heavy rain caused severe waterlogging near Dadar TT circle in Mumbai today #IMD #MumbaiRains",
            "city": "Mumbai",
            "state": "Maharashtra",
            "hashtags": "#IMD #MumbaiRains",
            "reporter_name": "Second Reporter",
        },
    )
    assert r2.status_code == 201
    ev2 = r2.json()["event"]
    assert ev2["verification_status"] == "duplicate"
    assert ev2["duplicate_of_id"] == ev1["id"]


def test_filtering_analytics_export_and_admin_workflow(client: TestClient):
    # Admin auth check
    unauth = client.get("/api/admin/audit-logs")
    assert unauth.status_code == 401

    login = client.post(
        "/api/admin/login",
        json={
            "email": os.getenv("MAUSAMPULSE_ADMIN_EMAIL", "admin@mausampulse.in"),
            "password": os.getenv("MAUSAMPULSE_ADMIN_PASSWORD", "IMD@Admin2026"),
        },
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Bulk import real dataset record
    imp = client.post(
        "/api/admin/import",
        headers=headers,
        json={
            "records": [
                {
                    "title": "Kochi Port Strong Gale Alert",
                    "content": "Strong coastal winds reaching 68 km/h reported at Kochi harbor #IMD #WindWarning",
                    "city": "Kochi",
                    "state": "Kerala",
                }
            ]
        },
    )
    assert imp.status_code == 200
    assert imp.json()["imported"] == 1
    ev_id = imp.json()["ids"][0]

    # Filter & Analytics
    f = client.get("/api/events", params={"state": "Kerala"})
    assert f.status_code == 200
    assert f.json()["total"] == 1

    an = client.get("/api/analytics")
    assert an.status_code == 200
    assert an.json()["kpis"]["total"] == 1

    exp = client.get("/api/export", params={"format": "csv"})
    assert exp.status_code == 200
    assert "event_category" in exp.text

    mod = client.patch(
        f"/api/admin/events/{ev_id}",
        headers=headers,
        json={"verification_status": "verified", "admin_notes": "Verified by IMD officer"},
    )
    assert mod.status_code == 200
    assert mod.json()["event"]["verification_status"] == "verified"

    logs = client.get("/api/admin/audit-logs", headers=headers)
    assert logs.status_code == 200
    assert len(logs.json()["logs"]) >= 2


def test_historical_seasonal_endpoint_and_precautions(client: TestClient):
    res = client.get("/api/historical", params={"season": "Monsoon"})
    assert res.status_code == 200
    body = res.json()
    assert "kpis" in body
    assert "by_region" in body
    assert len(body["monthly_timeline"]) == 12
    assert len(body["precautions"]) == 4
    season_ids = {p["id"] for p in body["precautions"]}
    assert season_ids == {"Summer", "Monsoon", "Post-Monsoon", "Winter"}
