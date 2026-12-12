import React, { useEffect, useId, useRef, useState } from "react";
import L from "leaflet";
import {
  ChevronUp,
  CloudRain,
  Crosshair,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  Sparkles,
  Thermometer,
} from "lucide-react";
import { CATEGORY_META } from "../constants";
import type { CityTelemetry, EventCategory, WeatherEvent } from "../types";
import { AdminGlobeBackdrop } from "./AdminGlobeBackdrop";
import { WeatherMapFXOverlay } from "./WeatherMapFXOverlay";

interface IndiaWeatherMapProps {
  events: WeatherEvent[];
  telemetry?: CityTelemetry[];
  cartoApiKey?: string;
  darkMode: boolean;
  heightClass?: string;
  onSelectEvent?: (ev: WeatherEvent) => void;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lon: number } | null;
  pickedAccuracy?: number | null;
  pickerFocusTrigger?: { lat: number; lon: number; zoom: number; seq: number } | null;
  pickerLabel?: string;
  onPickCoords?: (lat: number, lon: number) => void;
  enableWeatherEffects?: boolean;
  selectedCategory?: string;
  onCategoryFilterChange?: (cat: string) => void;
  sideControls?: boolean;
  defaultBaseMode?: BaseLayerMode;
  defaultStationsVisible?: boolean;
  defaultRadarVisible?: boolean;
  globeBlend?: boolean;
}

type BaseLayerMode = "vector" | "satellite" | "terrain";

interface RadarFrame {
  time: number;
  path: string;
}

const INDIA_FULL_BOUNDS: L.LatLngBoundsExpression = [
  [6.5, 68.0],
  [36.8, 97.5],
];

// High-precision [lat, lon] India national boundary trace (8°04'N–37°06'N, 68°07'E–97°25'E)
const INDIA_BORDER_LATLNG: [number, number][] = [
  [32.35, 74.95], [32.70, 74.55], [33.15, 74.15], [33.65, 73.85], [34.25, 73.65],
  [34.75, 73.95], [35.15, 73.75], [35.65, 73.35], [36.15, 72.85], [36.60, 72.75],
  [36.85, 73.40], [37.02, 74.15], [37.10, 74.85], [36.88, 75.55], [36.65, 76.25],
  [36.10, 76.85], [35.75, 77.65], [35.65, 78.35], [35.85, 79.15], [35.65, 79.75],
  [35.15, 79.95], [34.65, 79.85], [34.25, 79.55], [34.05, 79.05], [33.65, 79.15],
  [33.15, 79.45], [32.75, 79.15], [32.45, 78.75], [32.00, 78.75], [31.65, 78.95],
  [31.25, 79.05], [30.95, 79.45], [30.65, 80.15], [30.20, 80.85], [29.75, 80.35],
  [29.35, 80.25], [28.85, 80.10], [28.50, 80.55], [28.15, 81.25], [27.90, 81.95],
  [27.65, 82.85], [27.45, 83.65], [27.25, 84.45], [26.95, 85.25], [26.72, 86.15],
  [26.62, 87.15], [26.75, 87.95], [27.15, 88.08], [27.65, 88.12], [28.08, 88.55],
  [27.85, 88.88], [27.35, 88.92], [27.05, 88.82], [26.72, 88.88], [26.68, 89.85],
  [26.82, 90.85], [26.92, 91.95], [27.35, 92.05], [27.75, 92.35], [27.88, 92.95],
  [28.15, 93.45], [28.65, 93.95], [29.05, 94.45], [29.35, 95.15], [29.42, 95.95],
  [29.10, 96.55], [28.65, 97.10], [28.15, 97.42], [27.75, 97.25], [27.35, 96.75],
  [27.05, 96.15], [26.75, 95.45], [26.35, 95.15], [25.85, 94.95], [25.45, 94.75],
  [24.95, 94.72], [24.45, 94.55], [24.05, 94.25], [23.95, 93.75], [23.75, 93.35],
  [23.15, 93.28], [22.55, 93.15], [21.98, 92.98], [22.55, 92.65], [23.25, 92.35],
  [23.65, 92.25], [23.75, 91.85], [23.15, 91.55], [22.95, 91.42], [23.45, 91.22],
  [24.05, 91.22], [24.45, 91.65], [24.92, 91.85], [25.15, 92.35], [25.18, 91.65],
  [25.25, 90.85], [25.45, 90.05], [25.85, 89.85], [26.22, 89.82], [25.75, 89.25],
  [25.25, 88.95], [24.95, 88.65], [24.55, 88.35], [24.15, 88.25], [23.75, 88.65],
  [23.25, 88.85], [22.75, 88.95], [22.15, 89.05], [21.65, 88.85], [21.60, 88.25],
  [21.65, 87.65], [21.45, 87.15], [20.85, 86.95], [20.35, 86.72], [19.85, 86.15],
  [19.45, 85.25], [18.95, 84.65], [18.25, 83.95], [17.65, 83.25], [17.05, 82.38],
  [16.55, 81.95], [16.15, 81.18], [15.85, 80.55], [15.35, 80.08], [14.55, 80.15],
  [13.75, 80.28], [13.08, 80.28], [12.25, 80.02], [11.55, 79.78], [10.85, 79.85],
  [10.28, 79.86], [9.75, 79.15], [9.28, 79.32], [9.05, 78.65], [8.72, 78.18],
  [8.25, 77.82], [8.08, 77.55], [8.35, 77.08], [8.85, 76.62], [9.45, 76.35],
  [10.02, 76.22], [10.85, 75.88], [11.75, 75.42], [12.55, 74.98], [13.35, 74.70],
  [14.35, 74.38], [15.35, 73.85], [16.35, 73.38], [17.35, 73.22], [18.35, 72.95],
  [19.08, 72.82], [19.95, 72.72], [20.65, 72.88], [21.35, 72.65], [21.75, 72.52],
  [22.25, 72.55], [21.95, 72.25], [21.35, 72.12], [20.95, 71.55], [20.72, 70.95],
  [20.88, 70.35], [21.35, 69.85], [21.75, 69.45], [22.25, 68.96], [22.48, 69.05],
  [22.75, 69.65], [22.95, 70.35], [22.82, 69.55], [22.95, 68.85], [23.45, 68.35],
  [23.72, 68.18], [24.08, 68.65], [24.25, 69.35], [24.45, 70.15], [24.68, 70.95],
  [25.15, 70.75], [25.65, 70.35], [26.15, 70.15], [26.75, 69.55], [27.35, 69.75],
  [27.85, 70.35], [28.15, 71.15], [28.65, 72.15], [29.15, 73.12], [29.75, 73.65],
  [30.35, 74.05], [30.85, 74.45], [31.35, 74.55], [31.85, 74.65], [32.15, 74.95],
];

const INDIA_ISLAND_POLYGONS: [number, number][][] = [
  // North & Middle Andaman
  [[13.55, 92.95], [13.35, 93.08], [12.95, 92.98], [12.45, 92.96], [12.15, 92.82], [12.45, 92.65], [13.15, 92.75], [13.45, 92.85]],
  // South Andaman (Port Blair)
  [[12.08, 92.78], [11.75, 92.82], [11.45, 92.68], [11.58, 92.52], [11.95, 92.62]],
  // Little Andaman
  [[10.92, 92.54], [10.68, 92.62], [10.52, 92.48], [10.75, 92.38]],
  // Car Nicobar
  [[9.26, 92.78], [9.18, 92.86], [9.08, 92.78], [9.18, 92.70]],
  // Katchal / Camorta / Nancowry
  [[8.32, 93.55], [8.05, 93.62], [7.92, 93.42], [8.18, 93.32]],
  // Great Nicobar (Indira Point)
  [[7.25, 93.82], [7.02, 93.95], [6.74, 93.82], [6.88, 93.64], [7.14, 93.68]],
  // Lakshadweep — Amini / Kavaratti / Agatti
  [[11.35, 72.72], [11.05, 72.88], [10.55, 72.68], [10.55, 72.38], [10.95, 72.18], [11.28, 72.38]],
  // Lakshadweep — Andrott / Kalpeni
  [[10.88, 73.72], [10.65, 73.76], [10.05, 73.68], [10.12, 73.52], [10.78, 73.56]],
  // Lakshadweep — Minicoy
  [[8.38, 73.14], [8.20, 73.06], [8.25, 72.94], [8.40, 73.02]],
];

