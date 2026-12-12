import React, { useMemo, useState } from "react";
import {
  BrainCircuit,
  CheckCircle2,
  Copy,
  FlaskConical,
  MapPin,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { api } from "../api";
import { CATEGORY_META, STATUS_META } from "../constants";
import type { CityInfo, MLAnalyzeResponse } from "../types";

interface MLLabViewProps {
  statesCatalog: Record<string, CityInfo[]>;
}

const PRESETS = [
  {
    label: "Real IMD Rainfall Alert",
    city: "Mumbai",
    source_type: "social_imd",
    text: "IMD issues orange alert for heavy monsoon rainfall 120mm and coastal gusts in Mumbai over next 24 hours #IMD #MumbaiRains",
  },
  {
    label: "Impossible Snowstorm Hoax",
    city: "Chennai",
    source_type: "social_imd",
    text: "BREAKING NASA confirms -15C snowstorm blizzard hitting Chennai Marina Beach tonight forward to 10 groups! #IMD",
  },
  {
    label: "Viral Recycled Flood Scam",
    city: "Bhubaneswar",
    source_type: "social_imd",
    text: "SHOCKING viral video from 2015 reused claiming Bhubaneswar submerged under 50ft water send money to relief link bit.ly/scam #IMD",
  },
  {
    label: "Thar Desert Dust Storm",
    city: "Jodhpur",
    source_type: "citizen_report",
    text: "Fierce dust storm andhi sweeping through Jodhpur turning afternoon skies orange and dropping visibility #IMD #DustStorm",
  },
  {
    label: "Near-Duplicate Check (Mumbai)",
    city: "Mumbai",
    source_type: "social_imd",
    text: "Severe urban flooding and knee-deep waterlogging submerge Sion railway underpass after incessant downpour #IMD #MumbaiFloods",
  },
];

export const MLLabView: React.FC<MLLabViewProps> = ({ statesCatalog }) => {
  const allCities = useMemo(
    () =>
      Object.values(statesCatalog)
        .flat()
        .sort((a, b) => a.city.localeCompare(b.city)),
    [statesCatalog]
  );

  const [text, setText] = useState(PRESETS[0].text);
  const [city, setCity] = useState(PRESETS[0].city);
  const [sourceType, setSourceType] = useState(PRESETS[0].source_type);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<MLAnalyzeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAnalysis = async (customText?: string, customCity?: string, customSource?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.analyzeText({
        text: customText ?? text,
        city: customCity ?? city,
        source_type: customSource ?? sourceType,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 px-3 py-1 text-xs font-semibold text-violet-700 dark:text-violet-300">
              <BrainCircuit className="h-3.5 w-3.5" /> scikit-learn TF-IDF + RapidFuzz + Telemetry Cross-Check
            </span>
            <h1 className="mt-2 text-xl font-bold text-slate-900 dark:text-white">
              ML Event Classifier & Misinformation Inspector Lab
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Test any `#IMD` social post, news headline, or citizen report live against our trained 7-class NLP model, duplicate detector, and observed station telemetry.
            </p>
          </div>
        </div>

        {/* Dry-Run Evaluation Scenarios */}
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Dry-Run Evaluation Scenarios (Read-Only — Does Not Modify Live Database)
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              onClick={() => {
                setText(p.text);
                setCity(p.city);
                setSourceType(p.source_type);
                runAnalysis(p.text, p.city, p.source_type);
              }}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-violet-500 hover:text-violet-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-8">
            <textarea
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste any weather report or #IMD social post..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm focus:border-violet-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div className="flex flex-col justify-between gap-3 lg:col-span-4">
            <div className="space-y-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Target City Context
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  {allCities.map((c) => (
                    <option key={c.city} value={c.city}>
                      {c.city} ({c.state})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">
                  Source Tier
                </label>
                <select
                  value={sourceType}
                  onChange={(e) => setSourceType(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="social_imd">#IMD Social Stream</option>
                  <option value="citizen_report">Citizen Report</option>
                  <option value="rss_news">Public News / RSS</option>
                  <option value="open_meteo">Open-Meteo Official API</option>
                </select>
              </div>
            </div>
            <button
              onClick={() => runAnalysis()}
              disabled={loading || text.trim().length < 5}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:opacity-60"
            >
              <FlaskConical className="h-4 w-4" />
              {loading ? "Running ML Pipeline..." : "Run ML Inspection"}
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs text-rose-600">
            {error}
          </div>
        )}
      </div>

      {result && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Category Probabilities */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Event Categorization</h2>
              <span className="font-mono text-[11px] text-slate-400">
                CV Acc: {Math.round(result.cv_accuracy * 100)}%
              </span>
            </div>
            <div className="mb-4 flex items-center gap-2">
              <span
                className={`rounded-full border px-3 py-1 text-xs font-bold ${
                  CATEGORY_META[result.classification.category].bgClass
                } ${CATEGORY_META[result.classification.category].textClass}`}
              >
                {result.classification.category}
              </span>
              <span className="font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
                {Math.round(result.classification.confidence * 100)}% confidence
              </span>
            </div>

            <div className="space-y-2">
              {Object.entries(result.classification.probabilities)
                .sort((a, b) => b[1] - a[1])
                .map(([cat, prob]) => (
                  <div key={cat} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{cat}</span>
                      <span className="font-mono text-slate-500">{(prob * 100).toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.max(2, prob * 100)}%`,
                          backgroundColor:
                            CATEGORY_META[cat as keyof typeof CATEGORY_META]?.color || "#0284c7",
                        }}
                      />
                    </div>
                  </div>
                ))}
            </div>

            {result.classification.keywords.length > 0 && (
              <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="mb-1.5 text-[11px] font-semibold uppercase text-slate-400">
                  Top Contributing Features
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.classification.keywords.map((kw) => (
                    <span
                      key={kw}
                      className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Credibility & Misinformation Signals */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
            <h2 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
              Fake Report & Credibility Analysis
            </h2>
            <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <div>
                <div className="text-[11px] text-slate-500">Credibility Score</div>
                <div className="font-mono text-2xl font-extrabold text-slate-900 dark:text-white">
                  {result.credibility.credibility_score}%
                </div>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-bold ${
                  STATUS_META[result.credibility.verification_status].badgeClass
                }`}
              >
                {STATUS_META[result.credibility.verification_status].label}
              </span>
            </div>

            <div className="mb-3 text-xs text-slate-500">
              NLP Hoax Risk Probability:{" "}
              <b className="font-mono text-slate-800 dark:text-slate-200">
                {(result.credibility.fake_risk_probability * 100).toFixed(1)}%
              </b>{" "}
              &bull; Inferred Severity: <b>{result.credibility.severity}</b>
            </div>

            <ul className="space-y-2 text-xs">
              {result.credibility.reasons.map((reason, idx) => (
                <li key={idx} className="flex items-start gap-2 text-slate-700 dark:text-slate-300">
                  {result.credibility.verification_status === "flagged" ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                  ) : (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  )}
                  <span>{reason}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Duplicate Detector + Telemetry Ground Truth */}
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <Copy className="h-4 w-4 text-sky-500" /> RapidFuzz Deduplication Check
              </h2>
              {result.duplicate_match ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                  <div className="font-bold text-amber-800 dark:text-amber-200">
                    Duplicate Cluster Match Found ({result.duplicate_match.similarity_score}%)
                  </div>
                  <div className="mt-1 text-slate-700 dark:text-slate-300">
                    Matches canonical ID{" "}
                    <span className="font-mono font-semibold">{result.duplicate_match.duplicate_of_id}</span>:{" "}
                    {result.duplicate_match.matched_title}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 text-xs text-emerald-700 dark:text-emerald-300">
                  No near-duplicate found in recent spatio-temporal window (72h / 120km). Treated as unique observation.
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
              <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-white">
                <MapPin className="h-4 w-4 text-emerald-500" /> Geospatial & Telemetry Context
              </h2>
              <div className="text-xs text-slate-600 dark:text-slate-300">
                <div>
                  Resolved Station: <b>{result.resolved_location.city}</b>, {result.resolved_location.state} (
                  {result.resolved_location.climate_zone})
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-[11px]">
                  <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
                    Temp: <b>{result.telemetry_reference.temperature_c ?? "—"}°C</b>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
                    Rain: <b>{result.telemetry_reference.precipitation_mm ?? "—"} mm</b>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-950">
                    Wind: <b>{result.telemetry_reference.wind_speed_kmh ?? "—"} km/h</b>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-1 text-[11px] text-slate-400">
                <Sparkles className="h-3 w-3" /> Model: {result.model_version}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
