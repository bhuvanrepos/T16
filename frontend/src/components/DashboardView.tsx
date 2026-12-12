import React, { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Filter,
  Globe2,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { api } from "../api";
import { CATEGORY_META, SEVERITY_CLASSES, SOURCE_LABELS, STATUS_META, formatIst } from "../constants";
import type {
  AnalyticsResponse,
  CityInfo,
  CityTelemetry,
  EventCategory,
  FilterState,
  SourceType,
  WeatherEvent,
} from "../types";
import { AnalyticsCharts } from "./AnalyticsCharts";
import { IndiaWeatherMap } from "./IndiaWeatherMap";

interface DashboardViewProps {
  events: WeatherEvent[];
  totalEvents: number;
  analytics: AnalyticsResponse | null;
  statesCatalog: Record<string, CityInfo[]>;
  telemetry: CityTelemetry[];
  cartoApiKey?: string;
  filters: FilterState;
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>;
  darkMode: boolean;
  loading: boolean;
  sseConnected: boolean;
  onRefresh: () => Promise<void>;
  onSelectEvent: (ev: WeatherEvent) => void;
}

const ALL_CATEGORIES: EventCategory[] = [
  "Rainfall",
  "Thunderstorms",
  "Flooding",
  "Heatwaves",
  "Fog",
  "Dust Storms",
  "Strong Winds",
];

export const DashboardView: React.FC<DashboardViewProps> = ({
  events,
  totalEvents,
  analytics,
  statesCatalog,
  telemetry,
  cartoApiKey,
  filters,
  setFilters,
  darkMode,
  loading,
  sseConnected,
  onRefresh,
  onSelectEvent,
}) => {
  const [syncing, setSyncing] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);

  const stateNames = useMemo(() => Object.keys(statesCatalog).sort(), [statesCatalog]);
  const cityOptions = useMemo(() => {
    if (!filters.state) {
      return Object.values(statesCatalog)
        .flat()
        .map((c) => c.city)
        .sort();
    }
    return (statesCatalog[filters.state] || []).map((c) => c.city).sort();
  }, [statesCatalog, filters.state]);

  const applyDatePreset = (days: number | null) => {
    if (days === null) {
      setFilters((f) => ({ ...f, date_from: "", date_to: "" }));
      return;
    }
    const now = new Date();
    const from = new Date(now.getTime() - days * 86400 * 1000);
    setFilters((f) => ({
      ...f,
      date_from: from.toISOString().slice(0, 10),
      date_to: now.toISOString().slice(0, 10),
    }));
  };

  const resetFilters = () => {
    setFilters({
      date_from: "",
      date_to: "",
      category: "",
      state: "",
      city: "",
      status: "",
      source_type: "",
      hashtag: "",
      search: "",
    });
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setSyncBanner(null);
    try {
      const res = await api.syncLiveFeeds("all");
      const r = res.results as Record<string, { ingested?: number; telemetry_updated?: number }>;
      const om = r.open_meteo?.ingested ?? 0;
      const omStations = r.open_meteo?.telemetry_updated ?? 0;
      const gnr = r.google_news_imd?.ingested ?? 0;
      const mas = r.mastodon_imd?.ingested ?? 0;
      const gdc = r.gdacs_rss?.ingested ?? 0;
      setSyncBanner(
        `Live sync complete: ${omStations} State/UT stations updated · +${om} Open-Meteo records · +${gnr} IMD News · +${mas} #IMD Social · +${gdc} GDACS alerts.`
      );
      await onRefresh();
    } catch (err) {
      setSyncBanner(`Sync failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setSyncing(false);
    }
  };

  const kpis = analytics?.kpis;
  const hasActiveFilters = Object.values(filters).some((v) => v.trim() !== "");

  const stationByCity = useMemo(() => {
    const byCity = new Map<string, CityTelemetry>();
    for (const st of telemetry) {
      byCity.set(st.city, st);
    }
    return byCity;
  }, [telemetry]);

  const mapEvents = useMemo<WeatherEvent[]>(() => {
    return events.map((ev) => {
      if (ev.marker_badge) return ev;
      const snap = ev.telemetry_snapshot || {};
      const st = stationByCity.get(ev.city);
      const temp = snap.temperature_c ?? st?.temperature_c;
      const rain = snap.precipitation_mm ?? st?.precipitation_mm;
      const wind = snap.wind_speed_kmh ?? st?.wind_speed_kmh;

      let badge = "";
      if ((ev.event_category === "Rainfall" || ev.event_category === "Flooding") && rain !== undefined && rain > 0) {
        badge = `${rain.toFixed(1)}mm`;
      } else if ((ev.event_category === "Strong Winds" || ev.event_category === "Dust Storms") && wind !== undefined && wind > 0) {
        badge = `${Math.round(wind)}km/h`;
      } else if (ev.event_category === "Thunderstorms" && wind !== undefined && wind >= 25) {
        badge = `${Math.round(wind)}km/h`;
      } else if (ev.event_category === "Thunderstorms" && rain !== undefined && rain > 0) {
        badge = `${rain.toFixed(1)}mm`;
      } else if (temp !== undefined) {
        badge = `${temp.toFixed(1)}°C`;
      } else if (rain !== undefined && rain > 0) {
        badge = `${rain.toFixed(1)}mm`;
      } else if (wind !== undefined && wind > 0) {
        badge = `${Math.round(wind)}km/h`;
      } else {
        badge = `${ev.credibility_score}%`;
      }

      return {
        ...ev,
        marker_badge: badge,
      };
    });
  }, [events, stationByCity]);

  return (
    <div className="space-y-6">
      {/* Top Action & Pipeline Status Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                sseConnected
                  ? "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"
                  : "bg-amber-500/12 text-amber-700 dark:text-amber-300"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  sseConnected ? "animate-pulse bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {sseConnected ? "LIVE SSE STREAM ACTIVE" : "STREAM RECONNECTING"}
            </span>
            <span className="font-mono text-xs text-slate-400">
              Showing {events.length} of {totalEvents} records
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            National Weather Intelligence & Big Data Monitor
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSyncNow}
            disabled={syncing}
            className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Ingesting Live Feeds..." : "Sync Live Feeds"}
          </button>
          <a
            href={api.getExportUrl(filters, "csv")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> CSV
          </a>
          <a
            href={api.getExportUrl(filters, "json")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </a>
        </div>
      </div>

      {syncBanner && (
        <div className="flex items-center justify-between rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs font-medium text-sky-800 dark:text-sky-200">
          <span>{syncBanner}</span>
          <button onClick={() => setSyncBanner(null)} className="ml-3 opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <KpiCard
          label="Total Records"
          value={kpis?.total ?? totalEvents}
          icon={<Database className="h-4 w-4 text-sky-500" />}
          sub="Centralized SQLite WAL"
        />
        <KpiCard
          label="Verified Events"
          value={kpis?.verified ?? 0}
          icon={<CheckCircle2 className="h-4 w-4 text-emerald-500" />}
          sub="Telemetry & source trusted"
        />
        <KpiCard
          label="Flagged Fake"
          value={kpis?.flagged ?? 0}
          icon={<ShieldAlert className="h-4 w-4 text-rose-500" />}
          sub="Misinfo / hoax blocked"
        />
        <KpiCard
          label="Duplicates Caught"
          value={kpis?.duplicate ?? 0}
          icon={<Copy className="h-4 w-4 text-slate-500" />}
          sub="RapidFuzz clustered"
        />
        <KpiCard
          label="States / UTs Active"
          value={kpis?.states_covered ?? 0}
          icon={<Globe2 className="h-4 w-4 text-indigo-500" />}
          sub="Pan-India coverage"
        />
        <KpiCard
          label="Avg Trust / ML Conf"
          value={`${kpis?.avg_credibility ?? 0}%`}
          icon={<Sparkles className="h-4 w-4 text-amber-500" />}
          sub={`ML Conf: ${kpis?.avg_ml_confidence ?? 0}%`}
        />
      </div>

      {/* Multi-Facet Filter Bar */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Filter className="h-3.5 w-3.5" /> Multi-Facet Analytics Filters
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => applyDatePreset(1)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Last 24h
            </button>
            <button
              onClick={() => applyDatePreset(7)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Last 7d
            </button>
            <button
              onClick={() => applyDatePreset(null)}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              All Dates
            </button>
            {hasActiveFilters && (
              <button
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-500/20 dark:text-rose-300"
              >
                <X className="h-3 w-3" /> Reset
              </button>
            )}
          </div>
        </div>

        {/* Inputs Row */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-7">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search text, city, #IMD, handle..."
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <input
            type="date"
            aria-label="Date from"
            value={filters.date_from}
            onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />

          <input
            type="date"
            aria-label="Date to"
            value={filters.date_to}
            onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />

          <select
            aria-label="Filter by state"
            value={filters.state}
            onChange={(e) => setFilters((f) => ({ ...f, state: e.target.value, city: "" }))}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All States / UTs</option>
            {stateNames.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by city"
            value={filters.city}
            onChange={(e) => setFilters((f) => ({ ...f, city: e.target.value }))}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All Cities</option>
            {cityOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by verification status"
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">All Verification Statuses</option>
            <option value="verified">Verified</option>
            <option value="pending">Pending Review</option>
            <option value="flagged">Flagged / Misleading</option>
            <option value="duplicate">Duplicate</option>
          </select>
        </div>

        {/* Category & Source Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setFilters((f) => ({ ...f, category: "" }))}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                filters.category === ""
                  ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              All Events
            </button>
            {ALL_CATEGORIES.map((cat) => {
              const active = filters.category === cat;
              const meta = CATEGORY_META[cat];
              return (
                <button
                  key={cat}
                  onClick={() => setFilters((f) => ({ ...f, category: active ? "" : cat }))}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    active
                      ? `${meta.bgClass} ${meta.textClass} ${meta.borderClass} ring-1 ring-current`
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Filter by source"
              value={filters.source_type}
              onChange={(e) => setFilters((f) => ({ ...f, source_type: e.target.value }))}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              <option value="">All Sources</option>
              {Object.entries(SOURCE_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
            <button
              onClick={() => setFilters((f) => ({ ...f, hashtag: f.hashtag === "#IMD" ? "" : "#IMD" }))}
              className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold transition ${
                filters.hashtag === "#IMD"
                  ? "border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              }`}
            >
              #IMD Only
            </button>
          </div>
        </div>
      </div>

      {/* Geospatial Map + Live Event Stream */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              India Geospatial Weather & Live Radar Map
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              RainViewer Radar · {telemetry.length} Rescue &amp; Met Stations · Live Weather FX
            </span>
          </div>
          <IndiaWeatherMap
            events={mapEvents}
            telemetry={telemetry}
            cartoApiKey={cartoApiKey}
            darkMode={darkMode}
            heightClass="h-[540px]"
            enableWeatherEffects={true}
            sideControls={true}
            defaultStationsVisible={false}
            defaultRadarVisible={true}
            selectedCategory={filters.category}
            onCategoryFilterChange={(cat) =>
              setFilters((f) => ({ ...f, category: cat as EventCategory | "" }))
            }
            onSelectEvent={onSelectEvent}
          />
        </div>

        <div className="flex flex-col xl:col-span-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Real-Time Event Intelligence Feed
            </h2>
            {loading && <span className="text-xs text-sky-600">Updating...</span>}
          </div>
          <div className="h-[540px] space-y-2.5 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
            {events.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-sm text-slate-500">
                <AlertTriangle className="mb-2 h-8 w-8 text-slate-400" />
                No weather events match the active filters.
              </div>
            ) : (
              events.map((ev) => {
                const catMeta = CATEGORY_META[ev.event_category];
                const stMeta = STATUS_META[ev.verification_status];
                return (
                  <button
                    key={ev.id}
                    onClick={() => onSelectEvent(ev)}
                    className="w-full rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-left transition hover:border-sky-500/40 hover:bg-white dark:border-slate-800 dark:bg-slate-950/60 dark:hover:border-sky-500/40 dark:hover:bg-slate-900"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${catMeta.bgClass} ${catMeta.textClass} ${catMeta.borderClass}`}
                        >
                          {ev.event_category}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${stMeta.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${stMeta.dotClass}`} />
                          {stMeta.label}
                        </span>
                      </div>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${SEVERITY_CLASSES[ev.severity] || ""}`}>
                        {ev.severity}
                      </span>
                    </div>

                    <div className="flex gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                          {ev.title}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">
                          {ev.content}
                        </p>
                      </div>
                      {ev.media_url && ev.media_type === "image" && (
                        <img
                          src={ev.media_url}
                          alt={ev.title}
                          className="h-14 w-20 shrink-0 rounded-lg border border-slate-200 object-cover dark:border-slate-700"
                        />
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <MapPin className="h-3 w-3 text-sky-500" />
                        {ev.city}, {ev.state}
                      </span>
                      <span className="font-mono">
                        Trust {ev.credibility_score}% &bull; {SOURCE_LABELS[ev.source_type as SourceType]} &bull;{" "}
                        {formatIst(ev.event_timestamp)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* All-India Live Open-Meteo Telemetry & Rescue Station Strip */}
      {telemetry.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Live Rescue &amp; Weather Stations ({telemetry.length} Active Across 36 States/UTs)
            </h3>
            <span className="text-xs text-slate-400">Click any state card to filter dashboard</span>
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1.5">
            {telemetry.map((st) => {
              const selected = filters.state === st.state;
              return (
                <button
                  key={st.city}
                  onClick={() =>
                    setFilters((f) => ({
                      ...f,
                      state: selected ? "" : st.state,
                      city: "",
                    }))
                  }
                  className={`min-w-[165px] shrink-0 rounded-xl border p-2.5 text-left transition ${
                    selected
                      ? "border-sky-500 bg-sky-500/10"
                      : "border-slate-200/80 bg-slate-50/70 hover:border-sky-400 dark:border-slate-800 dark:bg-slate-950/60"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {st.city}
                    </span>
                    <span className="font-mono text-xs font-extrabold text-sky-600 dark:text-sky-400">
                      {st.temperature_c ?? "—"}°C
                    </span>
                  </div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {st.state}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    <span>Rain {st.precipitation_mm ?? 0}mm</span>
                    <span>Wind {st.wind_speed_kmh ?? 0}km/h</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Analytics Charts */}
      {analytics && <AnalyticsCharts analytics={analytics} darkMode={darkMode} />}

      {/* Active Data Ingestion Connectors & Trending Hashtags */}
      {analytics && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70 lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Activity className="h-4 w-4 text-emerald-500" /> Multi-Source Ingestion Pipelines
              </h3>
              <span className="text-xs text-slate-400">100% Free & Open-Source Connectors</span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {analytics.connectors.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-100">{c.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        c.status === "active"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-slate-500/15 text-slate-500"
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{c.description}</p>
                  <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-slate-400">
                    <span>Latency: {c.avg_latency_ms} ms</span>
                    <span>Last batch: +{c.last_run_count}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
            <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
              Tracked Hashtags & Alerts
            </h3>
            <div className="flex flex-wrap gap-2">
              {analytics.top_hashtags.map((h) => (
                <button
                  key={h.tag}
                  onClick={() =>
                    setFilters((f) => ({ ...f, hashtag: f.hashtag === h.tag ? "" : h.tag }))
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs transition ${
                    filters.hashtag === h.tag
                      ? "border-sky-500 bg-sky-500/15 text-sky-700 dark:text-sky-300"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-400 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                  }`}
                >
                  <span>{h.tag}</span>
                  <span className="rounded bg-slate-200/70 px-1 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                    {h.count}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const KpiCard: React.FC<{
  label: string;
  value: string | number;
  icon: React.ReactNode;
  sub: string;
}> = ({ label, value, icon, sub }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75">
    <div className="flex items-center justify-between">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </span>
      {icon}
    </div>
    <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white">{value}</div>
    <div className="mt-0.5 truncate text-[11px] text-slate-400">{sub}</div>
  </div>
);
