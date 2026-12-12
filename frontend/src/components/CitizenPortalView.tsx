import React, { useMemo, useState } from "react";
import {
  CheckCircle2,
  Compass,
  Hash,
  ImagePlus,
  Info,
  Loader2,
  LocateFixed,
  MapPin,
  Radio,
  Send,
  ShieldAlert,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { api } from "../api";
import { CATEGORY_META, STATUS_META } from "../constants";
import type { CityInfo, WeatherEvent } from "../types";
import { IndiaWeatherMap } from "./IndiaWeatherMap";

interface CitizenPortalViewProps {
  statesCatalog: Record<string, CityInfo[]>;
  cartoApiKey?: string;
  darkMode: boolean;
  onReportCreated: () => Promise<void>;
}

const SUGGESTED_TAGS = [
  "#IMD",
  "#MumbaiRains",
  "#DelhiHeatwave",
  "#FloodAlert",
  "#Thunderstorm",
  "#FogAlert",
  "#DustStorm",
  "#StrongWinds",
];

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const CitizenPortalView: React.FC<CitizenPortalViewProps> = ({
  statesCatalog,
  cartoApiKey,
  darkMode,
  onReportCreated,
}) => {
  const stateNames = useMemo(() => Object.keys(statesCatalog).sort(), [statesCatalog]);
  const allCities = useMemo(() => Object.values(statesCatalog).flat(), [statesCatalog]);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [selectedState, setSelectedState] = useState("Maharashtra");
  const [selectedCity, setSelectedCity] = useState("Mumbai");
  const [coords, setCoords] = useState<{ lat: number; lon: number }>({ lat: 19.076, lon: 72.8777 });
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsLocating, setGpsLocating] = useState<boolean>(false);
  const [gpsLocked, setGpsLocked] = useState<boolean>(false);
  const [mapFocusTrigger, setMapFocusTrigger] = useState<{
    lat: number;
    lon: number;
    zoom: number;
    seq: number;
  } | null>(null);
  const [nearestDistanceKm, setNearestDistanceKm] = useState<number>(0);
  const [pinnedLocality, setPinnedLocality] = useState<string>("Mumbai, Maharashtra");
  const [resolvingLocation, setResolvingLocation] = useState<boolean>(false);
  const [hashtags, setHashtags] = useState("#IMD #MumbaiRains");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultEvent, setResultEvent] = useState<WeatherEvent | null>(null);

  const cityList = useMemo(() => statesCatalog[selectedState] || [], [statesCatalog, selectedState]);

  const syncFromCoordinates = async (lat: number, lon: number) => {
    setCoords({ lat, lon });

    // 1. Instant client-side nearest monitoring station & state match
    let nearest: CityInfo | null = null;
    let minKm = Infinity;
    for (const c of allCities) {
      const d = haversineKm(lat, lon, c.lat, c.lon);
      if (d < minKm) {
        minKm = d;
        nearest = c;
      }
    }

    if (nearest) {
      setSelectedState(nearest.state);
      setSelectedCity(nearest.city);
      setNearestDistanceKm(Number(minKm.toFixed(1)));
      setPinnedLocality(`${nearest.city}, ${nearest.state}`);
      setHashtags((prev) => {
        const cleaned = prev.split(/\s+/).filter((t) => t && !t.startsWith("#Weather"));
        const hasImd = cleaned.some((t) => t.toLowerCase() === "#imd");
        return hasImd ? cleaned.join(" ") : ["#IMD", ...cleaned].join(" ");
      });
    }

    // 2. Free OpenStreetMap Nominatim reverse geocode for exact incident locality & state
    setResolvingLocation(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=en`
      );
      if (resp.ok) {
        const data = await resp.json();
        const addr = data?.address || {};
        const place =
          addr.suburb ||
          addr.neighbourhood ||
          addr.village ||
          addr.town ||
          addr.city ||
          addr.county ||
          nearest?.city;
        const geoState = addr.state;
        if (geoState && statesCatalog[geoState]) {
          setSelectedState(geoState);
          // Pick closest station inside that state if available
          const stateCities = statesCatalog[geoState];
          if (stateCities.length > 0) {
            let bestInState = stateCities[0];
            let bestDist = Infinity;
            for (const sc of stateCities) {
              const d = haversineKm(lat, lon, sc.lat, sc.lon);
              if (d < bestDist) {
                bestDist = d;
                bestInState = sc;
              }
            }
            setSelectedCity(bestInState.city);
            setNearestDistanceKm(Number(bestDist.toFixed(1)));
          }
        }
        if (place) {
          setPinnedLocality(geoState ? `${place}, ${geoState}` : String(place));
        }
      }
    } catch {
      // Offline or rate-limited; Haversine nearest station already updated cleanly
    } finally {
      setResolvingLocation(false);
    }
  };

  const handleStateChange = (newState: string) => {
    setSelectedState(newState);
    const first = (statesCatalog[newState] || [])[0];
    if (first) {
      setCoords({ lat: first.lat, lon: first.lon });
      setGpsAccuracy(null);
      setGpsLocked(false);
      setMapFocusTrigger({ lat: first.lat, lon: first.lon, zoom: 11, seq: Date.now() });
      setSelectedCity(first.city);
      setNearestDistanceKm(0);
      setPinnedLocality(`${first.city}, ${first.state}`);
    }
  };

  const handleCityChange = (newCity: string) => {
    setSelectedCity(newCity);
    const found = cityList.find((c) => c.city === newCity);
    if (found) {
      setCoords({ lat: found.lat, lon: found.lon });
      setGpsAccuracy(null);
      setGpsLocked(false);
      setMapFocusTrigger({ lat: found.lat, lon: found.lon, zoom: 12, seq: Date.now() });
      setNearestDistanceKm(0);
      setPinnedLocality(`${found.city}, ${found.state}`);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setMediaFile(file);
    if (file) {
      setMediaPreview(URL.createObjectURL(file));
    } else {
      setMediaPreview(null);
    }
  };

  const useBrowserGps = () => {
    if (!navigator.geolocation) {
      setError("Geolocation is not supported in this browser.");
      return;
    }
    setError(null);
    setGpsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        const acc = pos.coords.accuracy ? Math.round(pos.coords.accuracy) : null;
        setGpsLocating(false);
        setGpsAccuracy(acc);
        setGpsLocked(true);
        setMapFocusTrigger({ lat, lon, zoom: 16, seq: Date.now() });
        syncFromCoordinates(lat, lon);
      },
      () => {
        setGpsLocating(false);
        setError("Could not acquire browser GPS; click directly on the India map to pin coordinates.");
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const toggleTag = (tag: string) => {
    const parts = hashtags.split(/\s+/).filter(Boolean);
    if (parts.includes(tag)) {
      setHashtags(parts.filter((p) => p !== tag).join(" "));
    } else {
      setHashtags([...parts, tag].join(" "));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("title", title);
      fd.append("content", content);
      fd.append("city", selectedCity);
      fd.append("state", selectedState);
      fd.append("latitude", String(coords.lat));
      fd.append("longitude", String(coords.lon));
      fd.append("hashtags", hashtags);
      fd.append("reporter_name", reporterName || "Citizen Observer");
      if (mediaFile) {
        fd.append("media", mediaFile);
      }
      const res = await api.submitCitizenReport(fd);
      setResultEvent(res.event);
      setTitle("");
      setContent("");
      setMediaFile(null);
      setMediaPreview(null);
      await onReportCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit report");
    } finally {
      setSubmitting(false);
    }
  };

  const activeTags = useMemo(() => new Set(hashtags.split(/\s+/).filter(Boolean)), [hashtags]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Submission Form */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-6 shadow-sm backdrop-blur-md transition-all duration-300 dark:border-slate-800 dark:bg-slate-900/90 lg:col-span-7">
        {/* Top Gradient Accent Bar */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-sky-500 via-cyan-400 to-indigo-500" />

        <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            {/* Animated Citizen Observer Avatar Badge */}
            <div className="relative mt-0.5 flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-indigo-600 text-white shadow-lg shadow-sky-500/25">
              <span className="absolute -inset-1 animate-ping rounded-2xl bg-sky-400/25" style={{ animationDuration: "2.8s" }} />
              <UserCheck className="relative h-6 w-6" />
              <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full border-2 border-white bg-emerald-500 dark:border-slate-900">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
              </span>
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-3 py-0.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                  <Sparkles className="h-3 w-3 animate-pulse text-sky-500" /> Crowdsourced Weather Intelligence
                </span>
                {gpsLocked && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-600 dark:text-emerald-300">
                    <LocateFixed className="h-3 w-3 animate-pulse" />
                    GPS Locked {gpsAccuracy ? `(±${gpsAccuracy}m)` : ""}
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                Submit Citizen Weather Incident Report
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Pin the hazard / victim location on the map—your State/UT and nearest Rescue &amp; Weather Station update automatically for dispatch routing and ML telemetry verification.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Headline / Observation Title *
              </label>
              <input
                required
                minLength={4}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Heavy waterlogging near Dadar Station"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm transition-all duration-200 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700/80 dark:bg-slate-950/80 dark:focus:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <UserCheck className="h-3.5 w-3.5 text-sky-500" />
                Reporter Name / Handle
              </label>
              <input
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="e.g., Priya Sharma"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm transition-all duration-200 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700/80 dark:bg-slate-950/80 dark:focus:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Detailed Field Observation *
            </label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Describe rainfall intensity, visibility, wind speed, waterlogging depth, or heatwave conditions..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm transition-all duration-200 focus:border-sky-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-500/20 dark:border-slate-700/80 dark:bg-slate-950/80 dark:focus:bg-slate-950"
            />
          </div>

          {/* Auto-Synced Hazard State & Nearest Weather Station */}
          <div className="rounded-xl border border-sky-500/20 bg-gradient-to-br from-sky-50/70 via-slate-50/80 to-indigo-50/50 p-4 shadow-inner transition-all duration-300 dark:border-sky-500/20 dark:from-slate-950/90 dark:via-slate-950/75 dark:to-indigo-950/30">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-sky-500" />
                </span>
                <span>Pinned Victim / Hazard Site:</span>
                <span className="font-bold text-sky-700 dark:text-sky-300">
                  {resolvingLocation ? "Detecting location..." : pinnedLocality}
                </span>
              </div>
              <span className="rounded-md border border-slate-200/80 bg-white/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-300">
                {coords.lat}, {coords.lon}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Hazard State / UT (Auto-synced)
                </label>
                <select
                  value={selectedState}
                  onChange={(e) => handleStateChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm transition focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                >
                  {stateNames.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nearest Rescue &amp; Weather Station{" "}
                  {nearestDistanceKm > 0 && (
                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-sky-600 dark:text-sky-400">
                      {nearestDistanceKm} km
                    </span>
                  )}
                </label>
                <select
                  value={selectedCity}
                  onChange={(e) => handleCityChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm transition focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900"
                >
                  {cityList.map((c) => (
                    <option key={c.city} value={c.city}>
                      {c.city}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-500" />
              <span>
                <b>GPS Pin</b> marks the <b>victim / hazard site</b> where the incident occurred. <b>Nearest Station</b> is the <b>rescue team &amp; meteorological response hub</b> stationed nearby to assist affected areas and verify live weather conditions.
              </span>
            </div>
          </div>

          {/* Hashtags */}
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Hash className="h-3.5 w-3.5 text-indigo-400" /> Weather Hashtags
            </label>
            <input
              value={hashtags}
              onChange={(e) => setHashtags(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 font-mono text-xs transition focus:border-sky-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950/80"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SUGGESTED_TAGS.map((tag) => {
                const isSelected = activeTags.has(tag);
                return (
                  <button
                    type="button"
                    key={tag}
                    onClick={() => toggleTag(tag)}
                    className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition-all duration-200 hover:-translate-y-0.5 active:scale-95 ${
                      isSelected
                        ? "border-sky-500/50 bg-sky-500/15 text-sky-700 shadow-sm shadow-sky-500/10 dark:text-sky-300"
                        : "border-slate-200 text-slate-600 hover:border-sky-400 hover:text-sky-600 dark:border-slate-700/80 dark:text-slate-300 dark:hover:border-sky-500/50"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Photo/Video Upload */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Attach Photo or Video Evidence (Optional, max 15 MB)
            </label>
            <label className="group flex cursor-pointer items-center justify-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-xs font-medium text-slate-600 transition-all duration-200 hover:border-sky-500 hover:bg-sky-50/40 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300 dark:hover:border-sky-500/60 dark:hover:bg-sky-950/20">
              <ImagePlus className="h-4 w-4 text-sky-500 transition-transform duration-200 group-hover:scale-110" />
              <span>{mediaFile ? mediaFile.name : "Choose image (PNG/JPG/WEBP) or video (MP4/WEBM)"}</span>
              <input
                type="file"
                accept="image/*,video/mp4,video/webm"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {mediaPreview && (
              <div className="mp-dropdown-pop mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                {mediaFile?.type.startsWith("video/") ? (
                  <video src={mediaPreview} controls className="max-h-48 w-full object-contain" />
                ) : (
                  <img src={mediaPreview} alt="Upload preview" className="max-h-48 w-full object-cover" />
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="mp-dropdown-pop rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-cyan-500 to-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-sky-500/25 transition-all duration-200 hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            )}
            {submitting ? "Running ML Verification & Submitting..." : "Submit & Run ML Verification"}
          </button>
        </form>
      </div>

      {/* GPS Picker Map + Instant ML Verification Result */}
      <div className="space-y-4 lg:col-span-5">
        <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/90">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-indigo-500 via-sky-500 to-emerald-400" />
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-sky-500/15 text-sky-500">
                  <MapPin className="h-3.5 w-3.5" />
                </span>
                Pin Hazard GPS Location
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Lat: {coords.lat} &bull; Lon: {coords.lon}
              </p>
            </div>
            <button
              type="button"
              onClick={useBrowserGps}
              disabled={gpsLocating}
              className={`group inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold shadow-sm transition-all duration-200 active:scale-95 ${
                gpsLocked
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                  : "border-sky-500/35 bg-gradient-to-r from-sky-500/15 to-indigo-500/15 text-sky-700 hover:border-sky-400 hover:from-sky-500/25 hover:to-indigo-500/25 dark:text-sky-300"
              }`}
            >
              {gpsLocating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
              ) : (
                <Compass className="h-3.5 w-3.5 text-sky-500 transition-transform duration-300 group-hover:rotate-45" />
              )}
              {gpsLocating ? "Locating GPS..." : gpsLocked ? "GPS Exact Lock" : "Use GPS"}
            </button>
          </div>
          <IndiaWeatherMap
            events={[]}
            cartoApiKey={cartoApiKey}
            darkMode={darkMode}
            heightClass="h-[360px]"
            pickerMode={true}
            pickedCoords={coords}
            pickedAccuracy={gpsAccuracy}
            pickerFocusTrigger={mapFocusTrigger}
            pickerLabel={gpsLocked ? "You (Exact GPS)" : "Citizen Pin"}
            onPickCoords={(lat, lon) => {
              setGpsAccuracy(null);
              setGpsLocked(false);
              syncFromCoordinates(lat, lon);
            }}
          />
          <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Click map or tap Use GPS to zoom right to exact coordinates.</span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-sky-600 dark:text-sky-400">
              <Radio className="h-3 w-3 animate-pulse" /> {selectedCity}
            </span>
          </div>
        </div>

        {resultEvent && (
          <div className="mp-dropdown-pop relative overflow-hidden rounded-2xl border border-emerald-500/35 bg-white/95 p-5 shadow-md backdrop-blur-md dark:bg-slate-900/95">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-emerald-400 via-sky-500 to-indigo-500" />
            <div className="mb-2 flex items-center justify-between">
              <span className="font-mono text-xs text-slate-400">{resultEvent.id}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                  STATUS_META[resultEvent.verification_status].badgeClass
                }`}
              >
                {STATUS_META[resultEvent.verification_status].label}
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              ML Pipeline Result: {resultEvent.event_category}
            </h3>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <span
                className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                  CATEGORY_META[resultEvent.event_category].bgClass
                } ${CATEGORY_META[resultEvent.event_category].textClass}`}
              >
                ML Conf: {Math.round(resultEvent.ml_confidence * 100)}%
              </span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono font-semibold dark:bg-slate-800">
                Credibility: {resultEvent.credibility_score}%
              </span>
            </div>
            <ul className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-300">
              {resultEvent.fake_risk_reasons.map((r, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  {resultEvent.verification_status === "flagged" ? (
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  )}
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};
