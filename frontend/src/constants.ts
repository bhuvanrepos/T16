import type { EventCategory, SourceType, VerificationStatus } from "./types";

export const CATEGORY_META: Record<
  EventCategory,
  { color: string; bgClass: string; textClass: string; borderClass: string }
> = {
  Rainfall: {
    color: "#0284c7",
    bgClass: "bg-sky-500/10 dark:bg-sky-400/15",
    textClass: "text-sky-700 dark:text-sky-300",
    borderClass: "border-sky-500/25",
  },
  Thunderstorms: {
    color: "#7c3aed",
    bgClass: "bg-violet-500/10 dark:bg-violet-400/15",
    textClass: "text-violet-700 dark:text-violet-300",
    borderClass: "border-violet-500/25",
  },
  Flooding: {
    color: "#2563eb",
    bgClass: "bg-blue-600/10 dark:bg-blue-400/15",
    textClass: "text-blue-700 dark:text-blue-300",
    borderClass: "border-blue-600/25",
  },
  Heatwaves: {
    color: "#dc2626",
    bgClass: "bg-rose-500/10 dark:bg-rose-400/15",
    textClass: "text-rose-700 dark:text-rose-300",
    borderClass: "border-rose-500/25",
  },
  Fog: {
    color: "#64748b",
    bgClass: "bg-slate-500/10 dark:bg-slate-400/15",
    textClass: "text-slate-700 dark:text-slate-300",
    borderClass: "border-slate-500/25",
  },
  "Dust Storms": {
    color: "#d97706",
    bgClass: "bg-amber-500/10 dark:bg-amber-400/15",
    textClass: "text-amber-700 dark:text-amber-300",
    borderClass: "border-amber-500/25",
  },
  "Strong Winds": {
    color: "#0d9488",
    bgClass: "bg-teal-500/10 dark:bg-teal-400/15",
    textClass: "text-teal-700 dark:text-teal-300",
    borderClass: "border-teal-500/25",
  },
};

export const STATUS_META: Record<
  VerificationStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  verified: {
    label: "Verified",
    badgeClass:
      "bg-emerald-500/12 text-emerald-700 border-emerald-500/30 dark:bg-emerald-400/15 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  },
  pending: {
    label: "Pending Review",
    badgeClass:
      "bg-amber-500/12 text-amber-700 border-amber-500/30 dark:bg-amber-400/15 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  flagged: {
    label: "Flagged / Misleading",
    badgeClass:
      "bg-rose-500/12 text-rose-700 border-rose-500/30 dark:bg-rose-400/15 dark:text-rose-300",
    dotClass: "bg-rose-500",
  },
  duplicate: {
    label: "Duplicate",
    badgeClass:
      "bg-slate-500/12 text-slate-700 border-slate-500/30 dark:bg-slate-400/15 dark:text-slate-300",
    dotClass: "bg-slate-400",
  },
};

export const SOURCE_LABELS: Record<SourceType, string> = {
  open_meteo: "Open-Meteo API",
  social_imd: "#IMD Social",
  public_dataset: "Public Dataset",
  rss_news: "Weather RSS",
  citizen_report: "Citizen Report",
};

export const SEVERITY_CLASSES: Record<string, string> = {
  Severe: "bg-rose-600 text-white",
  High: "bg-orange-500/15 text-orange-700 border border-orange-500/30 dark:text-orange-300",
  Moderate: "bg-sky-500/15 text-sky-700 border border-sky-500/30 dark:text-sky-300",
  Low: "bg-slate-500/15 text-slate-600 border border-slate-500/25 dark:text-slate-300",
};

export function formatIst(iso: string): string {
  try {
    const d = new Date(iso);
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(d);
  } catch {
    return iso;
  }
}
