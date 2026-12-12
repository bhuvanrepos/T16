import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  ExternalLink,
  Flame,
  Globe2,
  HeartPulse,
  LifeBuoy,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Skull,
  Users,
  X,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { api } from "../api";
import { CATEGORY_META, SEVERITY_CLASSES } from "../constants";
import type {
  CityInfo,
  EventCategory,
  HistoricalEvent,
  HistoricalResponse,
  SeasonId,
  WeatherEvent,
} from "../types";
import { IndiaWeatherMap } from "./IndiaWeatherMap";

interface SeasonalHistoryViewProps {
  statesCatalog: Record<string, CityInfo[]>;
  cartoApiKey?: string;
  darkMode: boolean;
}

const REGIONS = ["All", "North", "South", "East", "Northeast", "West", "Central", "Islands"];
const CATEGORIES: EventCategory[] = [
  "Rainfall",
  "Thunderstorms",
  "Flooding",
  "Heatwaves",
  "Fog",
  "Dust Storms",
  "Strong Winds",
];

export const SeasonalHistoryView: React.FC<SeasonalHistoryViewProps> = ({
  statesCatalog,
  cartoApiKey,
  darkMode,
}) => {
  const [season, setSeason] = useState<SeasonId>("All");
  const [region, setRegion] = useState<string>("All");
  const [stateFilter, setStateFilter] = useState<string>("");
  const [category, setCategory] = useState<string>("");
  const [recordKind, setRecordKind] = useState<string>("");
  const [data, setData] = useState<HistoricalResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<HistoricalEvent | null>(null);

  const stateNames = useMemo(() => Object.keys(statesCatalog).sort(), [statesCatalog]);

  const loadHistorical = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getHistorical({
        season,
        region,
        state: stateFilter,
        category,
        record_kind: recordKind,
        limit: 1000,
      });
      setData(res);
    } catch {
      // keep existing state on transient error
    } finally {
      setLoading(false);
    }
  }, [season, region, stateFilter, category, recordKind]);

  useEffect(() => {
    loadHistorical();
  }, [loadHistorical]);

  const handleSyncArchive = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await api.syncHistorical();
      const r = res.results as {
        archive?: { saved?: number; window?: string };
        impact?: { saved?: number };
      };
      setSyncNotice(
        `1-Year Historical Sync complete: ${r.archive?.saved ?? 0} extreme weather archive days (${
          r.archive?.window ?? "365d"
        }) + ${r.impact?.saved ?? 0} UN/NASA/News disaster impact records.`
      );
      await loadHistorical();
    } catch (err) {
      setSyncNotice(`Sync failed: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setSyncing(false);
    }
  };

  // Map HistoricalEvent[] to WeatherEvent[] shape with significance figure badge
  const mapEvents: WeatherEvent[] = useMemo(() => {
    if (!data) return [];
    return data.items.map((h) => {
      let badge: string = h.severity;
      if (h.deaths_reported > 0) {
        badge = `${h.deaths_reported} dead`;
      } else if (h.affected_reported > 0) {
        badge =
          h.affected_reported >= 1000
            ? `${(h.affected_reported / 1000).toFixed(1)}k aff`
            : `${h.affected_reported} aff`;
      } else if (h.event_category === "Heatwaves" && h.peak_temp_c !== null) {
        badge = `${h.peak_temp_c}°C`;
      } else if ((h.event_category === "Rainfall" || h.event_category === "Flooding") && h.rain_mm !== null && h.rain_mm > 0) {
        badge = `${h.rain_mm}mm`;
      } else if (h.event_category === "Strong Winds" && h.wind_kmh !== null && h.wind_kmh > 0) {
        badge = `${h.wind_kmh}km/h`;
      } else if (h.event_category === "Fog" && h.min_temp_c !== null) {
        badge = `${h.min_temp_c}°C`;
      } else if (h.event_category === "Dust Storms" && h.wind_kmh !== null) {
        badge = `${h.wind_kmh}km/h`;
      } else if (h.peak_temp_c !== null) {
        badge = `${h.peak_temp_c}°C`;
      } else if (h.source_name === "NASA EONET") {
        badge = h.event_date.slice(5);
      }

      return {
        id: h.id,
        source_type: h.record_kind === "disaster_impact" ? "rss_news" : "public_dataset",
        source_handle: h.source_name,
        source_trust_score: 90,
        title: h.title,
        content: h.summary,
        hashtags: [`#${h.season.replace("-", "")}`, "#IMD"],
        event_category: h.event_category,
        ml_confidence: 0.95,
        ml_keywords: [],
        city: h.city,
        state: h.state,
        region: h.region,
        latitude: h.latitude,
        longitude: h.longitude,
        event_timestamp: `${h.event_date}T12:00:00+05:30`,
        ingested_at: h.event_date,
        media_type: "none",
        media_url: null,
        verification_status: "verified",
        credibility_score: 92,
        fake_risk_reasons: [h.damage_summary],
        duplicate_of_id: null,
        similarity_score: 0,
        severity: h.severity,
        telemetry_snapshot: {
          temperature_c: h.peak_temp_c ?? undefined,
          precipitation_mm: h.rain_mm ?? undefined,
          wind_speed_kmh: h.wind_kmh ?? undefined,
        },
        admin_notes: null,
        marker_badge: badge,
      };
    });
  }, [data]);

  const activeSeasonDefs = useMemo(() => {
    const defs = data?.precautions || [];
    if (season === "All") return defs;
    return defs.filter((d) => d.id === season);
  }, [data, season]);

  const axisColor = darkMode ? "#94a3b8" : "#64748b";
  const gridColor = darkMode ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)";

  return (
    <div className="space-y-6">
      {/* Top Season & Historical Control Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-300">
              <Calendar className="h-3 w-3" /> 1-YEAR HISTORICAL ARCHIVE &amp; IMPACT LEDGER
            </span>
            <span className="font-mono text-xs text-slate-400">
              Open-Meteo 365d + UN ReliefWeb + NASA EONET + News
            </span>
          </div>
          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Seasonal National Disasters, Losses &amp; Precautions Atlas
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select Season"
            value={season}
            onChange={(e) => setSeason(e.target.value as SeasonId)}
            className="rounded-xl border border-indigo-500/40 bg-indigo-50/70 px-3.5 py-2 text-xs font-bold text-indigo-900 focus:border-indigo-500 focus:outline-none dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200"
          >
            <option value="All">All Seasons (Full 1-Year History)</option>
            <option value="Summer">Summer / Pre-Monsoon (Mar – May)</option>
            <option value="Monsoon">Southwest Monsoon (Jun – Sep)</option>
            <option value="Post-Monsoon">Post-Monsoon &amp; Cyclones (Oct – Nov)</option>
            <option value="Winter">Winter (Dec – Feb)</option>
          </select>

          <button
            onClick={handleSyncArchive}
            disabled={syncing}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing 1-Year Archive..." : "Sync 1-Year Archive"}
          </button>
        </div>
      </div>

      {syncNotice && (
        <div className="flex items-center justify-between rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2.5 text-xs font-medium text-indigo-800 dark:text-indigo-200">
          <span>{syncNotice}</span>
          <button onClick={() => setSyncNotice(null)} className="ml-3 opacity-70 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Strip (Losses, Fatalities, Impact, Peaks) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard
          label="1-Year Extreme Episodes"
          value={data?.kpis.total_records ?? 0}
          icon={<Flame className="h-4 w-4 text-orange-500" />}
          sub={season === "All" ? "Across all 4 IMD seasons" : `Season: ${season}`}
        />
        <StatCard
          label="Reported Fatalities"
          value={data?.kpis.total_deaths ?? 0}
          icon={<Skull className="h-4 w-4 text-rose-500" />}
          sub="From UN / News bulletins"
        />
        <StatCard
          label="Evacuated / Affected"
          value={(data?.kpis.total_affected ?? 0).toLocaleString("en-IN")}
          icon={<Users className="h-4 w-4 text-amber-500" />}
          sub="Documented displacement"
        />
        <StatCard
          label="States / UTs Impacted"
          value={data?.kpis.states_affected ?? 0}
          icon={<Globe2 className="h-4 w-4 text-sky-500" />}
          sub="Historical coverage"
        />
        <StatCard
          label="Peak Archive Extremes"
          value={
            data?.kpis.max_temp != null
              ? `${data.kpis.max_temp}°C`
              : data?.kpis.max_rain != null
              ? `${data.kpis.max_rain} mm`
              : "—"
          }
          icon={<AlertTriangle className="h-4 w-4 text-rose-500" />}
          sub={`Max Rain ${data?.kpis.max_rain ?? "—"}mm · Wind ${data?.kpis.max_wind ?? "—"}km/h`}
        />
      </div>

      {/* Filters Row */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/75">
        <select
          aria-label="Filter by region"
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
        >
          {REGIONS.map((r) => (
            <option key={r} value={r}>
              {r === "All" ? "All Regions (India)" : `${r} Region`}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by state"
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All States / UTs</option>
          {stateNames.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by disaster category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All Disaster Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by data type"
          value={recordKind}
          onChange={(e) => setRecordKind(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All Sources (Archive + Loss Reports)</option>
          <option value="disaster_impact">Damage, Deaths &amp; Loss Bulletins Only</option>
          <option value="archive_weather">Open-Meteo 365-Day Extreme Archive</option>
        </select>

        {(season !== "All" || region !== "All" || stateFilter || category || recordKind) && (
          <button
            onClick={() => {
              setSeason("All");
              setRegion("All");
              setStateFilter("");
              setCategory("");
              setRecordKind("");
            }}
            className="ml-auto inline-flex items-center gap-1 rounded-lg bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-300"
          >
            <X className="h-3.5 w-3.5" /> Reset
          </button>
        )}
      </div>

      {/* Same Layout as Page 1: Interactive India Map + Historical Damage/Deaths Feed */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Historical Seasonal Disaster Map ({season === "All" ? "Full Year" : season})
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Click any marker for dates, losses &amp; meteorological extremes
            </span>
          </div>
          <IndiaWeatherMap
            events={mapEvents}
            telemetry={[]}
            cartoApiKey={cartoApiKey}
            darkMode={darkMode}
            heightClass="h-[540px]"
            enableWeatherEffects={true}
            sideControls={true}
            selectedCategory={category}
            onCategoryFilterChange={(cat) => setCategory(cat)}
            onSelectEvent={(ev) => {
              const found = data?.items.find((x) => x.id === ev.id) || null;
              setSelectedItem(found);
            }}
          />
        </div>

        <div className="flex flex-col xl:col-span-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Damage, Deaths &amp; Seasonal Disaster Ledger
            </h2>
            {loading && <span className="text-xs text-indigo-600">Loading...</span>}
          </div>
          <div className="h-[540px] space-y-2.5 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
            {!data || data.items.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center text-sm text-slate-500">
                <AlertTriangle className="mb-2 h-8 w-8 text-slate-400" />
                No historical records match these filters. Try syncing the 1-year archive or resetting filters.
              </div>
            ) : (
              data.items.map((item) => {
                const catMeta = CATEGORY_META[item.event_category];
                const isSelected = selectedItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setSelectedItem(item)}
                    className={`w-full rounded-xl border p-3 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${
                      isSelected
                        ? "border-indigo-500/60 bg-indigo-50/70 shadow-sm shadow-indigo-500/15 dark:border-indigo-400/60 dark:bg-indigo-950/40"
                        : "border-slate-200/80 bg-slate-50/70 hover:border-indigo-500/40 hover:bg-white dark:border-slate-800 dark:bg-slate-950/60 dark:hover:bg-slate-900"
                    }`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${catMeta.bgClass} ${catMeta.textClass} ${catMeta.borderClass}`}
                        >
                          {item.event_category}
                        </span>
                        <span className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                          {item.season}
                        </span>
                      </div>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${SEVERITY_CLASSES[item.severity] || ""}`}>
                        {item.severity}
                      </span>
                    </div>

                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{item.title}</div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-slate-600 dark:text-slate-400">
                      {item.summary}
                    </p>

                    {(item.deaths_reported > 0 || item.affected_reported > 0 || item.damage_summary) && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        {item.deaths_reported > 0 && (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-700 dark:text-rose-300">
                            <Skull className="h-3 w-3" /> {item.deaths_reported} deaths
                          </span>
                        )}
                        {item.affected_reported > 0 && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            <Users className="h-3 w-3" /> {item.affected_reported.toLocaleString("en-IN")} evacuated/affected
                          </span>
                        )}
                        {item.damage_summary && (
                          <span className="truncate text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            {item.damage_summary}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <MapPin className="h-3 w-3 text-indigo-500" />
                        {item.city}, {item.state} ({item.region})
                      </span>
                      <span className="font-mono">
                        {item.event_date} &bull; {item.source_name}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Regional Disaster Impact Matrix — Check which region is affected by what */}
      {data && data.by_region && data.by_region.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Region-Wise Disaster Breakdown ({season === "All" ? "All Seasons" : season})
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any region card to filter the map and inspect its active weather animations and losses
              </p>
            </div>
            {region !== "All" && (
              <button
                onClick={() => setRegion("All")}
                className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
              >
                Show All Regions
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {data.by_region.map((reg) => {
              const isSelected = region === reg.region;
              return (
                <button
                  key={reg.region}
                  onClick={() => setRegion(isSelected ? "All" : reg.region)}
                  className={`rounded-xl border p-3 text-left transition ${
                    isSelected
                      ? "border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500"
                      : "border-slate-200/80 bg-slate-50/70 hover:border-indigo-400 dark:border-slate-800 dark:bg-slate-950/60"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                      {reg.region} India
                    </span>
                    <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
                      {reg.total} episodes
                    </span>
                  </div>

                  {(reg.deaths > 0 || reg.affected > 0) && (
                    <div className="mt-1 flex flex-wrap gap-2 font-mono text-[10px]">
                      {reg.deaths > 0 && (
                        <span className="font-bold text-rose-600 dark:text-rose-400">
                          {reg.deaths} deaths
                        </span>
                      )}
                      {reg.affected > 0 && (
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                          {reg.affected.toLocaleString("en-IN")} aff.
                        </span>
                      )}
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap gap-1">
                    {reg.categories.map((c) => {
                      const meta = CATEGORY_META[c.category];
                      return (
                        <span
                          key={c.category}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.bgClass} ${meta.textClass} ${meta.borderClass}`}
                        >
                          {c.category}: {c.count}
                        </span>
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Season-Specific Precautions & Rescue Preparedness Playbook */}
      <div className="space-y-3 rounded-2xl border border-emerald-500/25 bg-white p-5 shadow-sm dark:border-emerald-500/20 dark:bg-slate-900/80">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <ShieldCheck className="h-5 w-5 text-emerald-500" />
              Seasonal Precautions &amp; Rescue Preparedness Guide
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatically adapts to your selected season so citizens and rescue teams know how to stay safe next time.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {activeSeasonDefs.map((sDef) => (
            <div
              key={sDef.id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{sDef.label}</h3>
                <div className="flex flex-wrap gap-1">
                  {sDef.typical_hazards.map((hz) => (
                    <span
                      key={hz}
                      className="rounded-full bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300"
                    >
                      {hz}
                    </span>
                  ))}
                </div>
              </div>
              <p className="mb-3 text-xs text-slate-600 dark:text-slate-400">{sDef.summary}</p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase text-sky-700 dark:text-sky-300">
                    <LifeBuoy className="h-3.5 w-3.5" /> Before Season
                  </div>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {sDef.precautions.before.map((tip, i) => (
                      <li key={i}>• {tip}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[11px] font-bold uppercase text-rose-700 dark:text-rose-300">
                    <HeartPulse className="h-3.5 w-3.5" /> During Disaster
                  </div>
                  <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300">
                    {sDef.precautions.during.map((tip, i) => (
                      <li key={i}>• {tip}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300">
                {sDef.precautions.rescue_and_helplines.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 12-Month Seasonal Intensity Chart + Highest-Load Rescue Hubs */}
      {data && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75 lg:col-span-2">
            <h3 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">
              12-Month Seasonal Disaster Distribution
            </h3>
            <p className="mb-3 text-xs text-slate-500">Monthly extreme weather &amp; disaster episode count across India</p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.monthly_timeline} margin={{ top: 6, right: 10, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="month" tick={{ fill: axisColor, fontSize: 11 }} />
                  <YAxis tick={{ fill: axisColor, fontSize: 11 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: darkMode ? "#0f172a" : "#ffffff",
                      borderColor: darkMode ? "#1e293b" : "#e2e8f0",
                      borderRadius: "10px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="events" name="Extreme Episodes" fill="#6366f1" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/75">
            <h3 className="mb-1 text-sm font-semibold text-slate-900 dark:text-white">
              Highest-Load Rescue Stations
            </h3>
            <p className="mb-3 text-xs text-slate-500">Stations needing peak preparedness in this season</p>
            <div className="space-y-2">
              {data.top_rescue_stations.map((st, idx) => (
                <div
                  key={`${st.city}-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div>
                    <div className="font-bold text-slate-800 dark:text-slate-100">{st.city}</div>
                    <div className="text-[10px] text-slate-500">{st.state}</div>
                  </div>
                  <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                    {st.episodes} events
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Historical Detail Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">{selectedItem.id}</span>
                  <span className="rounded-full bg-indigo-500/12 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                    {selectedItem.season}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SEVERITY_CLASSES[selectedItem.severity] || ""}`}>
                    {selectedItem.severity}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">{selectedItem.title}</h2>
              </div>
              <button onClick={() => setSelectedItem(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{selectedItem.summary}</p>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-slate-400">Location</div>
                <div className="mt-1 font-bold">{selectedItem.city}, {selectedItem.state}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-slate-400">Date</div>
                <div className="mt-1 font-mono font-bold">{selectedItem.event_date}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-slate-400">Reported Fatalities</div>
                <div className="mt-1 font-mono font-bold text-rose-600">{selectedItem.deaths_reported}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                <div className="text-slate-400">Evacuated / Affected</div>
                <div className="mt-1 font-mono font-bold text-amber-600">
                  {selectedItem.affected_reported.toLocaleString("en-IN")}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 sm:col-span-2">
                <div className="text-slate-400">Observed Extremes / Damage</div>
                <div className="mt-1 font-semibold">{selectedItem.damage_summary || "Recorded meteorological event"}</div>
              </div>
            </div>

            {selectedItem.source_url && (
              <a
                href={selectedItem.source_url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <ExternalLink className="h-3.5 w-3.5" /> View Original Source ({selectedItem.source_name})
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const StatCard: React.FC<{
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
