import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Eye,
  EyeOff,
  Globe2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { api, getAdminToken, setAdminToken } from "../api";
import { CATEGORY_META, SOURCE_LABELS, STATUS_META, formatIst } from "../constants";
import type { AuditLog, CityTelemetry, HistoricalEvent, SourceConnector, VerificationStatus, WeatherEvent } from "../types";
import { AdminGlobeBackdrop } from "./AdminGlobeBackdrop";
import { IndiaWeatherMap } from "./IndiaWeatherMap";

function mapHistoricalToWeatherEvents(items: HistoricalEvent[]): WeatherEvent[] {
  return items.map((h) => {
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
}

function enrichLiveEventsWithBadges(events: WeatherEvent[], telemetry: CityTelemetry[]): WeatherEvent[] {
  const stationByCity = new Map<string, CityTelemetry>();
  for (const st of telemetry) {
    stationByCity.set(st.city, st);
  }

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
}

interface AdminPanelViewProps {
  events: WeatherEvent[];
  onDataChanged: () => Promise<void>;
  onSelectEvent: (ev: WeatherEvent) => void;
}

const SAMPLE_IMPORT_JSON = JSON.stringify(
  [
    {
      title: "Kochi Harbor Squally Gale Observation",
      content: "Sustained 66 km/h coastal strong winds and heavy rain bands recorded near Kochi port #IMD #StrongWinds",
      city: "Kochi",
      state: "Kerala",
      source_type: "public_dataset",
      source_handle: "Kerala Port Met Dataset",
    },
    {
      title: "Nagpur Severe Heatwave Bulletin",
      content: "Maximum temperature touches 45.4C in Nagpur with hot loo winds across Vidarbha #IMD #Heatwave",
      city: "Nagpur",
      state: "Maharashtra",
      source_type: "public_dataset",
      source_handle: "Vidarbha AWS Archive",
    },
  ],
  null,
  2
);

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  events,
  onDataChanged,
  onSelectEvent,
}) => {
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyDemoValue = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => { });
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const [queueFilter, setQueueFilter] = useState<string>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [connectors, setConnectors] = useState<SourceConnector[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [importText, setImportText] = useState(SAMPLE_IMPORT_JSON);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);
  const [syncingFeeds, setSyncingFeeds] = useState(false);
  const [mapCategory, setMapCategory] = useState<string>("");
  const [mapScope, setMapScope] = useState<"queue" | "seasonal">("queue");
  const [adminSeason, setAdminSeason] = useState<string>("All");
  const [seasonalEvents, setSeasonalEvents] = useState<WeatherEvent[]>([]);
  const [telemetry, setTelemetry] = useState<CityTelemetry[]>([]);
  const [cartoApiKey, setCartoApiKey] = useState<string>("");
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    typeof document !== "undefined" ? document.documentElement.classList.contains("dark") : true
  );

  // Load 1-Year Seasonal India Map data (strictly isolated from live Analytics events)
  useEffect(() => {
    api
      .getHistorical({ season: adminSeason, region: "All", state: "", category: "", record_kind: "", limit: 1000 })
      .then((res) => setSeasonalEvents(mapHistoricalToWeatherEvents(res.items || [])))
      .catch(() => { });
  }, [adminSeason]);

  // Load 36-State Geo Telemetry + Carto config immediately for both Login & Admin Map views
  useEffect(() => {
    api
      .getGeoIndia()
      .then((geoRes) => {
        setTelemetry(geoRes.telemetry || []);
        if (geoRes.map_config?.carto_api_key) {
          setCartoApiKey(geoRes.map_config.carto_api_key);
        }
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const sync = () => setDarkMode(root.classList.contains("dark"));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  const loadAdminData = async () => {
    try {
      const [connRes, logRes, geoRes] = await Promise.all([
        api.adminConnectors(),
        api.adminAuditLogs(),
        api.getGeoIndia(),
      ]);
      setConnectors(connRes.connectors);
      setAuditLogs(logRes.logs);
      setTelemetry(geoRes.telemetry || []);
      if (geoRes.map_config?.carto_api_key) {
        setCartoApiKey(geoRes.map_config.carto_api_key);
      }
    } catch {
      // ignore transient errors
    }
  };

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }
    api
      .adminMe()
      .then((me) => {
        setAdminEmail(me.email);
        return loadAdminData();
      })
      .catch(() => {
        setAdminToken(null);
        setAdminEmail(null);
      })
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      const res = await api.adminLogin(email, password);
      setAdminToken(res.access_token);
      setAdminEmail(res.email);
      await loadAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = () => {
    setAdminToken(null);
    setAdminEmail(null);
  };

  const handleModerate = async (id: string, status: VerificationStatus) => {
    await api.adminModerateEvent(id, {
      verification_status: status,
      admin_notes: `Marked ${status} by ${adminEmail}`,
    });
    setAdminMessage(`Updated ${id} -> ${status}`);
    await Promise.all([onDataChanged(), loadAdminData()]);
  };

  const handleDelete = async (id: string) => {
    await api.adminDeleteEvent(id);
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    setAdminMessage(`Deleted record ${id}`);
    await Promise.all([onDataChanged(), loadAdminData()]);
  };

  const handleBulkModerate = async (status: VerificationStatus) => {
    if (selectedIds.length === 0) return;
    const res = await api.adminBulkModerate({
      event_ids: selectedIds,
      verification_status: status,
      admin_notes: `Bulk action by ${adminEmail}`,
    });
    setAdminMessage(`Bulk updated ${res.updated} records -> ${status}`);
    setSelectedIds([]);
    await Promise.all([onDataChanged(), loadAdminData()]);
  };

  const handleToggleConnector = async (conn: SourceConnector) => {
    const next = conn.status === "active" ? "paused" : "active";
    await api.adminToggleConnector(conn.id, next);
    await loadAdminData();
  };

  const handleSyncAllFeeds = async () => {
    setSyncingFeeds(true);
    try {
      await api.syncLiveFeeds("all");
      await Promise.all([onDataChanged(), loadAdminData()]);
      setAdminMessage("Triggered live sync across all active ingestion connectors.");
    } finally {
      setSyncingFeeds(false);
    }
  };

  const handleBulkImport = async () => {
    try {
      const parsed = JSON.parse(importText);
      const records = Array.isArray(parsed) ? parsed : parsed.records;
      if (!Array.isArray(records)) {
        throw new Error("JSON must be an array of event objects");
      }
      const res = await api.adminImportRecords(records);
      setAdminMessage(`Imported & ML-classified ${res.imported} records successfully.`);
      await Promise.all([onDataChanged(), loadAdminData()]);
    } catch (err) {
      setAdminMessage(`Import error: ${err instanceof Error ? err.message : "Invalid JSON"}`);
    }
  };

  const metrics = useMemo(() => {
    const total = events.length;
    const verified = events.filter((e) => e.verification_status === "verified").length;
    const pending = events.filter((e) => e.verification_status === "pending").length;
    const defended = events.filter(
      (e) => e.verification_status === "flagged" || e.verification_status === "duplicate"
    ).length;
    return {
      total,
      verified,
      pending,
      defended,
      verifiedPct: total > 0 ? Math.round((verified / total) * 100) : 0,
      pendingPct: total > 0 ? Math.round((pending / total) * 100) : 0,
      defendedPct: total > 0 ? Math.round((defended / total) * 100) : 0,
    };
  }, [events]);

  const liveEnrichedEvents = useMemo(
    () => enrichLiveEventsWithBadges(events, telemetry),
    [events, telemetry]
  );

  if (checkingAuth) {
    return (
      <div className="relative isolate flex min-h-[560px] items-center justify-center overflow-hidden bg-transparent p-8">
        <AdminGlobeBackdrop darkMode={darkMode} sphereScale={0.42} />
        <div className="relative z-10 rounded-2xl border border-sky-400/25 bg-white/70 px-6 py-4 text-sm font-medium text-slate-700 backdrop-blur-md dark:bg-slate-900/55 dark:text-sky-200">
          Verifying admin session...
        </div>
      </div>
    );
  }

  if (!adminEmail) {
    const publicLiveEvents = liveEnrichedEvents.filter((e) => e.verification_status !== "flagged");
    const loginSource = publicLiveEvents.length > 0 ? publicLiveEvents : liveEnrichedEvents;
    const loginMapEvents = mapCategory
      ? loginSource.filter((e) => e.event_category === mapCategory)
      : loginSource;

    return (
      <div className="relative isolate w-full bg-transparent">
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          {/* Left: Borderless Satellite 3D Earth + Clipped Satellite India Map with Live Analytics Data & Weather FX */}
          <div className="lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/20 text-sky-500 ring-1 ring-sky-400/30">
                  <Globe2 className="h-4 w-4 animate-pulse" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Live 3D Earth &amp; Real-Time India Analytics Map
                  </h2>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300/85">
                    Real-time satellite 3D globe &bull; Live telemetry badges, Weather FX &amp; {telemetry.length} stations
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 font-mono text-[10.5px] font-semibold text-emerald-700 backdrop-blur-md dark:text-emerald-300">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                {loginMapEvents.length} Live Alerts
              </span>
            </div>
            <IndiaWeatherMap
              events={loginMapEvents}
              telemetry={telemetry}
              cartoApiKey={cartoApiKey}
              darkMode={darkMode}
              heightClass="h-[560px]"
              enableWeatherEffects={true}
              sideControls={true}
              defaultBaseMode="satellite"
              defaultStationsVisible={false}
              globeBlend={true}
              selectedCategory={mapCategory}
              onCategoryFilterChange={(cat) => setMapCategory(cat)}
              onSelectEvent={onSelectEvent}
            />
          </div>

          {/* Right: Glassmorphic Admin Sign-In Container matching Concept Showcase */}
          <div className="mp-dropdown-pop relative mx-auto w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/85 bg-white/80 p-6 shadow-[0_24px_65px_-15px_rgba(14,165,233,0.28)] backdrop-blur-xl sm:p-7 lg:col-span-4 dark:border-sky-400/25 dark:bg-slate-900/60 dark:shadow-[0_24px_75px_-12px_rgba(14,165,233,0.34)]">
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-cyan-400 via-sky-500 to-indigo-500" />

            <div className="mb-5 flex items-center gap-3">
              <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500/20 to-indigo-500/20 text-sky-600 ring-1 ring-sky-400/40 dark:text-sky-300">
                <span
                  className="absolute -inset-1 animate-ping rounded-2xl bg-sky-400/20"
                  style={{ animationDuration: "2.8s" }}
                />
                <Lock className="relative h-5 w-5" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-300">
                  <Sparkles className="h-3 w-3 animate-pulse" /> IMD Command Center
                </div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">Admin Command Panel</h1>
                <p className="text-xs text-slate-500 dark:text-slate-300/85">
                  Moderation, Connectors &amp; Audit Console
                </p>
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Admin Email
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@mausampulse.in"
                    className="w-full rounded-xl border border-slate-200/90 bg-slate-50/85 py-2.5 pl-10 pr-3.5 text-sm transition focus:border-sky-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-400/25 dark:border-slate-700/80 dark:bg-slate-950/65 dark:text-white dark:focus:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-xl border border-slate-200/90 bg-slate-50/85 py-2.5 pl-10 pr-10 text-sm transition focus:border-sky-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-sky-400/25 dark:border-slate-700/80 dark:bg-slate-950/65 dark:text-white dark:focus:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    title={showPassword ? "Hide Password" : "Show Password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-slate-600 dark:hover:text-slate-200"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {authError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={signingIn}
                className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 py-2.5 text-sm font-bold text-white shadow-lg shadow-sky-500/25 transition-all duration-200 hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
              >
                <span>{signingIn ? "Signing In..." : "Sign In to Admin Console"}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </form>

            <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-xs dark:border-slate-700/60 dark:bg-slate-950/55">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                <KeyRound className="h-3.5 w-3.5 text-sky-500" />
                Evaluator Demo Account
              </div>
              <div className="mt-2 space-y-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                <div className="flex items-center justify-between rounded-lg bg-white/80 px-2.5 py-1 dark:bg-slate-900/70">
                  <span className="truncate">Email: admin@mausampulse.in</span>
                  <button
                    type="button"
                    onClick={() => copyDemoValue("email", "admin@mausampulse.in")}
                    title="Copy Email"
                    className="ml-2 text-slate-400 hover:text-sky-500"
                  >
                    {copiedKey === "email" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-white/80 px-2.5 py-1 dark:bg-slate-900/70">
                  <span className="truncate">Pass: IMD@Admin2026</span>
                  <button
                    type="button"
                    onClick={() => copyDemoValue("pass", "IMD@Admin2026")}
                    title="Copy Password"
                    className="ml-2 text-slate-400 hover:text-sky-500"
                  >
                    {copiedKey === "pass" ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEmail("admin@mausampulse.in");
                  setPassword("IMD@Admin2026");
                }}
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-500/35 bg-sky-500/10 py-1.5 text-[11px] font-semibold text-sky-700 transition hover:bg-sky-500/20 active:scale-95 dark:text-sky-300"
              >
                <Sparkles className="h-3 w-3" /> Fill Demo Credentials
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const queueEvents = events.filter((e) => (queueFilter === "all" ? true : e.verification_status === queueFilter));
  const queueMapEvents = liveEnrichedEvents.filter((e) =>
    queueFilter === "all" ? true : e.verification_status === queueFilter
  );
  // Strict isolation: Live Analytics shows only live queue events; Seasonal Archive shows only historical events
  const adminMapSourceEvents = mapScope === "seasonal" ? seasonalEvents : queueMapEvents;
  const adminMapEvents = mapCategory
    ? adminMapSourceEvents.filter((e) => e.event_category === mapCategory)
    : adminMapSourceEvents;
  const ringCircumference = 2 * Math.PI * 16;

  return (
    <div className="relative isolate w-full bg-transparent">
      <div className="relative z-10 space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/75 p-4 shadow-sm backdrop-blur-xl dark:border-sky-400/20 dark:bg-slate-900/60">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" /> Live National Moderation Deck
            </div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Admin Verification &amp; Pipeline Control Center
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Signed in as{" "}
              <span className="font-mono font-semibold text-sky-600 dark:text-sky-300">{adminEmail}</span>
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300/70 bg-white/60 px-3 py-2 text-xs font-semibold text-slate-700 backdrop-blur-sm transition hover:bg-white dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign Out
          </button>
        </div>

        {/* Live Telemetry Progress Rings */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-emerald-500/25 bg-white/80 p-4 shadow-lg backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 dark:border-emerald-400/25 dark:bg-slate-900/75 dark:shadow-[0_12px_36px_-12px_rgba(16,185,129,0.2)]">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300/90">
                  Verified Trust Rate
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {metrics.verified}
                </div>
                <div className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-300/80">
                  {metrics.verifiedPct}% authenticated
                </div>
              </div>
              <svg viewBox="0 0 40 40" className="h-12 w-12 -rotate-90">
                <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="3.5" />
                <circle
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - metrics.verifiedPct / 100)}
                  className="transition-all duration-700"
                />
              </svg>
            </div>
          </div>

          <div className="rounded-2xl border border-amber-500/25 bg-white/80 p-4 shadow-lg backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 dark:border-amber-400/25 dark:bg-slate-900/75 dark:shadow-[0_12px_36px_-12px_rgba(245,158,11,0.2)]">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300/90">
                  Pending Review
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {metrics.pending}
                </div>
                <div className="mt-0.5 text-[11px] text-amber-600 dark:text-amber-300/80">
                  {metrics.pendingPct}% awaiting sign-off
                </div>
              </div>
              <svg viewBox="0 0 40 40" className="h-12 w-12 -rotate-90">
                <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="3.5" />
                <circle
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - metrics.pendingPct / 100)}
                  className="transition-all duration-700"
                />
              </svg>
            </div>
          </div>

          <div className="rounded-2xl border border-indigo-500/25 bg-white/80 p-4 shadow-lg backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 dark:border-sky-400/25 dark:bg-slate-900/75 dark:shadow-[0_12px_36px_-12px_rgba(56,189,248,0.2)]">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700 dark:text-sky-300/90">
                  AI Anomaly Defense
                </div>
                <div className="mt-1 font-mono text-2xl font-bold text-slate-900 dark:text-white">
                  {metrics.defended}
                </div>
                <div className="mt-0.5 text-[11px] text-indigo-600 dark:text-sky-300/80">
                  {metrics.defendedPct}% flagged or deduped
                </div>
              </div>
              <svg viewBox="0 0 40 40" className="h-12 w-12 -rotate-90">
                <circle cx="20" cy="20" r="16" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="3.5" />
                <circle
                  cx="20"
                  cy="20"
                  r="16"
                  fill="none"
                  stroke="#6366f1"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringCircumference * (1 - metrics.defendedPct / 100)}
                  className="transition-all duration-700"
                />
              </svg>
            </div>
          </div>
        </div>

        {adminMessage && (
          <div className="mp-dropdown-pop flex items-center gap-2 rounded-xl border border-sky-500/35 bg-sky-500/15 px-4 py-2.5 text-xs font-medium text-sky-900 backdrop-blur-sm dark:text-sky-200">
            <Sparkles className="h-3.5 w-3.5 text-sky-500" />
            {adminMessage}
          </div>
        )}

        {/* Zoomable Borderless Satellite 3D Earth + Satellite India Map (matches Seasonal & History FX + Icons) */}
        <div className="bg-transparent">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-sky-500/15 text-sky-500 ring-1 ring-sky-400/30">
                <Globe2 className="h-4 w-4 animate-pulse" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  {mapScope === "seasonal"
                    ? "Interactive National Admin 3D Globe & Seasonal History Map"
                    : "Interactive National Admin 3D Globe & Live Analytics Map"}
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-300/80">
                  {mapScope === "seasonal"
                    ? `1-Year Historical & Seasonal Archive (${adminSeason === "All" ? "Full Year" : adminSeason}) • Strictly separated from live alerts.`
                    : "Real-time Analytics alerts & moderation queue • Zoom India, toggle stations & click any pin to inspect."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {mapScope === "seasonal" && (
                <select
                  aria-label="Filter admin seasonal history by season"
                  value={adminSeason}
                  onChange={(e) => setAdminSeason(e.target.value)}
                  className="rounded-xl border border-slate-300/70 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-slate-800 backdrop-blur-md focus:border-sky-500 focus:outline-none dark:border-sky-400/30 dark:bg-slate-900/80 dark:text-sky-100"
                >
                  <option value="All">All Seasons (Full Year)</option>
                  <option value="Summer">Summer</option>
                  <option value="Monsoon">Monsoon</option>
                  <option value="Post-Monsoon">Post-Monsoon</option>
                  <option value="Winter">Winter</option>
                </select>
              )}
              <div className="inline-flex rounded-xl border border-slate-300/60 bg-white/70 p-0.5 text-[11px] font-semibold backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-800/70">
                <button
                  type="button"
                  onClick={() => setMapScope("queue")}
                  className={`rounded-lg px-2.5 py-1 transition ${mapScope === "queue"
                    ? "bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                    }`}
                >
                  Live Analytics ({queueMapEvents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMapScope("seasonal")}
                  className={`rounded-lg px-2.5 py-1 transition ${mapScope === "seasonal"
                    ? "bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
                    }`}
                >
                  Seasonal Archive ({seasonalEvents.length})
                </button>
              </div>
              <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                {mapCategory || "All Incidents"}
              </span>
            </div>
          </div>
          <IndiaWeatherMap
            events={adminMapEvents}
            telemetry={mapScope === "queue" ? telemetry : []}
            cartoApiKey={cartoApiKey}
            darkMode={darkMode}
            heightClass="h-[560px]"
            enableWeatherEffects={true}
            sideControls={true}
            defaultBaseMode="satellite"
            defaultStationsVisible={false}
            globeBlend={true}
            selectedCategory={mapCategory}
            onCategoryFilterChange={(cat) => setMapCategory(cat)}
            onSelectEvent={onSelectEvent}
          />
        </div>

        {/* Moderation Queue */}
        <div className="rounded-2xl border border-slate-200/85 bg-white/80 p-5 shadow-lg backdrop-blur-xl dark:border-sky-400/20 dark:bg-slate-900/75 dark:shadow-[0_14px_45px_-15px_rgba(2,6,23,0.85)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {["all", "pending", "flagged", "duplicate", "verified"].map((st) => (
                <button
                  key={st}
                  onClick={() => setQueueFilter(st)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize transition active:scale-95 ${queueFilter === st
                    ? "bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-sm shadow-sky-500/25"
                    : "border border-slate-200/70 bg-slate-100/80 text-slate-700 hover:bg-slate-200/80 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-sky-500/40 dark:hover:bg-slate-800 dark:hover:text-white"
                    }`}
                >
                  {st} ({st === "all" ? events.length : events.filter((e) => e.verification_status === st).length})
                </button>
              ))}
            </div>

            {selectedIds.length > 0 && (
              <div className="mp-dropdown-pop flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {selectedIds.length} selected
                </span>
                <button
                  onClick={() => handleBulkModerate("verified")}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Bulk Verify
                </button>
                <button
                  onClick={() => handleBulkModerate("flagged")}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Bulk Flag
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-slate-800/80">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/75 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 pl-3 pr-2">
                    <input
                      type="checkbox"
                      checked={queueEvents.length > 0 && selectedIds.length === queueEvents.length}
                      onChange={(e) => setSelectedIds(e.target.checked ? queueEvents.map((x) => x.id) : [])}
                      className="accent-sky-500"
                    />
                  </th>
                  <th className="py-2.5 pr-3">Event</th>
                  <th className="py-2.5 pr-3">Location</th>
                  <th className="py-2.5 pr-3">Category</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 pr-3">Trust</th>
                  <th className="py-2.5 pr-3 text-right">Moderation Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {queueEvents.slice(0, 40).map((ev) => (
                  <tr key={ev.id} className="transition-colors hover:bg-sky-500/5 dark:hover:bg-sky-500/10">
                    <td className="py-2.5 pl-3 pr-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(ev.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, ev.id] : prev.filter((x) => x !== ev.id)
                          )
                        }
                        className="accent-sky-500"
                      />
                    </td>
                    <td className="max-w-xs py-2.5 pr-3">
                      <button
                        onClick={() => onSelectEvent(ev)}
                        className="text-left font-semibold text-slate-900 transition hover:text-sky-600 dark:text-slate-100 dark:hover:text-sky-300"
                      >
                        {ev.title}
                      </button>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {SOURCE_LABELS[ev.source_type]} &bull; {ev.source_handle}
                      </div>
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-slate-700 dark:text-slate-300">
                      {ev.city}, {ev.state}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${CATEGORY_META[ev.event_category].bgClass
                          } ${CATEGORY_META[ev.event_category].textClass}`}
                      >
                        {ev.event_category}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_META[ev.verification_status].badgeClass
                          }`}
                      >
                        {STATUS_META[ev.verification_status].label}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-slate-800 dark:text-sky-300">
                          {ev.credibility_score}%
                        </span>
                        <div className="h-1.5 w-12 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400"
                            style={{ width: `${Math.min(100, Math.max(0, ev.credibility_score))}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          title="Verify"
                          onClick={() => handleModerate(ev.id, "verified")}
                          className="rounded-lg p-1.5 text-emerald-600 transition hover:bg-emerald-500/15 dark:text-emerald-400"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>
                        <button
                          title="Flag Misleading"
                          onClick={() => handleModerate(ev.id, "flagged")}
                          className="rounded-lg p-1.5 text-rose-600 transition hover:bg-rose-500/15 dark:text-rose-400"
                        >
                          <ShieldAlert className="h-4 w-4" />
                        </button>
                        <button
                          title="Delete"
                          onClick={() => handleDelete(ev.id)}
                          className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Connectors + Bulk JSON Importer */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200/85 bg-white/80 p-5 shadow-lg backdrop-blur-xl dark:border-sky-400/20 dark:bg-slate-900/75">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                <Activity className="h-4 w-4 text-emerald-500" /> Pipeline Connectors
              </h2>
              <button
                onClick={handleSyncAllFeeds}
                disabled={syncingFeeds}
                className="group inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-sky-500 to-indigo-600 px-3 py-1 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 active:scale-95 disabled:opacity-60"
              >
                <RefreshCw className={`h-3 w-3 ${syncingFeeds ? "animate-spin" : "group-hover:rotate-180 transition-transform duration-300"}`} />{" "}
                {syncingFeeds ? "Syncing..." : "Run All"}
              </button>
            </div>
            <div className="space-y-2.5">
              {connectors.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-slate-200/75 bg-slate-50/80 p-3 backdrop-blur-sm transition hover:border-sky-400/45 dark:border-slate-700/70 dark:bg-slate-950/70"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      {c.status === "active" && (
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      )}
                      <span
                        className={`relative inline-flex h-2.5 w-2.5 rounded-full ${c.status === "active" ? "bg-emerald-400" : "bg-slate-400"
                          }`}
                      />
                    </span>
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-white">{c.name}</div>
                      <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">{c.endpoint}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => handleToggleConnector(c)}
                    className={`rounded-lg px-3 py-1 text-xs font-semibold transition active:scale-95 ${c.status === "active"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-500/15 text-slate-600 dark:text-slate-400"
                      }`}
                  >
                    {c.status === "active" ? "Active (Pause)" : "Paused (Resume)"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/85 bg-white/80 p-5 shadow-lg backdrop-blur-xl dark:border-sky-400/20 dark:bg-slate-900/75">
            <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Upload className="h-4 w-4 text-sky-500" /> Bulk Dataset JSON Ingestion
            </h2>
            <p className="mb-3 text-xs text-slate-600 dark:text-slate-300/85">
              Ingest batch public dataset records through the ML classifier, RapidFuzz deduplicator, and telemetry verifier.
            </p>
            <textarea
              rows={7}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="w-full rounded-xl border border-slate-200/80 bg-slate-50/90 p-3 font-mono text-[11px] backdrop-blur-sm focus:border-sky-400 focus:outline-none dark:border-slate-700/80 dark:bg-slate-950/75 dark:text-sky-100"
            />
            <button
              onClick={handleBulkImport}
              className="mt-3 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 active:scale-95"
            >
              <Upload className="h-3.5 w-3.5" /> Ingest &amp; Classify Batch
            </button>
          </div>
        </div>

        {/* Audit Trail */}
        <div className="rounded-2xl border border-slate-200/85 bg-white/80 p-5 shadow-lg backdrop-blur-xl dark:border-sky-400/20 dark:bg-slate-900/75">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <ClipboardList className="h-4 w-4 text-indigo-500" /> Admin Audit Log
          </h2>
          <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/75 bg-slate-50/80 px-3 py-2 backdrop-blur-sm dark:border-slate-800/80 dark:bg-slate-950/70"
              >
                <div>
                  <span className="font-mono font-bold text-sky-700 dark:text-sky-300">{log.action}</span>{" "}
                  <span className="text-slate-700 dark:text-slate-300">
                    by <b>{log.actor}</b> {log.target_id ? `on ${log.target_id}` : ""}
                  </span>
                  {log.details && <span className="ml-2 text-slate-500 dark:text-slate-400">— {log.details}</span>}
                </div>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {formatIst(log.created_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