const INDIA_ALL_POLYGONS: [number, number][][] = [INDIA_BORDER_LATLNG, ...INDIA_ISLAND_POLYGONS];

const INDIA_GLOBE_BOUNDS: L.LatLngBoundsExpression = [
  [6.5, 67.6],
  [37.4, 97.7],
];

const INDIA_ISLANDS_BOUNDS: L.LatLngBoundsExpression = [
  [6.5, 71.5],
  [14.2, 94.5],
];

const REGION_BOUNDS: Record<string, { center: [number, number]; zoom: number }> = {
  "All India": { center: [22.35, 80.2], zoom: 5 },
  North: { center: [30.2, 77.2], zoom: 6 },
  West: { center: [20.5, 72.8], zoom: 6 },
  South: { center: [13.0, 78.2], zoom: 6 },
  East: { center: [22.8, 86.2], zoom: 6 },
  Northeast: { center: [25.6, 92.6], zoom: 7 },
  Islands: { center: [11.2, 83.0], zoom: 5 },
};

function weatherCategorySvg(category: string): string {
  switch (category) {
    case "Rainfall":
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><g class="mp-anim-rain"><path d="M8 18.5v2"/><path d="M12 18.5v2"/><path d="M16 18.5v2"/></g></svg>`;
    case "Thunderstorms":
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973"/><path d="m13 12-3 5h4l-3 5" stroke="#fde047" class="mp-anim-thunder"/></svg>`;
    case "Flooding":
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 11a5 5 0 0 1 9.4-2.3A3.5 3.5 0 0 1 19 12"/><g class="mp-anim-flood"><path d="M2 16c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/><path d="M2 20c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0"/></g></svg>`;
    case "Heatwaves":
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="mp-anim-heat"><circle cx="12" cy="12" r="4" fill="#fde047" stroke="#ffffff"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
    case "Fog":
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><g class="mp-anim-fog"><path d="M7 18h10"/><path d="M5 21h14"/></g></svg>`;
    case "Dust Storms":
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="mp-anim-wind"><path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 13h15a3 3 0 1 1-3 3"/><path d="M5 18h6"/></svg>`;
    case "Strong Winds":
    default:
      return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" class="mp-anim-wind"><path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/></svg>`;
  }
}

function computePriorityScore(ev: WeatherEvent): number {
  const rankSeverity: Record<string, number> = { Severe: 220, High: 130, Moderate: 55, Low: 15 };
  let score = rankSeverity[ev.severity] || 20;

  // 1. Human impact extracted from marker_badge or text
  const badge = ev.marker_badge || "";
  const deadMatch = badge.match(/^(\d+)\s*dead/i);
  if (deadMatch) {
    score += 1000 + parseInt(deadMatch[1], 10) * 50;
  }
  const affMatch = badge.match(/^([\d.]+)(k?)\s*aff/i);
  if (affMatch) {
    const val = parseFloat(affMatch[1]) * (affMatch[2] ? 1000 : 1);
    score += 320 + Math.min(val, 50000) / 100;
  }

  // 2. Meteorological intensity extremes
  const temp = ev.telemetry_snapshot?.temperature_c;
  const rain = ev.telemetry_snapshot?.precipitation_mm;
  const wind = ev.telemetry_snapshot?.wind_speed_kmh;
  if (temp !== undefined) {
    if (temp >= 44) score += 140;
    else if (temp >= 41) score += 85;
    else if (temp <= 0) score += 110;
  }
  if (rain !== undefined) {
    if (rain >= 100) score += 150;
    else if (rain >= 65) score += 95;
  }
  if (wind !== undefined) {
    if (wind >= 55) score += 140;
    else if (wind >= 38) score += 85;
  }

  // 3. Official disaster bulletin / verified credibility boost
  if (ev.source_type === "rss_news" || ev.source_type === "open_meteo") {
    score += 50;
  }
  return score;
}

function selectRepresentativeEvents(events: WeatherEvent[], bucketFactor = 2.8): WeatherEvent[] {
  const buckets = new Map<string, { ev: WeatherEvent; score: number }>();

  for (const ev of events) {
    const key = `${(Math.round(ev.latitude * bucketFactor) / bucketFactor).toFixed(2)}:${(
      Math.round(ev.longitude * bucketFactor) / bucketFactor
    ).toFixed(2)}`;
    const score = computePriorityScore(ev);
    const existing = buckets.get(key);
    if (!existing || score > existing.score) {
      buckets.set(key, { ev, score });
    }
  }
  return Array.from(buckets.values()).map((b) => b.ev);
}

function pickHighestPriorityEvent(events: WeatherEvent[]): WeatherEvent | null {
  if (events.length === 0) return null;
  let best = events[0];
  let bestScore = computePriorityScore(best);
  for (let i = 1; i < events.length; i++) {
    const s = computePriorityScore(events[i]);
    if (s > bestScore || (s === bestScore && events[i].event_timestamp > best.event_timestamp)) {
      best = events[i];
      bestScore = s;
    }
  }
  return best;
}

function tempBadgeColor(temp?: number, rain?: number): string {
  if (rain !== undefined && rain >= 2) return "#0284c7";
  if (temp === undefined) return "#475569";
  if (temp >= 40) return "#dc2626";
  if (temp >= 33) return "#ea580c";
  if (temp >= 22) return "#0d9488";
  if (temp >= 12) return "#2563eb";
  return "#4f46e5";
}

