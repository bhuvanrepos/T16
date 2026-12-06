from __future__ import annotations

from pathlib import Path

from backend.config import SAMPLE_MEDIA_DIR

MEDIA_SPECS = [
    ("mumbai_rain.svg", "MUMBAI RADAR // 118mm/24h", "DOPPLER ECHO: HEAVY MONSOON BAND", "#0284c7", "#0f172a"),
    ("delhi_heat.svg", "DELHI NCR THERMAL // 45.8°C", "SURFACE IR: SEVERE HEATWAVE BELT", "#dc2626", "#1c1917"),
    ("chennai_flood.svg", "CHENNAI BASIN // FLOOD WATCH", "INUNDATION DEPTH: 0.6m - 1.1m", "#2563eb", "#0f172a"),
    ("patna_storm.svg", "PATNA LIGHTNING // 140 STRIKES/HR", "CONVECTIVE ANVIL TOP: 14.5 KM", "#7c3aed", "#111827"),
    ("amritsar_fog.svg", "INDO-GANGETIC FOG // VIS < 35m", "INSAT-3D VIS CHANNEL: DENSE FOG", "#64748b", "#0f172a"),
    ("jaipur_dust.svg", "THAR DUST PLUME // AOD 2.4", "RGB DUST COMPOSITE: ANDHI FRONT", "#d97706", "#1c1917"),
    ("puri_winds.svg", "ODISHA COAST // GUSTS 82 KM/H", "SCATTEROMETER: GALE WIND FIELD", "#0d9488", "#0f172a"),
]


def ensure_sample_media(media_dir: Path = SAMPLE_MEDIA_DIR) -> None:
    media_dir.mkdir(parents=True, exist_ok=True)
    for filename, title, subtitle, accent, bg in MEDIA_SPECS:
        target = media_dir / filename
        if target.exists():
            continue
        svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="{bg}"/>
      <stop offset="100%" stop-color="#020617"/>
    </linearGradient>
    <radialGradient id="pulse" cx="50%" cy="55%" r="42%">
      <stop offset="0%" stop-color="{accent}" stop-opacity="0.72"/>
      <stop offset="55%" stop-color="{accent}" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="{accent}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="640" height="360" fill="url(#g)"/>
  <g stroke="#334155" stroke-width="1" stroke-opacity="0.45">
    <line x1="0" y1="90" x2="640" y2="90"/>
    <line x1="0" y1="180" x2="640" y2="180"/>
    <line x1="0" y1="270" x2="640" y2="270"/>
    <line x1="160" y1="0" x2="160" y2="360"/>
    <line x1="320" y1="0" x2="320" y2="360"/>
    <line x1="480" y1="0" x2="480" y2="360"/>
  </g>
  <circle cx="320" cy="195" r="130" fill="url(#pulse)"/>
  <circle cx="320" cy="195" r="110" fill="none" stroke="{accent}" stroke-width="1.5" stroke-dasharray="6 6" opacity="0.7"/>
  <circle cx="320" cy="195" r="65" fill="none" stroke="{accent}" stroke-width="1.5" opacity="0.8"/>
  <circle cx="320" cy="195" r="6" fill="{accent}"/>
  <rect x="24" y="22" width="12" height="12" rx="3" fill="{accent}"/>
  <text x="46" y="33" fill="#f8fafc" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="14" font-weight="700">{title}</text>
  <text x="24" y="56" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">{subtitle}</text>
  <text x="24" y="334" fill="#64748b" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">MAUSAMPULSE INDIA // VERIFIED TELEMETRY CAPTURE</text>
</svg>"""
        target.write_text(svg, encoding="utf-8")
