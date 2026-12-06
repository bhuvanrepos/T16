from __future__ import annotations

import os
import secrets
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
DB_PATH = Path(os.getenv("MAUSAMPULSE_DB_PATH", str(BASE_DIR / "mausampulse.db")))
MODELS_DIR = BASE_DIR / "models"
UPLOADS_DIR = BASE_DIR / "uploads"
SAMPLE_MEDIA_DIR = BASE_DIR / "sample_media"
FRONTEND_DIST_DIR = ROOT_DIR / "frontend" / "dist"
SECRET_FILE = BASE_DIR / ".auth_secret"

MODELS_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
SAMPLE_MEDIA_DIR.mkdir(parents=True, exist_ok=True)

EVENT_CATEGORIES = [
    "Rainfall",
    "Thunderstorms",
    "Flooding",
    "Heatwaves",
    "Fog",
    "Dust Storms",
    "Strong Winds",
]

SOURCE_TYPES = [
    "social_imd",
    "open_meteo",
    "public_dataset",
    "rss_news",
    "citizen_report",
]

VERIFICATION_STATUSES = [
    "verified",
    "pending",
    "flagged",
    "duplicate",
]

SEVERITY_LEVELS = ["Low", "Moderate", "High", "Severe"]

SOURCE_TRUST_BASE = {
    "open_meteo": 95.0,
    "public_dataset": 90.0,
    "rss_news": 82.0,
    "social_imd": 58.0,
    "citizen_report": 62.0,
}

ADMIN_EMAIL = os.getenv("MAUSAMPULSE_ADMIN_EMAIL", "admin@mausampulse.in")
ADMIN_PASSWORD = os.getenv("MAUSAMPULSE_ADMIN_PASSWORD", "IMD@Admin2026")


def get_auth_secret() -> str:
    env_secret = os.getenv("MAUSAMPULSE_AUTH_SECRET")
    if env_secret:
        return env_secret
    if SECRET_FILE.exists():
        return SECRET_FILE.read_text(encoding="utf-8").strip()
    generated = secrets.token_hex(32)
    SECRET_FILE.write_text(generated, encoding="utf-8")
    return generated