export const IndiaWeatherMap: React.FC<IndiaWeatherMapProps> = ({
  events,
  telemetry = [],
  cartoApiKey = "",
  darkMode,
  heightClass = "h-[520px]",
  onSelectEvent,
  pickerMode = false,
  pickedCoords = null,
  pickedAccuracy = null,
  pickerFocusTrigger = null,
  pickerLabel = "Citizen Pin",
  onPickCoords,
  enableWeatherEffects = false,
  selectedCategory = "",
  onCategoryFilterChange,
  sideControls = false,
  defaultBaseMode = "vector",
  defaultStationsVisible = true,
  defaultRadarVisible,
  globeBlend = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null);
  const [incidentMenuOpen, setIncidentMenuOpen] = useState<boolean>(false);
  const incidentMenuRef = useRef<HTMLDivElement | null>(null);
  const markerByIdRef = useRef<Map<string, L.Layer>>(new Map());
  const prevCategoryRef = useRef<string>(selectedCategory);
  const pendingRedirectCatRef = useRef<string | null>(null);

  useEffect(() => {
    if (prevCategoryRef.current !== selectedCategory) {
      prevCategoryRef.current = selectedCategory;
      pendingRedirectCatRef.current = selectedCategory;
    }
  }, [selectedCategory]);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const bordersLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const radarLayerRef = useRef<L.TileLayer | null>(null);
  const eventsLayerRef = useRef<L.LayerGroup | null>(null);
  const stationsLayerRef = useRef<L.LayerGroup | null>(null);
  const pickerMarkerRef = useRef<L.Marker | null>(null);
  const pickerAccuracyRef = useRef<L.Circle | null>(null);
  const pickerInitializedRef = useRef<boolean>(false);
  const onPickCoordsRef = useRef(onPickCoords);

  useEffect(() => {
    onPickCoordsRef.current = onPickCoords;
  }, [onPickCoords]);

  const [baseMode, setBaseMode] = useState<BaseLayerMode>(defaultBaseMode);
  const [showEvents, setShowEvents] = useState<boolean>(true);
  const [showStations, setShowStations] = useState<boolean>(defaultStationsVisible);
  const [showRadar, setShowRadar] = useState<boolean>(
    defaultRadarVisible ?? (!pickerMode && !enableWeatherEffects)
  );
  const [showWeatherFx, setShowWeatherFx] = useState<boolean>(enableWeatherEffects);
  const [radarHost, setRadarHost] = useState<string>("https://tilecache.rainviewer.com");
  const [radarFrames, setRadarFrames] = useState<RadarFrame[]>([]);
  const [radarIndex, setRadarIndex] = useState<number>(0);
  const [radarPlaying, setRadarPlaying] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [activeRegion, setActiveRegion] = useState<string>("All India");
  const [globeZoomVal, setGlobeZoomVal] = useState<number>(globeBlend ? 4.3 : 4.5);
  const clipPathId = `mp-india-clip-${useId().replace(/:/g, "")}`;
  const clipPathElRef = useRef<SVGPathElement | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: pickerMode && pickedCoords ? [pickedCoords.lat, pickedCoords.lon] : globeBlend ? [22.2, 82.6] : [22.2, 82.0],
      zoom: pickerMode && pickedCoords ? 11 : globeBlend ? 4.3 : 4.5,
      minZoom: 3,
      maxZoom: pickerMode ? 18 : 16,
      zoomSnap: globeBlend ? 0.1 : 0.25,
      zoomDelta: 0.5,
      zoomControl: false,
      attributionControl: !globeBlend,
    });
    if (!globeBlend) {
      L.control.zoom({ position: "bottomright" }).addTo(map);
    }

    if (!map.getPane("labelsPane")) {
      const lblPane = map.createPane("labelsPane");
      lblPane.style.zIndex = "350";
      lblPane.style.pointerEvents = "none";
    }
    if (!map.getPane("eventsPane")) {
      const pane = map.createPane("eventsPane");
      pane.style.zIndex = "620";
    }

    let globeHaloPoly: L.Polygon | null = null;
    let globeOutlinePoly: L.Polygon | null = null;
    const syncGlobeClip = () => {
      if (!globeBlend) return;
      const tilePane = map.getPane("tilePane");
      const pathEl = clipPathElRef.current;
      if (!tilePane || !pathEl) return;
      if (map.getZoom() <= 6.5) {
        const d = INDIA_ALL_POLYGONS.map((poly) => {
          const pts = poly.map(([lat, lon]) => map.latLngToLayerPoint([lat, lon]));
          return `M${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("L")}Z`;
        }).join(" ");
        pathEl.setAttribute("d", d);
        tilePane.style.clipPath = `url(#${clipPathId})`;
      } else {
        tilePane.style.clipPath = "";
      }
    };
    const clearGlobeClip = () => {
      if (!globeBlend) return;
      const tilePane = map.getPane("tilePane");
      if (tilePane) tilePane.style.clipPath = "";
    };
    const handleGlobeZoom = () => {
      if (globeBlend) {
        setGlobeZoomVal(map.getZoom());
        syncGlobeClip();
      }
    };

    if (globeBlend) {
      map.fitBounds(INDIA_GLOBE_BOUNDS, { padding: [10, 10], maxZoom: 4.6, animate: false });
      // Double-stroke glowing cyan-white India mainland + Andaman & Nicobar + Lakshadweep islands
      globeHaloPoly = L.polygon(INDIA_ALL_POLYGONS, {
        pane: "labelsPane",
        color: "#38bdf8",
        weight: 6,
        opacity: 0.44,
        fillColor: "#0ea5e9",
        fillOpacity: 0.05,
        interactive: false,
      }).addTo(map);
      globeOutlinePoly = L.polygon(INDIA_ALL_POLYGONS, {
        pane: "labelsPane",
        color: "#f0f9ff",
        weight: 2.0,
        opacity: 0.96,
        fillOpacity: 0,
        interactive: false,
      }).addTo(map);
      map.on("zoomstart", clearGlobeClip);
      map.on("viewreset zoomend moveend resize", syncGlobeClip);
      map.on("zoomend", handleGlobeZoom);
      setTimeout(syncGlobeClip, 80);
    }

    const stationsLayer = L.layerGroup().addTo(map);
    const eventsLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    setMapInstance(map);
    stationsLayerRef.current = stationsLayer;
    eventsLayerRef.current = eventsLayer;

    if (pickerMode) {
      map.on("click", (e: L.LeafletMouseEvent) => {
        onPickCoordsRef.current?.(
          Number(e.latlng.lat.toFixed(5)),
          Number(e.latlng.lng.toFixed(5))
        );
      });
    }

    const container = containerRef.current;
    const resizeObserver =
      typeof ResizeObserver !== "undefined" && container
        ? new ResizeObserver(() => {
            map.invalidateSize({ animate: false });
          })
        : null;
    if (resizeObserver && container) {
      resizeObserver.observe(container);
    }

    return () => {
      if (globeBlend) {
        map.off("zoomstart", clearGlobeClip);
        map.off("viewreset zoomend moveend resize", syncGlobeClip);
        map.off("zoomend", handleGlobeZoom);
        globeHaloPoly?.remove();
        globeOutlinePoly?.remove();
      }
      resizeObserver?.disconnect();
      map.remove();
      mapRef.current = null;
      setMapInstance(null);
      baseLayerRef.current = null;
      bordersLayerRef.current = null;
      labelsLayerRef.current = null;
      radarLayerRef.current = null;
      eventsLayerRef.current = null;
      stationsLayerRef.current = null;
      pickerMarkerRef.current = null;
      pickerAccuracyRef.current = null;
      pickerInitializedRef.current = false;
    };
  }, [pickerMode]);

  // Close incident dropdown on outside click
  useEffect(() => {
    if (!incidentMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (incidentMenuRef.current && !incidentMenuRef.current.contains(e.target as Node)) {
        setIncidentMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [incidentMenuOpen]);

  // Invalidate map size on fullscreen toggle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = setTimeout(() => map.invalidateSize(), 150);
    return () => clearTimeout(t);
  }, [isFullscreen]);

  // Base tile layer switcher (CARTO Vector / Esri Satellite / OpenTopoMap Terrain)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
    }
    if (bordersLayerRef.current) {
      map.removeLayer(bordersLayerRef.current);
      bordersLayerRef.current = null;
    }
    if (labelsLayerRef.current) {
      map.removeLayer(labelsLayerRef.current);
      labelsLayerRef.current = null;
    }

    const keySuffix = cartoApiKey ? `?key=${encodeURIComponent(cartoApiKey)}` : "";
    let url = darkMode
      ? `https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png${keySuffix}`
      : `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png${keySuffix}`;
    let attribution = "&copy; OpenStreetMap &copy; CARTO";
    let maxNativeZoom = 18;

    if (baseMode === "satellite") {
      url =
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
      attribution = "&copy; Esri World Imagery &amp; CARTO Labels";
      maxNativeZoom = 17;
    } else if (baseMode === "terrain") {
      url = "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png";
      attribution = "&copy; OpenStreetMap &copy; OpenTopoMap";
      maxNativeZoom = 15;
    }

    const layer = L.tileLayer(url, { attribution, maxZoom: 18, maxNativeZoom });
    layer.addTo(map);
    layer.bringToBack();
    baseLayerRef.current = layer;

    if (baseMode === "satellite" && !globeBlend) {
      const bordersUrl =
        "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";
      const borders = L.tileLayer(bordersUrl, {
        pane: "labelsPane",
        maxZoom: 18,
        maxNativeZoom: 17,
        opacity: 0.75,
      });
      borders.addTo(map);
      bordersLayerRef.current = borders;

      const cartoLabelsUrl = `https://{s}.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}{r}.png${keySuffix}`;
      const labels = L.tileLayer(cartoLabelsUrl, {
        pane: "labelsPane",
        subdomains: "abcd",
        maxZoom: 18,
        maxNativeZoom: 18,
        opacity: 0.98,
      });
      labels.addTo(map);
      labelsLayerRef.current = labels;
    }
  }, [baseMode, darkMode, cartoApiKey]);

  // Fetch free RainViewer live precipitation radar frames on mount + refresh every 5 min when new scan is published
  useEffect(() => {
    if (pickerMode) return;
    let active = true;
    let latestTime = 0;

    const loadRadarFrames = () => {
      fetch("https://api.rainviewer.com/public/weather-maps.json")
        .then((r) => r.json())
        .then((data) => {
          if (!active) return;
          const past: RadarFrame[] = data?.radar?.past || [];
          const nowcast: RadarFrame[] = data?.radar?.nowcast || [];
          const combined = [...past, ...nowcast];
          if (data?.host) setRadarHost(data.host);
          const newest = combined[combined.length - 1]?.time ?? 0;
          if (combined.length > 0 && newest !== latestTime) {
            latestTime = newest;
            setRadarFrames(combined);
            setRadarIndex(Math.max(0, past.length - 1));
          }
        })
        .catch(() => {
          // Offline or blocked; radar remains gracefully hidden
        });
    };

    loadRadarFrames();
    const timer = window.setInterval(loadRadarFrames, 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pickerMode]);

  // Radar playback timer
  useEffect(() => {
    if (!radarPlaying || radarFrames.length < 2) return;
    const id = setInterval(() => {
      setRadarIndex((idx) => (idx + 1) % radarFrames.length);
    }, 900);
    return () => clearInterval(id);
  }, [radarPlaying, radarFrames.length]);

  // Render RainViewer radar tile overlay
  useEffect(() => {
    const map = mapRef.current;
    if (!map || pickerMode) return;
    if (radarLayerRef.current) {
      map.removeLayer(radarLayerRef.current);
      radarLayerRef.current = null;
    }
    if (!showRadar || radarFrames.length === 0) return;

    const frame = radarFrames[radarIndex];
    if (!frame) return;
    const tileUrl = `${radarHost}${frame.path}/256/{z}/{x}/{y}/6/1_1.png`;
    const radarLayer = L.tileLayer(tileUrl, {
      opacity: 0.52,
      zIndex: 200,
      maxNativeZoom: 7,
      maxZoom: 18,
      attribution: "Radar &copy; RainViewer",
    });
    radarLayer.addTo(map);
    radarLayerRef.current = radarLayer;
  }, [showRadar, radarFrames, radarIndex, radarHost, pickerMode]);

  // Render live 36-State Open-Meteo station temperature/wind badges
  useEffect(() => {
    const layer = stationsLayerRef.current;
    if (!layer || pickerMode) return;
    layer.clearLayers();
    if (!showStations || telemetry.length === 0) return;

    telemetry.forEach((st) => {
      const bg = tempBadgeColor(st.temperature_c, st.precipitation_mm);
      const rainFlag = (st.precipitation_mm ?? 0) > 0.2 ? ` 💧` : "";
      const icon = L.divIcon({
        className: "",
        html: `<div style="display:flex;justify-content:center;width:130px;"><div class="mp-station-pill" title="${st.city}, ${st.state}" style="background:${bg};color:#ffffff;"><span>${st.city}</span> <span>${Math.round(
          st.temperature_c ?? 0
        )}°C${rainFlag}</span></div></div>`,
        iconSize: [130, 20],
        iconAnchor: [65, -7],
      });
      const m = L.marker([st.latitude, st.longitude], { icon, zIndexOffset: -50 });
      m.bindPopup(`
        <div style="min-width:210px;font-family:inherit;">
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;color:#0d9488;">RESCUE & WEATHER RESPONSE STATION</div>
          <div style="font-size:13px;font-weight:700;margin:2px 0;">${st.city}, ${st.state}</div>
          <div style="font-size:11px;line-height:1.5;">
            Temp: <b>${st.temperature_c ?? "—"}°C</b> &bull; Humidity: <b>${st.humidity_pct ?? "—"}%</b><br/>
            Rain: <b>${st.precipitation_mm ?? 0} mm</b> &bull; Wind: <b>${st.wind_speed_kmh ?? "—"} km/h</b><br/>
            Condition: <b>${st.condition_label ?? "Observed"}</b><br/>
            Status: <b style="color:#059669;">Rescue Team Hub &bull; Telemetry Active</b>
          </div>
        </div>
      `);
      m.addTo(layer);
    });
  }, [telemetry, showStations, pickerMode]);

  // Render weather events with animated pulse rings for Severe events (Page 1) or icons (Page 2)
  useEffect(() => {
    const layer = eventsLayerRef.current;
    const map = mapRef.current;
    if (!layer || pickerMode) return;
    layer.clearLayers();
    markerByIdRef.current.clear();
    if (!showEvents) return;

    const bucketFactor = globeBlend
      ? globeZoomVal <= 5.2
        ? 0.78
        : globeZoomVal <= 6.5
        ? 1.7
        : 3.4
      : 2.8;
    const renderList = enableWeatherEffects ? selectRepresentativeEvents(events, bucketFactor) : events;

    renderList.forEach((ev) => {
      const catColor = CATEGORY_META[ev.event_category]?.color || "#0284c7";
      const isFlagged = ev.verification_status === "flagged";
      const isDuplicate = ev.verification_status === "duplicate";
      const isSevere = ev.severity === "Severe" && !isFlagged && !isDuplicate;

      if (enableWeatherEffects) {
        const showBadge = !globeBlend || globeZoomVal >= 5.25;
        const badgeHtml =
          showBadge && ev.marker_badge
            ? `<span class="mp-wx-badge">${ev.marker_badge.replace(/</g, "&lt;")}</span>`
            : "";
        const haloHtml =
          isSevere || ev.severity === "High"
            ? `<span class="mp-wx-halo" style="background:${catColor};"></span>`
            : "";
        const wxIcon = L.divIcon({
          className: "",
          html: `<div class="mp-wx-marker" title="${ev.title.replace(/"/g, "&quot;")}">
            ${haloHtml}
            <div class="mp-wx-icon-box" style="background:linear-gradient(135deg, ${catColor}, ${catColor}dd);">
              ${weatherCategorySvg(ev.event_category)}
            </div>
            ${badgeHtml}
          </div>`,
          iconSize: [86, 48],
          iconAnchor: [43, 18],
        });
        const wm = L.marker([ev.latitude, ev.longitude], {
          icon: wxIcon,
          pane: "eventsPane",
          zIndexOffset: isSevere ? 280 : 120,
        });
        wm.bindPopup(buildPopupHtml(ev, catColor));
        if (onSelectEvent) wm.on("click", () => onSelectEvent(ev));
        wm.addTo(layer);
        markerByIdRef.current.set(ev.id, wm);
        return;
      }

      if (isSevere) {
        const pulseIcon = L.divIcon({
          className: "",
          html: `<div class="mp-pulse-wrap" style="width:28px;height:28px;">
            <span class="mp-pulse-ring" style="background:${catColor};"></span>
            <span style="width:14px;height:14px;border-radius:9999px;background:${catColor};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></span>
          </div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        const pm = L.marker([ev.latitude, ev.longitude], {
          icon: pulseIcon,
          pane: "eventsPane",
          zIndexOffset: 250,
        });
        pm.bindPopup(buildPopupHtml(ev, catColor));
        if (onSelectEvent) pm.on("click", () => onSelectEvent(ev));
        pm.addTo(layer);
        markerByIdRef.current.set(ev.id, pm);
        return;
      }

      const radius = ev.severity === "High" ? 8 : 6.5;
      const marker = L.circleMarker([ev.latitude, ev.longitude], {
        pane: "eventsPane",
        radius,
        color: isFlagged ? "#f43f5e" : isDuplicate ? "#94a3b8" : "#ffffff",
        weight: isFlagged ? 2.5 : 1.5,
        fillColor: isFlagged ? "#e11d48" : catColor,
        fillOpacity: isDuplicate ? 0.42 : 0.88,
      });
      marker.bindPopup(buildPopupHtml(ev, catColor));
      if (onSelectEvent) marker.on("click", () => onSelectEvent(ev));
      marker.addTo(layer);
      markerByIdRef.current.set(ev.id, marker);
    });

    // Auto-redirect map when incident category changes to highest-priority ("most needed") incident
    const pendingCat = pendingRedirectCatRef.current;
    if (map && pendingCat !== null) {
      if (pendingCat === "") {
        pendingRedirectCatRef.current = null;
        map.stop();
        map.closePopup();
        if (globeBlend) {
          map.flyToBounds(INDIA_GLOBE_BOUNDS, { padding: [10, 10], maxZoom: 4.6, duration: 0.65 });
        } else {
          map.flyToBounds(INDIA_FULL_BOUNDS, {
            paddingTopLeft: sideControls ? [18, 18] : [16, 68],
            paddingBottomRight: sideControls ? [18, 18] : [16, 44],
            maxZoom: 6,
            duration: 0.65,
          });
        }
      } else if (renderList.length > 0 && renderList.every((e) => e.event_category === pendingCat)) {
        pendingRedirectCatRef.current = null;
        const top = pickHighestPriorityEvent(renderList);
        if (top) {
          setActiveRegion("All India");
          map.flyTo([top.latitude, top.longitude], 7, { duration: 0.75 });
          const targetLayer = markerByIdRef.current.get(top.id);
          if (targetLayer && "openPopup" in targetLayer) {
            setTimeout(() => {
              (targetLayer as L.Marker).openPopup();
            }, 650);
          }
        }
      }
    }
  }, [events, showEvents, pickerMode, enableWeatherEffects, onSelectEvent, globeZoomVal, globeBlend]);

  // Animated Citizen Pin marker + optional GPS accuracy ring in Citizen Portal
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pickerMode) return;
    if (pickerMarkerRef.current) {
      map.removeLayer(pickerMarkerRef.current);
      pickerMarkerRef.current = null;
    }
    if (pickerAccuracyRef.current) {
      map.removeLayer(pickerAccuracyRef.current);
      pickerAccuracyRef.current = null;
    }
    if (pickedCoords) {
      if (pickedAccuracy && pickedAccuracy > 0) {
        pickerAccuracyRef.current = L.circle([pickedCoords.lat, pickedCoords.lon], {
          radius: Math.min(pickedAccuracy, 2500),
          color: "#38bdf8",
          weight: 1.5,
          opacity: 0.7,
          fillColor: "#0ea5e9",
          fillOpacity: 0.12,
        }).addTo(map);
      }

      const safeLabel = pickerLabel.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const citizenIcon = L.divIcon({
        className: "",
        html: `<div class="mp-citizen-pin">
          <span class="mp-citizen-tag">${safeLabel}</span>
          <span class="mp-citizen-ripple"></span>
          <span class="mp-citizen-ripple mp-citizen-ripple-delay"></span>
          <span class="mp-citizen-head">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="8" r="3.5" fill="#e0f2fe" stroke="#ffffff" />
              <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
            </svg>
          </span>
          <span class="mp-citizen-tip"></span>
          <span class="mp-citizen-dot"></span>
        </div>`,
        iconSize: [96, 64],
        iconAnchor: [48, 60],
      });

      pickerMarkerRef.current = L.marker([pickedCoords.lat, pickedCoords.lon], {
        icon: citizenIcon,
        pane: "eventsPane",
        zIndexOffset: 500,
      }).addTo(map);

      if (pickerInitializedRef.current) {
        map.panTo([pickedCoords.lat, pickedCoords.lon], { animate: true });
      }
      pickerInitializedRef.current = true;
    }
  }, [pickedCoords, pickedAccuracy, pickerLabel, pickerMode]);

  // Exact zoom flyTo when Use GPS or station/state selection triggers focus
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pickerMode || !pickerFocusTrigger) return;
    map.stop();
    map.flyTo([pickerFocusTrigger.lat, pickerFocusTrigger.lon], pickerFocusTrigger.zoom, {
      duration: 0.95,
      easeLinearity: 0.25,
    });
  }, [pickerFocusTrigger, pickerMode]);

  const jumpRegion = (region: string) => {
    setActiveRegion(region);
    if (globeBlend && mapRef.current) {
      const map = mapRef.current;
      map.stop();
      map.closePopup();
      if (region === "All India") {
        map.flyToBounds(INDIA_GLOBE_BOUNDS, { padding: [10, 10], maxZoom: 4.6, duration: 0.65 });
        return;
      }
      if (region === "Islands") {
        map.flyToBounds(INDIA_ISLANDS_BOUNDS, { padding: [20, 20], maxZoom: 5.4, duration: 0.65 });
        return;
      }
    }
    const target = REGION_BOUNDS[region];
    if (target && mapRef.current) {
      mapRef.current.stop();
      mapRef.current.closePopup();
      mapRef.current.flyTo(target.center, target.zoom, { duration: 0.65 });
    }
  };

  const fitFilteredEvents = () => {
    const map = mapRef.current;
    if (!map) return;

    map.stop();
    map.closePopup();
    map.invalidateSize({ animate: false });
    setActiveRegion("All India");
    setIncidentMenuOpen(false);

    if (selectedCategory !== "" && onCategoryFilterChange) {
      // Clear pending category redirect so Fit cleanly frames India once
      pendingRedirectCatRef.current = null;
      prevCategoryRef.current = "";
      onCategoryFilterChange("");
    }

    if (globeBlend) {
      map.flyToBounds(INDIA_GLOBE_BOUNDS, { padding: [10, 10], maxZoom: 4.6, duration: 0.65 });
    } else {
      map.flyToBounds(INDIA_FULL_BOUNDS, {
        paddingTopLeft: sideControls ? [18, 18] : [16, 68],
        paddingBottomRight: sideControls ? [18, 18] : [16, 44],
        maxZoom: 6,
        duration: 0.65,
      });
    }
  };

  const currentRadarTime = radarFrames[radarIndex]?.time
    ? new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }).format(new Date(radarFrames[radarIndex].time * 1000))
    : null;

  const stopHudEvent = (e: React.SyntheticEvent) => {
    e.stopPropagation();
  };

  const renderRegionButtons = (compact = false) => (
    <>
      {Object.keys(REGION_BOUNDS).map((reg) => (
        <button
          key={reg}
          type="button"
          onClick={() => jumpRegion(reg)}
          className={`rounded-lg font-semibold transition-all duration-200 active:scale-95 ${
            compact ? "px-1.5 py-1 text-[10.5px]" : "px-2 py-1 text-[11px]"
          } ${
            activeRegion === reg
              ? "bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-sm shadow-sky-500/25"
              : compact
              ? "border border-slate-200/70 bg-slate-50/80 text-slate-600 hover:border-sky-300 hover:bg-sky-50/70 hover:text-sky-700 dark:border-slate-700/60 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:border-sky-500/40 dark:hover:bg-slate-800 dark:hover:text-sky-300"
              : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          }`}
        >
          {reg}
        </button>
      ))}
    </>
  );

  const renderBaseModeButtons = () => (
    <>
      {(["vector", "satellite", "terrain"] as BaseLayerMode[]).map((mode) => (
        <button
          key={mode}
          type="button"
          onClick={() => setBaseMode(mode)}
          className={`rounded-lg px-2 py-1 text-[11px] font-semibold capitalize transition-all duration-200 active:scale-95 ${
            baseMode === mode
              ? "bg-slate-900 text-white shadow-sm dark:bg-gradient-to-r dark:from-slate-100 dark:to-white dark:text-slate-900"
              : "text-slate-600 hover:bg-white/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700/70 dark:hover:text-white"
          }`}
        >
          {mode}
        </button>
      ))}
    </>
  );

  const renderOverlayButtons = (sidebarGrid = false) => {
    const overlayCount =
      1 + (telemetry.length > 0 ? 1 : 0) + (enableWeatherEffects ? 1 : 0) + 1;
    const radarSpanFull =
      sidebarGrid && !(showRadar && radarFrames.length > 0) && overlayCount % 2 === 1;
    const playSpanFull =
      sidebarGrid && showRadar && radarFrames.length > 0 && overlayCount % 2 === 0;

    return (
      <>
        <button
          type="button"
          onClick={() => setShowEvents((v) => !v)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
            showEvents
              ? "border border-sky-500/35 bg-sky-500/15 text-sky-700 shadow-sm shadow-sky-500/10 dark:text-sky-300"
              : "border border-transparent bg-slate-100/70 text-slate-500 hover:bg-slate-200/70 dark:bg-slate-800/60 dark:hover:bg-slate-800"
          }`}
        >
          <Radio className={`h-3 w-3 shrink-0 ${showEvents ? "animate-pulse text-sky-500" : ""}`} />
          <span className="truncate">Alerts ({events.length})</span>
        </button>
        {telemetry.length > 0 && (
          <button
            type="button"
            onClick={() => setShowStations((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
              showStations
                ? "border border-teal-500/35 bg-teal-500/15 text-teal-700 shadow-sm dark:text-teal-300"
                : "border border-transparent bg-slate-100/70 text-slate-500 hover:bg-slate-200/70 dark:bg-slate-800/60 dark:hover:bg-slate-800"
            }`}
          >
            <Thermometer className="h-3 w-3 shrink-0" />
            <span className="truncate">Stations ({telemetry.length})</span>
          </button>
        )}
        {enableWeatherEffects && (
          <button
            type="button"
            onClick={() => setShowWeatherFx((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
              showWeatherFx
                ? "border border-amber-500/40 bg-amber-500/15 text-amber-700 shadow-sm shadow-amber-500/15 dark:text-amber-300"
                : "border border-transparent bg-slate-100/70 text-slate-500 hover:bg-slate-200/70 dark:bg-slate-800/60 dark:hover:bg-slate-800"
            }`}
          >
            <Sparkles className={`h-3 w-3 shrink-0 ${showWeatherFx ? "animate-pulse text-amber-400" : ""}`} />
            <span className="truncate">Weather FX</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowRadar((v) => !v)}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-semibold transition-all duration-200 active:scale-95 ${
            radarSpanFull ? "col-span-2" : ""
          } ${
            showRadar
              ? "border border-indigo-500/40 bg-indigo-500/15 text-indigo-700 shadow-sm shadow-indigo-500/15 dark:text-indigo-300"
              : "border border-transparent bg-slate-100/70 text-slate-500 hover:bg-slate-200/70 dark:bg-slate-800/60 dark:hover:bg-slate-800"
          }`}
        >
          <CloudRain className={`h-3 w-3 shrink-0 ${showRadar ? "animate-bounce text-indigo-400" : ""}`} />
          <span className="truncate">Live Radar</span>
        </button>
        {showRadar && radarFrames.length > 0 && (
          <button
            type="button"
            onClick={() => setRadarPlaying((p) => !p)}
            className={`inline-flex items-center justify-center gap-1 rounded-lg bg-gradient-to-r from-indigo-600 to-sky-600 px-2 py-1 font-mono text-[10px] font-semibold text-white shadow-sm shadow-indigo-500/25 transition-all duration-200 hover:brightness-110 active:scale-95 ${
              playSpanFull ? "col-span-2" : ""
            }`}
          >
            {radarPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {currentRadarTime || "RADAR"}
          </button>
        )}
      </>
    );
  };

  const renderIncidentItems = (onPicked?: () => void, sleekTheme = false) => (
    <>
      <button
        type="button"
        onClick={() => {
          onCategoryFilterChange?.("");
          onPicked?.();
        }}
        className={`group flex w-full items-center justify-between rounded-xl px-2 py-1 text-left text-[11px] font-semibold transition-all duration-200 active:scale-[0.98] ${
          selectedCategory === ""
            ? "bg-gradient-to-r from-indigo-600 to-sky-600 text-white shadow-md shadow-indigo-500/25"
            : "text-slate-700 hover:translate-x-0.5 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/80"
        }`}
      >
        <span className="inline-flex items-center gap-2">
          <span
            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white transition-transform duration-200 group-hover:scale-110 ${
              selectedCategory === "" ? "bg-white/20 ring-1 ring-white/40" : "bg-indigo-500"
            }`}
          >
            <Sparkles className="h-3 w-3 animate-pulse" />
          </span>
          All Incidents
        </span>
        <span className="inline-flex items-center gap-1 font-mono text-[10px] opacity-85">
          {selectedCategory === "" && <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse" />}
          All
        </span>
      </button>

      {(Object.keys(CATEGORY_META) as EventCategory[]).map((cat) => {
        const meta = CATEGORY_META[cat];
        const active = selectedCategory === cat;
        return (
          <button
            key={cat}
            type="button"
            onClick={() => {
              onCategoryFilterChange?.(active ? "" : cat);
              onPicked?.();
            }}
            style={
              active && sleekTheme
                ? {
                    backgroundColor: `${meta.color}1f`,
                    borderColor: `${meta.color}70`,
                    boxShadow: `0 4px 14px -4px ${meta.color}45`,
                  }
                : undefined
            }
            className={`group mt-0.5 flex w-full items-center justify-between rounded-xl border px-2 py-1 text-left text-[11px] font-semibold transition-all duration-200 active:scale-[0.98] ${
              active
                ? sleekTheme
                  ? "text-slate-900 dark:text-white"
                  : "border-transparent bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900"
                : "border-transparent text-slate-700 hover:translate-x-0.5 hover:bg-slate-100/90 dark:text-slate-200 dark:hover:bg-slate-800/80"
            }`}
          >
            <span className="inline-flex items-center gap-2">
              <span
                className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full shadow-sm transition-transform duration-200 group-hover:scale-110"
                style={{
                  backgroundColor: meta.color,
                  boxShadow: active ? `0 0 10px ${meta.color}99` : undefined,
                }}
              >
                <AnimatedIncidentIcon category={cat} />
              </span>
              <span className="truncate">{cat}</span>
            </span>
            {active && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold" style={{ color: sleekTheme ? meta.color : undefined }}>
                <span className="relative flex h-2 w-2">
                  <span
                    className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span className="relative inline-flex h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                </span>
                Active
              </span>
            )}
          </button>
        );
      })}
    </>
  );

  if (!pickerMode && sideControls) {
    return (
      <div
        className={
          isFullscreen
            ? "fixed inset-4 z-[1000] flex flex-col gap-3 overflow-hidden rounded-2xl border border-slate-300 bg-slate-100 p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-950 md:flex-row"
            : "flex w-full flex-col gap-3 md:flex-row md:items-stretch"
        }
      >
        {/* Dedicated Left Control Panel — sleek atmospheric dock completely outside the map */}
        <aside
          className={`relative flex shrink-0 flex-col justify-between overflow-y-auto rounded-2xl border p-2 backdrop-blur-md ${
            globeBlend
              ? "border-sky-400/25 bg-white/75 shadow-xl dark:border-sky-400/20 dark:bg-slate-900/55"
              : "border-slate-200/90 bg-white/95 shadow-sm dark:border-slate-800 dark:bg-slate-900/95"
          } ${
            isFullscreen ? "w-full md:h-full md:w-60" : `w-full md:w-56 ${heightClass}`
          }`}
        >
          {/* Subtle top aurora accent */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-sky-500 via-indigo-500 to-teal-400 opacity-85" />

          <div className="space-y-1.5">
            {/* Fit & Region Quick-Jump */}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Region Focus
                </span>
                <button
                  type="button"
                  onClick={fitFilteredEvents}
                  title="Reset to All Incidents & Fit India Map"
                  className="group inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-500/40 bg-gradient-to-r from-sky-500/15 to-indigo-500/15 px-2 py-0.5 text-[11px] font-bold text-sky-700 shadow-sm transition-all duration-200 hover:border-sky-400 hover:from-sky-500/25 hover:to-indigo-500/25 active:scale-95 dark:text-sky-300"
                >
                  <Crosshair className="h-3 w-3 text-sky-500 transition-transform duration-300 group-hover:rotate-90" /> Fit
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">{renderRegionButtons(true)}</div>
            </div>

            {/* Incident Category Selector with Animated Weather Icons */}
            <div className="border-t border-slate-100 pt-1 dark:border-slate-800/90">
              <div className="mb-0.5 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Incidents
                </span>
                <span className="font-mono text-[9.5px] font-semibold text-slate-400 dark:text-slate-500">
                  {events.length} visible
                </span>
              </div>
              <div className="space-y-0.5">{renderIncidentItems(undefined, true)}</div>
            </div>

            {/* Map Terrain & Base Layer */}
            <div className="border-t border-slate-100 pt-1 dark:border-slate-800/90">
              <div className="mb-1 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  <Layers className="h-3 w-3 text-indigo-400" /> Terrain &amp; Style
                </span>
                <button
                  type="button"
                  onClick={() => setIsFullscreen((f) => !f)}
                  title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Map"}
                  className="rounded-md p-0.5 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-500 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100/90 p-0.5 dark:bg-slate-800/80">
                {renderBaseModeButtons()}
              </div>
            </div>

            {/* Weather Effects & Overlay Toggles */}
            <div className="border-t border-slate-100 pt-1 dark:border-slate-800/90">
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Weather &amp; Layers
              </div>
              <div className="grid grid-cols-2 gap-1">{renderOverlayButtons(true)}</div>
            </div>
          </div>
        </aside>

        {/* Unobstructed Map Canvas — Moving 3D Satellite Earth behind a Glassmorphic Seasonal-style Container with crisp India Map */}
        <div
          className={
            isFullscreen
              ? "relative isolate min-h-[380px] flex-1 select-none overflow-hidden rounded-2xl border border-slate-300 bg-slate-950 shadow-inner dark:border-slate-700"
              : globeBlend
              ? `relative isolate flex min-h-[460px] flex-1 select-none items-center justify-center overflow-hidden rounded-2xl bg-transparent ${heightClass}`
              : `relative isolate min-h-[420px] flex-1 select-none overflow-hidden rounded-2xl border border-slate-200 shadow-sm dark:border-slate-800 ${heightClass}`
          }
        >
          {globeBlend && (
            <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
              <defs>
                <clipPath id={clipPathId} clipPathUnits="userSpaceOnUse">
                  <path ref={clipPathElRef} />
                </clipPath>
              </defs>
            </svg>
          )}
          {globeBlend && !isFullscreen && (
            <AdminGlobeBackdrop darkMode={darkMode} sphereScale={0.48} atmosOnly={false} />
          )}

          <div
            className={
              globeBlend && !isFullscreen
                ? "relative z-10 h-full w-full overflow-hidden rounded-2xl border border-cyan-300/40 bg-white/15 shadow-[0_18px_50px_rgba(14,165,233,0.22)] backdrop-blur-[1.5px] dark:border-cyan-400/30 dark:bg-slate-950/20"
                : "relative z-10 h-full w-full"
            }
          >
            <div ref={containerRef} className={`h-full w-full ${globeBlend ? "!bg-transparent" : ""}`} />
            {enableWeatherEffects && (
              <WeatherMapFXOverlay
                map={mapInstance}
                events={showEvents ? events : []}
                enabled={showWeatherFx}
                darkMode={darkMode}
              />
            )}
          </div>

          {globeBlend && (
            <div
              onMouseDown={stopHudEvent}
              onDoubleClick={stopHudEvent}
              onWheel={stopHudEvent}
              className="absolute bottom-3 right-3 z-[450] flex flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white/85 text-slate-800 shadow-lg backdrop-blur-md dark:border-sky-400/25 dark:bg-slate-900/75 dark:text-sky-100"
            >
              <button
                type="button"
                onClick={() => mapRef.current?.zoomIn()}
                title="Zoom In"
                className="p-2 transition hover:bg-sky-500/20 active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <div className="h-px bg-slate-200/70 dark:bg-sky-400/20" />
              <button
                type="button"
                onClick={() => mapRef.current?.zoomOut()}
                title="Zoom Out"
                className="p-2 transition hover:bg-sky-500/20 active:scale-95"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-4 z-[1000] isolate select-none overflow-hidden rounded-2xl border border-slate-300 bg-slate-950 shadow-2xl dark:border-slate-700"
          : `relative isolate w-full select-none overflow-hidden rounded-2xl border border-slate-200 shadow-sm dark:border-slate-800 ${heightClass}`
      }
    >
      <div ref={containerRef} className="h-full w-full" />

      {!pickerMode && enableWeatherEffects && (
        <WeatherMapFXOverlay
          map={mapInstance}
          events={showEvents ? events : []}
          enabled={showWeatherFx}
          darkMode={darkMode}
        />
      )}

      {pickerMode && (
        <div
          onMouseDown={stopHudEvent}
          onDoubleClick={stopHudEvent}
          onWheel={stopHudEvent}
          className="absolute right-2.5 top-2.5 z-[450] flex items-center gap-1 rounded-xl border border-slate-200/85 bg-white/90 p-1 shadow-md backdrop-blur-md dark:border-slate-700/85 dark:bg-slate-900/90"
        >
          {renderBaseModeButtons()}
          {pickedCoords && (
            <button
              type="button"
              onClick={() => {
                const map = mapRef.current;
                if (map) {
                  map.flyTo([pickedCoords.lat, pickedCoords.lon], Math.max(map.getZoom(), 15), {
                    duration: 0.75,
                  });
                }
              }}
              title="Zoom to Exact Citizen Pin"
              className="ml-0.5 inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2 py-1 text-[11px] font-bold text-sky-700 transition hover:bg-sky-500/25 dark:text-sky-300"
            >
              <Crosshair className="h-3 w-3" /> Focus
            </button>
          )}
        </div>
      )}

      {!pickerMode && (
        <>
          {/* Top Map HUD — non-overlapping flex layout so Fit is always 100% clickable */}
          <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex flex-wrap items-start justify-between gap-2 select-none">
            {/* Top-Left Region Quick-Jump & Fit Toolbar */}
            <div
              onMouseDown={stopHudEvent}
              onDoubleClick={stopHudEvent}
              onWheel={stopHudEvent}
              className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/80 bg-white/95 p-1 shadow-md backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95"
            >
              {renderRegionButtons()}
              <button
                type="button"
                onClick={fitFilteredEvents}
                title="Reset to All Incidents & Fit India Map"
                className="ml-0.5 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-sky-700 transition hover:bg-sky-500/20 dark:text-sky-300"
              >
                <Crosshair className="h-3 w-3 text-sky-500" /> Fit
              </button>
            </div>

            {/* Top-Right Base Layer & Overlay Switcher */}
            <div className="pointer-events-none flex flex-col items-end gap-1.5">
              <div
                onMouseDown={stopHudEvent}
                onDoubleClick={stopHudEvent}
                onWheel={stopHudEvent}
                className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white/95 p-1 shadow-md backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95"
              >
                <Layers className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
                {renderBaseModeButtons()}
                <button
                  type="button"
                  onClick={() => setIsFullscreen((f) => !f)}
                  title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Map"}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                </button>
              </div>

              {/* Overlay Toggles + Radar Playback */}
              <div
                onMouseDown={stopHudEvent}
                onDoubleClick={stopHudEvent}
                onWheel={stopHudEvent}
                className="pointer-events-auto flex flex-wrap items-center justify-end gap-1 rounded-xl border border-slate-200/80 bg-white/95 p-1 shadow-md backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95"
              >
                {renderOverlayButtons()}
              </div>
            </div>
          </div>

          {/* Bottom-Left Compact Animated Incident Selector (Page 2) or Legend (Page 1) */}
          {enableWeatherEffects ? (
            <div
              ref={incidentMenuRef}
              onMouseDown={stopHudEvent}
              onDoubleClick={stopHudEvent}
              onWheel={stopHudEvent}
              className="absolute bottom-3 left-3 z-[420] select-none"
            >
              {incidentMenuOpen && (
                <div className="mp-dropdown-pop mb-1.5 w-52 overflow-hidden rounded-xl border border-slate-200/90 bg-white/95 p-1.5 shadow-xl backdrop-blur-md dark:border-slate-700/90 dark:bg-slate-900/95">
                  {renderIncidentItems(() => setIncidentMenuOpen(false))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setIncidentMenuOpen((o) => !o)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200/90 bg-white/95 px-2.5 py-1.5 text-[11px] font-bold text-slate-800 shadow-md backdrop-blur-md transition hover:border-indigo-400 dark:border-slate-700/90 dark:bg-slate-900/95 dark:text-slate-100"
              >
                <span
                  className="flex h-5 w-5 items-center justify-center rounded-full text-white shadow-sm"
                  style={{
                    backgroundColor: selectedCategory
                      ? CATEGORY_META[selectedCategory as EventCategory]?.color || "#4f46e5"
                      : "#4f46e5",
                  }}
                >
                  {selectedCategory ? (
                    <AnimatedIncidentIcon category={selectedCategory as EventCategory} />
                  ) : (
                    <Sparkles className="h-3 w-3 animate-pulse" />
                  )}
                </span>
                <span>{selectedCategory || "All Incidents"}</span>
                <ChevronUp
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
                    incidentMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            </div>
          ) : (
            <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex max-w-[78%] flex-wrap gap-x-2.5 gap-y-1 rounded-xl border border-slate-200/80 bg-white/90 px-3 py-1.5 text-[11px] shadow-md backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/90">
              {Object.entries(CATEGORY_META).map(([cat, meta]) => (
                <span key={cat} className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: meta.color }} />
                  {cat}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

const AnimatedIncidentIcon: React.FC<{ category: EventCategory }> = ({ category }) => {
  switch (category) {
    case "Rainfall":
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round">
          <path d="M4 14.5A6.5 6.5 0 1 1 15.5 8h1.5a4 4 0 0 1 2 7.4" />
          <g className="mp-anim-rain">
            <path d="M8 18v2.5" />
            <path d="M12 18v2.5" />
            <path d="M16 18v2.5" />
          </g>
        </svg>
      );
    case "Thunderstorms":
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 15.8A6.5 6.5 0 1 1 15.5 8h1.5a4 4 0 0 1 .5 7.9" />
          <path d="m13 11.5-3 5h4l-3 5" stroke="#fde047" className="mp-anim-thunder" />
        </svg>
      );
    case "Flooding":
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round">
          <path d="M6 11a5 5 0 0 1 9.4-2.3A3.5 3.5 0 0 1 19 12" />
          <g className="mp-anim-flood">
            <path d="M2 16c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0" />
            <path d="M2 20c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0 3-1.2 4.5 0 3 1.2 4.5 0" />
          </g>
        </svg>
      );
    case "Heatwaves":
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" className="mp-anim-heat">
          <circle cx="12" cy="12" r="4" fill="#fde047" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4" />
        </svg>
      );
    case "Fog":
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round">
          <path d="M4 14.5A6.5 6.5 0 1 1 15.5 8h1.5a4 4 0 0 1 2 7.4" />
          <g className="mp-anim-fog">
            <path d="M7 18h10" />
            <path d="M5 21h14" />
          </g>
        </svg>
      );
    case "Dust Storms":
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" className="mp-anim-wind">
          <path d="M3 8h11a3 3 0 1 0-3-3" />
          <path d="M3 13h15a3 3 0 1 1-3 3" />
          <path d="M5 18h6" />
        </svg>
      );
    case "Strong Winds":
    default:
      return (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" className="mp-anim-wind">
          <path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2" />
          <path d="M9.6 4.6A2 2 0 1 1 11 8H2" />
          <path d="M12.6 19.4A2 2 0 1 0 14 16H2" />
        </svg>
      );
  }
};

function buildPopupHtml(ev: WeatherEvent, catColor: string): string {
  const safeTitle = ev.title.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `
    <div style="min-width:225px;max-width:275px;font-family:inherit;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
        <span style="font-size:11px;font-weight:700;color:${catColor};text-transform:uppercase;">${ev.event_category}</span>
        <span style="font-size:10px;padding:1px 6px;border-radius:999px;background:#e2e8f0;color:#0f172a;font-weight:600;">${ev.verification_status.toUpperCase()}</span>
      </div>
      <div style="font-weight:700;font-size:13px;margin-bottom:4px;line-height:1.3;">${safeTitle}</div>
      <div style="font-size:11px;opacity:0.85;margin-bottom:4px;">${ev.city}, ${ev.state} &bull; Credibility: <b>${ev.credibility_score}%</b></div>
      <div style="font-size:11px;opacity:0.75;">ML Confidence: ${Math.round(ev.ml_confidence * 100)}% &bull; ${ev.source_handle}</div>
    </div>
  `;
}
