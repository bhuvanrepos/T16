import React, { useMemo, useState } from "react";
import { CheckCircle2, Compass, ImagePlus, MapPin, Send, ShieldAlert, Sparkles } from "lucide-react";
import { api } from "../api";
import { CATEGORY_META, STATUS_META } from "../constants";
import type { CityInfo, WeatherEvent } from "../types";
import { IndiaWeatherMap } from "./IndiaWeatherMap";

interface CitizenPortalViewProps {
  statesCatalog: Record<string, CityInfo[]>;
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

export const CitizenPortalView: React.FC<CitizenPortalViewProps> = ({
  statesCatalog,
  darkMode,
  onReportCreated,
}) => {
  const stateNames = useMemo(() => Object.keys(statesCatalog).sort(), [statesCatalog]);

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [selectedState, setSelectedState] = useState("Maharashtra");
  const [selectedCity, setSelectedCity] = useState("Mumbai");
  const [coords, setCoords] = useState<{ lat: number; lon: number }>({ lat: 19.076, lon: 72.8777 });
  const [hashtags, setHashtags] = useState("#IMD #MumbaiRains");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultEvent, setResultEvent] = useState<WeatherEvent | null>(null);

  const cityList = useMemo(() => statesCatalog[selectedState] || [], [statesCatalog, selectedState]);

  const handleStateChange = (newState: string) => {
    setSelectedState(newState);
    const first = (statesCatalog[newState] || [])[0];
    if (first) {
      setSelectedCity(first.city);
      setCoords({ lat: first.lat, lon: first.lon });
    }
  };

  const handleCityChange = (newCity: string) => {
    setSelectedCity(newCity);
    const found = cityList.find((c) => c.city === newCity);
    if (found) {
      setCoords({ lat: found.lat, lon: found.lon });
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
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: Number(pos.coords.latitude.toFixed(5)),
          lon: Number(pos.coords.longitude.toFixed(5)),
        });
      },
      () => {
        setError("Could not acquire browser GPS; click directly on the India map to pin coordinates.");
      }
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

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Submission Form */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 lg:col-span-7">
        <div className="mb-5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
            <Sparkles className="h-3.5 w-3.5" /> Crowdsourced Weather Intelligence
          </span>
          <h1 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
            Submit Citizen Weather Report
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Every submission is automatically categorized by ML, checked for duplicates, and cross-verified against live meteorological telemetry.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Headline / Observation Title *
              </label>
              <input
                required
                minLength={4}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Heavy waterlogging near Dadar Station"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Reporter Name / Handle
              </label>
              <input
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
                placeholder="e.g., Priya Sharma"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Detailed Field Observation *
            </label>
            <textarea
              required
              minLength={10}
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Describe rainfall intensity, visibility, wind speed, waterlogging depth, or heatwave conditions..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                State / UT
              </label>
              <select
                value={selectedState}
                onChange={(e) => handleStateChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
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
                City / Station
              </label>
              <select
                value={selectedCity}
                onChange={(e) => handleCityChange(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
              >
                {cityList.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Hashtags */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Weather Hashtags
            </label>
            <input
              value={hashtags}
              onChange={(e) => setHashtags(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SUGGESTED_TAGS.map((tag) => (
                <button
                  type="button"
                  key={tag}
                  onClick={() => toggleTag(tag)}
                  className="rounded-md border border-slate-200 px-2 py-0.5 font-mono text-[11px] text-slate-600 hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:text-slate-300"
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {/* Photo/Video Upload */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Attach Photo or Video Evidence (Optional, max 15 MB)
            </label>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-4 text-xs font-medium text-slate-600 transition hover:border-sky-500 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-300">
              <ImagePlus className="h-4 w-4 text-sky-500" />
              <span>{mediaFile ? mediaFile.name : "Choose image (PNG/JPG/WEBP) or video (MP4/WEBM)"}</span>
              <input
                type="file"
                accept="image/*,video/mp4,video/webm"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {mediaPreview && (
              <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                {mediaFile?.type.startsWith("video/") ? (
                  <video src={mediaPreview} controls className="max-h-48 w-full object-contain" />
                ) : (
                  <img src={mediaPreview} alt="Upload preview" className="max-h-48 w-full object-cover" />
                )}
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {submitting ? "Running ML Verification & Submitting..." : "Submit & Run ML Verification"}
          </button>
        </form>
      </div>

      {/* GPS Picker Map + Instant ML Verification Result */}
      <div className="space-y-4 lg:col-span-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <MapPin className="h-4 w-4 text-sky-500" /> Pin GPS Coordinates
              </h2>
              <p className="font-mono text-[11px] text-slate-500">
                Lat: {coords.lat} &bull; Lon: {coords.lon}
              </p>
            </div>
            <button
              type="button"
              onClick={useBrowserGps}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Compass className="h-3.5 w-3.5 text-sky-500" /> Use GPS
            </button>
          </div>
          <IndiaWeatherMap
            events={[]}
            darkMode={darkMode}
            heightClass="h-[320px]"
            pickerMode={true}
            pickedCoords={coords}
            onPickCoords={(lat, lon) => setCoords({ lat, lon })}
          />
          <p className="mt-2 text-[11px] text-slate-500">
            Click anywhere on the map to adjust exact event GPS coordinates.
          </p>
        </div>

        {resultEvent && (
          <div className="rounded-2xl border border-emerald-500/30 bg-white p-5 shadow-sm dark:bg-slate-900">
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
