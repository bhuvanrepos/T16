import React, { useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Lock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { api, getAdminToken, setAdminToken } from "../api";
import { CATEGORY_META, SOURCE_LABELS, STATUS_META, formatIst } from "../constants";
import type { AuditLog, SourceConnector, VerificationStatus, WeatherEvent } from "../types";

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

  const [queueFilter, setQueueFilter] = useState<string>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [connectors, setConnectors] = useState<SourceConnector[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [importText, setImportText] = useState(SAMPLE_IMPORT_JSON);
  const [adminMessage, setAdminMessage] = useState<string | null>(null);

  const loadAdminData = async () => {
    try {
      const [connRes, logRes] = await Promise.all([api.adminConnectors(), api.adminAuditLogs()]);
      setConnectors(connRes.connectors);
      setAuditLogs(logRes.logs);
    } catch {
      // ignore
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
    try {
      const res = await api.adminLogin(email, password);
      setAdminToken(res.access_token);
      setAdminEmail(res.email);
      await loadAdminData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Login failed");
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

  if (checkingAuth) {
    return <div className="p-8 text-center text-sm text-slate-500">Verifying admin session...</div>;
  }

  if (!adminEmail) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mb-4 flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600/15 text-sky-600">
            <Lock className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">Admin Command Panel</h1>
            <p className="text-xs text-slate-500">IMD Moderation, Connectors & Audit Console</p>
          </div>
        </div>

        <form onSubmit={handleLogin} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Admin Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@mausampulse.in"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Password
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          {authError && (
            <div className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600">{authError}</div>
          )}

          <button
            type="submit"
            className="w-full rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700"
          >
            Sign In to Admin Console
          </button>
        </form>

        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950">
          <div className="font-semibold text-slate-700 dark:text-slate-200">Evaluator Demo Account</div>
          <div className="mt-1 font-mono text-[11px] text-slate-500">
            Email: admin@mausampulse.in &bull; Pass: IMD@Admin2026
          </div>
          <button
            type="button"
            onClick={() => {
              setEmail("admin@mausampulse.in");
              setPassword("IMD@Admin2026");
            }}
            className="mt-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-700 dark:text-sky-300"
          >
            Fill Demo Credentials
          </button>
        </div>
      </div>
    );
  }

  const queueEvents = events.filter((e) => (queueFilter === "all" ? true : e.verification_status === queueFilter));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Admin Verification & Pipeline Control Center
          </h1>
          <p className="text-xs text-slate-500">
            Signed in as <span className="font-mono font-semibold">{adminEmail}</span>
          </p>
        </div>
        <button
          onClick={handleLogout}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <LogOut className="h-3.5 w-3.5" /> Sign Out
        </button>
      </div>

      {adminMessage && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 px-4 py-2.5 text-xs font-medium text-sky-800 dark:text-sky-200">
          {adminMessage}
        </div>
      )}

      {/* Moderation Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {["all", "pending", "flagged", "duplicate", "verified"].map((st) => (
              <button
                key={st}
                onClick={() => setQueueFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                  queueFilter === st
                    ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {st} ({st === "all" ? events.length : events.filter((e) => e.verification_status === st).length})
              </button>
            ))}
          </div>

          {selectedIds.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">{selectedIds.length} selected</span>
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

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pr-2">
                  <input
                    type="checkbox"
                    checked={queueEvents.length > 0 && selectedIds.length === queueEvents.length}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? queueEvents.map((x) => x.id) : [])
                    }
                  />
                </th>
                <th className="py-2.5 pr-3">Event</th>
                <th className="py-2.5 pr-3">Location</th>
                <th className="py-2.5 pr-3">Category</th>
                <th className="py-2.5 pr-3">Status</th>
                <th className="py-2.5 pr-3">Trust</th>
                <th className="py-2.5 text-right">Moderation Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {queueEvents.slice(0, 40).map((ev) => (
                <tr key={ev.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-950/50">
                  <td className="py-2.5 pr-2">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(ev.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, ev.id] : prev.filter((x) => x !== ev.id)
                        )
                      }
                    />
                  </td>
                  <td className="max-w-xs py-2.5 pr-3">
                    <button
                      onClick={() => onSelectEvent(ev)}
                      className="text-left font-semibold text-slate-900 hover:text-sky-600 dark:text-slate-100"
                    >
                      {ev.title}
                    </button>
                    <div className="truncate text-[11px] text-slate-400">
                      {SOURCE_LABELS[ev.source_type]} &bull; {ev.source_handle}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {ev.city}, {ev.state}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        CATEGORY_META[ev.event_category].bgClass
                      } ${CATEGORY_META[ev.event_category].textClass}`}
                    >
                      {ev.event_category}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        STATUS_META[ev.verification_status].badgeClass
                      }`}
                    >
                      {STATUS_META[ev.verification_status].label}
                    </span>
                  </td>
                  <td className="py-2.5 pr-3 font-mono font-semibold">{ev.credibility_score}%</td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        title="Verify"
                        onClick={() => handleModerate(ev.id, "verified")}
                        className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-500/10"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                      </button>
                      <button
                        title="Flag Misleading"
                        onClick={() => handleModerate(ev.id, "flagged")}
                        className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-500/10"
                      >
                        <ShieldAlert className="h-4 w-4" />
                      </button>
                      <button
                        title="Delete"
                        onClick={() => handleDelete(ev.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-rose-600 dark:hover:bg-slate-800"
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
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Activity className="h-4 w-4 text-emerald-500" /> Pipeline Connectors
            </h2>
            <button
              onClick={async () => {
                await api.syncLiveFeeds("all");
                await Promise.all([onDataChanged(), loadAdminData()]);
                setAdminMessage("Triggered all active ingestion connectors.");
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700"
            >
              <RefreshCw className="h-3 w-3" /> Run All
            </button>
          </div>
          <div className="space-y-2.5">
            {connectors.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between rounded-xl border border-slate-200 p-3 dark:border-slate-800"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{c.name}</div>
                  <div className="font-mono text-[10px] text-slate-400">{c.endpoint}</div>
                </div>
                <button
                  onClick={() => handleToggleConnector(c)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                    c.status === "active"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "bg-slate-500/15 text-slate-500"
                  }`}
                >
                  {c.status === "active" ? "Active (Pause)" : "Paused (Resume)"}
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
          <h2 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Upload className="h-4 w-4 text-sky-500" /> Bulk Dataset JSON Ingestion
          </h2>
          <p className="mb-3 text-xs text-slate-500">
            Ingest batch public dataset records through the ML classifier, RapidFuzz deduplicator, and telemetry verifier.
          </p>
          <textarea
            rows={7}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
          />
          <button
            onClick={handleBulkImport}
            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-700"
          >
            <Upload className="h-3.5 w-3.5" /> Ingest & Classify Batch
          </button>
        </div>
      </div>

      {/* Audit Trail */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900/80">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <ClipboardList className="h-4 w-4 text-indigo-500" /> Admin Audit Log
        </h2>
        <div className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
          {auditLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-950/60"
            >
              <div>
                <span className="font-mono font-bold text-sky-700 dark:text-sky-300">{log.action}</span>{" "}
                <span className="text-slate-600 dark:text-slate-300">
                  by <b>{log.actor}</b> {log.target_id ? `on ${log.target_id}` : ""}
                </span>
                {log.details && <span className="ml-2 text-slate-400">— {log.details}</span>}
              </div>
              <span className="font-mono text-[11px] text-slate-400">{formatIst(log.created_at)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
