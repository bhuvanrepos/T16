import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { CATEGORY_META } from "../constants";
import type { WeatherEvent } from "../types";

interface IndiaWeatherMapProps {
  events: WeatherEvent[];
  darkMode: boolean;
  heightClass?: string;
  onSelectEvent?: (ev: WeatherEvent) => void;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lon: number } | null;
  onPickCoords?: (lat: number, lon: number) => void;
}

export const IndiaWeatherMap: React.FC<IndiaWeatherMapProps> = ({
  events,
  darkMode,
  heightClass = "h-[460px]",
  onSelectEvent,
  pickerMode = false,
  pickedCoords = null,
  onPickCoords,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const pickerMarkerRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [22.35, 79.08],
      zoom: 5,
      minZoom: 4,
      maxZoom: 15,
      zoomControl: true,
    });

    const markersLayer = L.layerGroup().addTo(map);
    mapRef.current = map;
    markersLayerRef.current = markersLayer;

    if (pickerMode && onPickCoords) {
      map.on("click", (e: L.LeafletMouseEvent) => {
        onPickCoords(Number(e.latlng.lat.toFixed(5)), Number(e.latlng.lng.toFixed(5)));
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, [pickerMode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const tileUrl = darkMode
      ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
      : "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png";

    const layer = L.tileLayer(tileUrl, {
      attribution: "&copy; OpenStreetMap &copy; CARTO",
      subdomains: "abcd",
      maxZoom: 19,
    });
    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [darkMode]);

  useEffect(() => {
    const layer = markersLayerRef.current;
    if (!layer || pickerMode) return;
    layer.clearLayers();

    events.forEach((ev) => {
      const catColor = CATEGORY_META[ev.event_category]?.color || "#0284c7";
      const isFlagged = ev.verification_status === "flagged";
      const isDuplicate = ev.verification_status === "duplicate";
      const radius = ev.severity === "Severe" ? 10 : ev.severity === "High" ? 8 : 6.5;

      const marker = L.circleMarker([ev.latitude, ev.longitude], {
        radius,
        color: isFlagged ? "#f43f5e" : isDuplicate ? "#94a3b8" : "#ffffff",
        weight: isFlagged ? 2.5 : 1.5,
        fillColor: isFlagged ? "#e11d48" : catColor,
        fillOpacity: isDuplicate ? 0.45 : 0.88,
      });

      const safeTitle = ev.title.replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const popupHtml = `
        <div style="min-width:220px;max-width:270px;font-family:inherit;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
            <span style="font-size:11px;font-weight:700;color:${catColor};text-transform:uppercase;">${ev.event_category}</span>
            <span style="font-size:10px;padding:1px 6px;border-radius:999px;background:#e2e8f0;color:#0f172a;font-weight:600;">${ev.verification_status.toUpperCase()}</span>
          </div>
          <div style="font-weight:700;font-size:13px;margin-bottom:4px;line-height:1.3;">${safeTitle}</div>
          <div style="font-size:11px;opacity:0.8;margin-bottom:6px;">${ev.city}, ${ev.state} &bull; Credibility: <b>${ev.credibility_score}%</b></div>
          <div style="font-size:11px;opacity:0.75;">ML Confidence: ${Math.round(ev.ml_confidence * 100)}% &bull; ${ev.source_handle}</div>
        </div>
      `;
      marker.bindPopup(popupHtml);
      if (onSelectEvent) {
        marker.on("click", () => {
          onSelectEvent(ev);
        });
      }
      marker.addTo(layer);
    });
  }, [events, pickerMode, onSelectEvent]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pickerMode) return;

    if (pickerMarkerRef.current) {
      map.removeLayer(pickerMarkerRef.current);
      pickerMarkerRef.current = null;
    }

    if (pickedCoords) {
      pickerMarkerRef.current = L.circleMarker([pickedCoords.lat, pickedCoords.lon], {
        radius: 10,
        color: "#ffffff",
        weight: 2.5,
        fillColor: "#0284c7",
        fillOpacity: 0.95,
      }).addTo(map);
      map.panTo([pickedCoords.lat, pickedCoords.lon], { animate: true });
    }
  }, [pickedCoords, pickerMode]);

  return (
    <div className={`relative w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 ${heightClass}`}>
      <div ref={containerRef} className="h-full w-full" />
      {!pickerMode && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex flex-wrap gap-1.5 rounded-lg border border-slate-200/80 bg-white/90 px-2.5 py-1.5 text-[11px] shadow-sm backdrop-blur dark:border-slate-700/80 dark:bg-slate-900/90">
          {Object.entries(CATEGORY_META).map(([cat, meta]) => (
            <span key={cat} className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: meta.color }} />
              {cat}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
