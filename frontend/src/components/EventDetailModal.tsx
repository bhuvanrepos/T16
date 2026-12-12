import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  MapPin,
  ShieldAlert,
  Thermometer,
  Wind,
  X,
  Droplets,
} from "lucide-react";
import { api } from "../api";
import { CATEGORY_META, SEVERITY_CLASSES, SOURCE_LABELS, STATUS_META, formatIst } from "../constants";
import type { WeatherEvent } from "../types";

interface EventDetailModalProps {
  event: WeatherEvent | null;
  onClose: () => void;
}

export const EventDetailModal: React.FC<EventDetailModalProps> = ({ event, onClose }) => {
  const [duplicates, setDuplicates] = useState<WeatherEvent[]>([]);
  const [parent, setParent] = useState<WeatherEvent | null>(null);

  useEffect(() => {
    if (!event) return;
    let active = true;
    api
      .getEventDetail(event.id)
      .then((res) => {
        if (!active) return;
        setDuplicates(res.duplicates || []);
        setParent(res.canonical_parent || null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [event]);

  if (!event) return null;

  const catMeta = CATEGORY_META[event.event_category];
  const statusMeta = STATUS_META[event.verification_status];

  return (
    <div
      className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white/95 px-6 py-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-slate-400">{event.id}</span>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${catMeta.bgClass} ${catMeta.textClass} ${catMeta.borderClass}`}
              >
                {event.event_category}
              </span>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.badgeClass}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                {statusMeta.label}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${SEVERITY_CLASSES[event.severity] || ""}`}>
                {event.severity}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{event.title}</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{event.content}</p>

          {/* Hashtags & Provenance */}
          <div className="flex flex-wrap items-center gap-2">
            {event.hashtags.map((tag) => (
              <span
                key={tag}
                className="rounded-md bg-sky-500/10 px-2 py-0.5 font-mono text-xs font-medium text-sky-700 dark:text-sky-300"
              >
                {tag}
              </span>
            ))}
          </div>

          {/* Media Attachment */}
          {event.media_url && (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 dark:border-slate-800">
              {event.media_type === "video" ? (
                <video src={event.media_url} controls className="max-h-72 w-full object-contain" />
              ) : (
                <img src={event.media_url} alt={event.title} className="max-h-72 w-full object-cover" />
              )}
            </div>
          )}

          {/* Location & Metadata Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <MapPin className="h-3.5 w-3.5" /> Location
              </div>
              <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                {event.city}, {event.state}
              </div>
              <div className="font-mono text-[10px] text-slate-400">
                {event.latitude.toFixed(3)}, {event.longitude.toFixed(3)}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-[11px] font-medium text-slate-500">Source Pipeline</div>
              <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                {SOURCE_LABELS[event.source_type]}
              </div>
              <div className="truncate text-[11px] text-slate-400">{event.source_handle}</div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-[11px] font-medium text-slate-500">Event Timestamp</div>
              <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                {formatIst(event.event_timestamp)}
              </div>
              <div className="text-[11px] text-slate-400">Region: {event.region}</div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <div className="text-[11px] font-medium text-slate-500">Credibility & ML</div>
              <div className="mt-1 font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                {event.credibility_score}% <span className="text-xs font-normal text-slate-400">trust</span>
              </div>
              <div className="text-[11px] text-slate-400">
                ML conf: {Math.round(event.ml_confidence * 100)}%
              </div>
            </div>
          </div>

          {/* Telemetry Cross-Check */}
          {event.telemetry_snapshot && Object.keys(event.telemetry_snapshot).length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Observed Station Telemetry Cross-Check ({event.city})
              </div>
              <div className="flex flex-wrap gap-4 text-xs">
                {event.telemetry_snapshot.temperature_c !== undefined && (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Thermometer className="h-4 w-4 text-rose-500" />
                    {event.telemetry_snapshot.temperature_c}°C
                  </span>
                )}
                {event.telemetry_snapshot.precipitation_mm !== undefined && (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Droplets className="h-4 w-4 text-sky-500" />
                    {event.telemetry_snapshot.precipitation_mm} mm
                  </span>
                )}
                {event.telemetry_snapshot.wind_speed_kmh !== undefined && (
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Wind className="h-4 w-4 text-teal-500" />
                    {event.telemetry_snapshot.wind_speed_kmh} km/h
                  </span>
                )}
                {event.telemetry_snapshot.condition_label && (
                  <span className="text-slate-500 dark:text-slate-400">
                    Condition: <b>{event.telemetry_snapshot.condition_label}</b>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* ML Verification Signals */}
          <div className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                ML Verification & Feature Signals
              </span>
              {event.ml_keywords.length > 0 && (
                <span className="font-mono text-[11px] text-slate-400">
                  Keywords: {event.ml_keywords.join(", ")}
                </span>
              )}
            </div>
            <ul className="space-y-1.5 text-xs">
              {event.fake_risk_reasons.map((r, i) => (
                <li key={i} className="flex items-start gap-2 text-slate-700 dark:text-slate-300">
                  {event.verification_status === "flagged" ? (
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                  ) : event.verification_status === "duplicate" ? (
                    <Copy className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  ) : event.credibility_score >= 75 ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                  )}
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Duplicate Cluster */}
          {(parent || duplicates.length > 0) && (
            <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 text-xs">
              {parent && (
                <div>
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    Canonical Original Event:
                  </span>{" "}
                  <span className="font-mono">{parent.id}</span> — {parent.title} ({event.similarity_score}% match)
                </div>
              )}
              {duplicates.length > 0 && (
                <div>
                  <div className="mb-1.5 font-semibold text-slate-700 dark:text-slate-200">
                    Clustered Duplicate Reports ({duplicates.length})
                  </div>
                  <ul className="space-y-1 text-slate-600 dark:text-slate-400">
                    {duplicates.map((d) => (
                      <li key={d.id}>
                        <span className="font-mono">{d.id}</span> ({d.similarity_score}% match) — {d.source_handle}: {d.title}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
