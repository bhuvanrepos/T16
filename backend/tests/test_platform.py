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
    import backend.database as db
    import backend.ingestion as ing
    import backend.main as app_mod

    monkeypatch.setattr(cfg, "DB_PATH", test_db)
    monkeypatch.setattr(db, "DB_PATH", test_db)
    monkeypatch.setattr(ing, "DB_PATH", test_db)

    with TestClient(app_mod.app) as c:
        yield c


def test_health_and_seeded_events(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["total_events"] >= 35
    assert body["ml_model"]["cv_accuracy"] >= 0.75
    assert len(body["ml_model"]["categories"]) == 7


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

    # Citizen submission + near duplicate detection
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
    # Filter by state & category
    f = client.get("/api/events", params={"state": "Maharashtra", "category": "Rainfall"})
    assert f.status_code == 200
    assert f.json()["total"] >= 1

    # Analytics
    an = client.get("/api/analytics", params={"status": "verified"})
    assert an.status_code == 200
    assert an.json()["kpis"]["verified"] >= 1

    # Export CSV
    exp = client.get("/api/export", params={"format": "csv"})
    assert exp.status_code == 200
    assert "event_category" in exp.text

    # Admin auth check
    unauth = client.get("/api/admin/audit-logs")
    assert unauth.status_code == 401

    login = client.post(
        "/api/admin/login",
        json={"email": os.getenv("MAUSAMPULSE_ADMIN_EMAIL", "admin@mausampulse.in"), "password": os.getenv("MAUSAMPULSE_ADMIN_PASSWORD", "IMD@Admin2026")},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Moderate an event
    ev_id = client.get("/api/events", params={"limit": 1}).json()["items"][0]["id"]
    mod = client.patch(
        f"/api/admin/events/{ev_id}",
        headers=headers,
        json={"verification_status": "verified", "admin_notes": "Verified by IMD officer"},
    )
    assert mod.status_code == 200
    assert mod.json()["event"]["verification_status"] == "verified"

    # Bulk import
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

    logs = client.get("/api/admin/audit-logs", headers=headers)
    assert logs.status_code == 200
    assert len(logs.json()["logs"]) >= 2
