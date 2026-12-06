import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CATEGORY_META, SOURCE_LABELS } from "../constants";
import type { AnalyticsResponse, SourceType } from "../types";

interface AnalyticsChartsProps {
  analytics: AnalyticsResponse;
  darkMode: boolean;
}

export const AnalyticsCharts: React.FC<AnalyticsChartsProps> = ({ analytics, darkMode }) => {
  const axisColor = darkMode ? "#94a3b8" : "#64748b";
  const gridColor = darkMode ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.08)";
  const tooltipStyle = {
    backgroundColor: darkMode ? "#0f172a" : "#ffffff",
    borderColor: darkMode ? "#1e293b" : "#e2e8f0",
    borderRadius: "10px",
    fontSize: "12px",
    color: darkMode ? "#f8fafc" : "#0f172a",
  };

  const sourceData = Object.entries(analytics.by_source).map(([key, value]) => ({
    source: SOURCE_LABELS[key as SourceType] || key,
    count: value,
  }));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {/* Time-Series Ingestion & Verification Trend */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Ingestion & Verification Timeline
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Daily total vs verified vs flagged</p>
          </div>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={analytics.timeline} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="gradTotal" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#0284c7" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#0284c7" stopOpacity={0.0} />
                </linearGradient>
                <linearGradient id="gradVerified" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
              <XAxis dataKey="date" tick={{ fill: axisColor, fontSize: 11 }} tickFormatter={(v) => String(v).slice(5)} />
              <YAxis tick={{ fill: axisColor, fontSize: 11 }} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Area type="monotone" dataKey="total" name="Total Ingested" stroke="#0284c7" fill="url(#gradTotal)" strokeWidth={2} />
              <Area type="monotone" dataKey="verified" name="Verified" stroke="#10b981" fill="url(#gradVerified)" strokeWidth={2} />
              <Area type="monotone" dataKey="flagged" name="Flagged Fake" stroke="#f43f5e" fill="transparent" strokeWidth={1.8} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category Distribution */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Weather Event Categories
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">ML-classified event distribution</p>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={analytics.by_category} layout="vertical" margin={{ top: 4, right: 12, left: 16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
              <XAxis type="number" tick={{ fill: axisColor, fontSize: 11 }} allowDecimals={false} />
              <YAxis type="category" dataKey="category" width={92} tick={{ fill: axisColor, fontSize: 11 }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Events" radius={[0, 6, 6, 0]}>
                {analytics.by_category.map((entry) => (
                  <Cell key={entry.category} fill={CATEGORY_META[entry.category]?.color || "#0284c7"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* State & Source Breakdown */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Source Pipelines & Top States
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">Multi-source volume across India</p>
        </div>
        <div className="h-32 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sourceData} margin={{ top: 4, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="source" tick={{ fill: axisColor, fontSize: 10 }} interval={0} />
              <YAxis tick={{ fill: axisColor, fontSize: 10 }} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Records" fill="#0ea5e9" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          {analytics.top_states.slice(0, 4).map((st) => (
            <div key={st.state} className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">{st.state}</span>
              <div className="flex items-center gap-2 font-mono">
                <span className="text-slate-500 dark:text-slate-400">{st.count} evts</span>
                {st.severe > 0 && (
                  <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-300">
                    {st.severe} severe
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
