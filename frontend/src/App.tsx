import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BrainCircuit,
  CalendarRange,
  CloudRainWind,
  LayoutDashboard,
  Megaphone,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { api } from "./api";
import { AdminPanelView } from "./components/AdminPanelView";
import { CitizenPortalView } from "./components/CitizenPortalView";
import { DashboardView } from "./components/DashboardView";
import { EventDetailModal } from "./components/EventDetailModal";
import { MLLabView } from "./components/MLLabView";
import { SeasonalHistoryView } from "./components/SeasonalHistoryView";
import type { AnalyticsResponse, CityInfo, CityTelemetry, FilterState, WeatherEvent } from "./types";

type ActiveTab = "dashboard" | "seasonal" | "report" | "ml" | "admin";

export function App() {
  const [tab, setTab] = useState<ActiveTab>("dashboard");
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("mausampulse_theme");
    return saved ? saved === "dark" : true;
  });

  const [events, setEvents] = useState<WeatherEvent[]>([]);
  const [totalEvents, setTotalEvents] = useState<number>(0);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [statesCatalog, setStatesCatalog] = useState<Record<string, CityInfo[]>>({});
  const [telemetry, setTelemetry] = useState<CityTelemetry[]>([]);
  const [cartoApiKey, setCartoApiKey] = useState<string>("");
  const [mlAccuracy, setMlAccuracy] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [selectedEvent, setSelectedEvent] = useState<WeatherEvent | null>(null);

  const [filters, setFilters] = useState<FilterState>({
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

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
      localStorage.setItem("mausampulse_theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("mausampulse_theme", "light");
    }
  }, [darkMode]);

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      const [evRes, anRes, geoRes] = await Promise.all([
        api.getEvents(filters, 180, 0),
        api.getAnalytics(filters),
        api.getGeoIndia(),
      ]);
      setEvents(evRes.items);
      setTotalEvents(evRes.total);
      setAnalytics(anRes);
      setStatesCatalog(geoRes.states);
      setTelemetry(geoRes.telemetry);
      if (geoRes.map_config?.carto_api_key) {
        setCartoApiKey(geoRes.map_config.carto_api_key);
      }
    } catch {
      // handle silently on transient network
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    api
      .getHealth()
      .then((res) => setMlAccuracy(res.ml_model.cv_accuracy))
      .catch(() => {});
  }, []);

  const fetchRef = useRef(fetchDashboardData);
  useEffect(() => {
    fetchRef.current = fetchDashboardData;
  }, [fetchDashboardData]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Real-time SSE listener (mounted once; reads latest fetchRef)
  useEffect(() => {
    const es = new EventSource("/api/stream");
    es.addEventListener("connected", () => setSseConnected(true));
    es.addEventListener("new_event", () => {
      fetchRef.current();
    });
    es.addEventListener("event_updated", () => {
      fetchRef.current();
    });
    es.addEventListener("event_deleted", () => {
      fetchRef.current();
    });
    es.addEventListener("pipeline_sync", () => {
      fetchRef.current();
    });
    es.onerror = () => {
      setSseConnected(false);
    };
    return () => {
      es.close();
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-[900] border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-sky-600 to-indigo-600 text-white shadow-sm">
              <CloudRainWind className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
                  MausamPulse
                </span>
                <span className="rounded-md bg-sky-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                  INDIA #IMD
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                National Weather Big Data Analytics Platform
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-slate-900">
            <NavTab
              active={tab === "dashboard"}
              onClick={() => setTab("dashboard")}
              icon={<LayoutDashboard className="h-3.5 w-3.5" />}
              label="Analytics Dashboard"
            />
            <NavTab
              active={tab === "seasonal"}
              onClick={() => setTab("seasonal")}
              icon={<CalendarRange className="h-3.5 w-3.5" />}
              label="Seasonal & History"
            />
            <NavTab
              active={tab === "report"}
              onClick={() => setTab("report")}
              icon={<Megaphone className="h-3.5 w-3.5" />}
              label="Citizen Report"
            />
            <NavTab
              active={tab === "ml"}
              onClick={() => setTab("ml")}
              icon={<BrainCircuit className="h-3.5 w-3.5" />}
              label="ML Inspector"
            />
            <NavTab
              active={tab === "admin"}
              onClick={() => setTab("admin")}
              icon={<ShieldCheck className="h-3.5 w-3.5" />}
              label="Admin Panel"
            />
          </nav>

          <div className="flex items-center gap-2">
            {mlAccuracy !== null && (
              <span className="hidden rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 md:inline-block">
                ML CV: {Math.round(mlAccuracy * 100)}%
              </span>
            )}
            <button
              onClick={() => setDarkMode((d) => !d)}
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Toggle color theme"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {tab === "dashboard" && (
          <DashboardView
            events={events}
            totalEvents={totalEvents}
            analytics={analytics}
            statesCatalog={statesCatalog}
            telemetry={telemetry}
            cartoApiKey={cartoApiKey}
            filters={filters}
            setFilters={setFilters}
            darkMode={darkMode}
            loading={loading}
            sseConnected={sseConnected}
            onRefresh={fetchDashboardData}
            onSelectEvent={setSelectedEvent}
          />
        )}

        {tab === "seasonal" && (
          <SeasonalHistoryView
            statesCatalog={statesCatalog}
            cartoApiKey={cartoApiKey}
            darkMode={darkMode}
          />
        )}

        {tab === "report" && (
          <CitizenPortalView
            statesCatalog={statesCatalog}
            cartoApiKey={cartoApiKey}
            darkMode={darkMode}
            onReportCreated={fetchDashboardData}
          />
        )}

        {tab === "ml" && <MLLabView statesCatalog={statesCatalog} />}

        {tab === "admin" && (
          <AdminPanelView
            events={events}
            onDataChanged={fetchDashboardData}
            onSelectEvent={setSelectedEvent}
          />
        )}
      </main>

      <footer className="mt-12 border-t border-slate-200 py-5 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        MausamPulse India &bull; Built 100% with Free &amp; Open-Source Tech (FastAPI, scikit-learn, RapidFuzz, SQLite WAL, Open-Meteo, OpenStreetMap/Leaflet, React)
      </footer>

      <EventDetailModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </div>
  );
}

const NavTab: React.FC<{
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}> = ({ active, onClick, icon, label }) => (
  <button
    onClick={onClick}
    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
      active
        ? "bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-white"
        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

export default App;
