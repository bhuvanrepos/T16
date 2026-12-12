import type {
  AnalyticsResponse,
  AuditLog,
  CityInfo,
  CityTelemetry,
  FilterState,
  HistoricalResponse,
  MLAnalyzeResponse,
  SourceConnector,
  VerificationStatus,
  WeatherEvent,
} from "./types";

const TOKEN_STORAGE_KEY = "mausampulse_admin_token";

export function getAdminToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAdminToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

function buildQuery(filters: Partial<FilterState>, extra?: Record<string, string | number>): string {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => {
    if (v && v.trim() !== "") {
      params.set(k, v.trim());
    }
  });
  if (extra) {
    Object.entries(extra).forEach(([k, v]) => params.set(k, String(v)));
  }
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) detail = String(errBody.detail);
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

function authHeaders(): HeadersInit {
  const token = getAdminToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export const api = {
  getHealth: () =>
    apiFetch<{
      status: string;
      uptime_seconds: number;
      total_events: number;
      ml_model: { version: string; cv_accuracy: number; training_samples: number; categories: string[] };
    }>("/api/health"),

  getGeoIndia: () =>
    apiFetch<{
      states: Record<string, CityInfo[]>;
      telemetry: CityTelemetry[];
      map_config?: { carto_api_key?: string };
    }>("/api/geo/india"),

  getEvents: (filters: Partial<FilterState>, limit = 150, offset = 0) =>
    apiFetch<{ items: WeatherEvent[]; total: number }>(`/api/events${buildQuery(filters, { limit, offset })}`),

  getEventDetail: (id: string) =>
    apiFetch<{ event: WeatherEvent; duplicates: WeatherEvent[]; canonical_parent: WeatherEvent | null }>(
      `/api/events/${encodeURIComponent(id)}`
    ),

  getAnalytics: (filters: Partial<FilterState>) =>
    apiFetch<AnalyticsResponse>(`/api/analytics${buildQuery(filters)}`),

  getExportUrl: (filters: Partial<FilterState>, format: "csv" | "json") =>
    `/api/export${buildQuery(filters, { format })}`,

  syncLiveFeeds: (mode: "all" | "open_meteo" | "rss" | "social" = "all") =>
    apiFetch<{ status: string; results: Record<string, unknown>; timestamp: string }>("/api/ingest/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    }),

  analyzeText: (payload: { text: string; city?: string; state?: string; source_type: string }) =>
    apiFetch<MLAnalyzeResponse>("/api/ml/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  submitCitizenReport: (formData: FormData) =>
    apiFetch<{ message: string; event: WeatherEvent }>("/api/reports", {
      method: "POST",
      body: formData,
    }),

  adminLogin: (email: string, password: string) =>
    apiFetch<{ access_token: string; email: string; role: string }>("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),

  adminMe: () =>
    apiFetch<{ email: string; role: string }>("/api/admin/me", {
      headers: authHeaders(),
    }),

  adminModerateEvent: (
    id: string,
    payload: { verification_status: VerificationStatus; admin_notes?: string; duplicate_of_id?: string }
  ) =>
    apiFetch<{ event: WeatherEvent }>(`/api/admin/events/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(payload),
    }),

  adminBulkModerate: (payload: {
    event_ids: string[];
    verification_status: VerificationStatus;
    admin_notes?: string;
  }) =>
    apiFetch<{ updated: number }>("/api/admin/events/bulk-moderate", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify(payload),
    }),

  adminDeleteEvent: (id: string) =>
    apiFetch<{ deleted: boolean; id: string }>(`/api/admin/events/${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: authHeaders(),
    }),

  adminImportRecords: (records: Array<Record<string, unknown>>) =>
    apiFetch<{ imported: number; ids: string[] }>("/api/admin/import", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ records }),
    }),

  adminConnectors: () =>
    apiFetch<{ connectors: SourceConnector[] }>("/api/admin/connectors", {
      headers: authHeaders(),
    }),

  adminToggleConnector: (id: string, status: "active" | "paused") =>
    apiFetch<{ connector: SourceConnector }>(`/api/admin/connectors/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ status }),
    }),

  adminAuditLogs: () =>
    apiFetch<{ logs: AuditLog[] }>("/api/admin/audit-logs", {
      headers: authHeaders(),
    }),

  getHistorical: (params: {
    season?: string;
    region?: string;
    state?: string;
    category?: string;
    record_kind?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && String(v).trim() !== "") {
        qs.set(k, String(v));
      }
    });
    const q = qs.toString();
    return apiFetch<HistoricalResponse>(`/api/historical${q ? `?${q}` : ""}`);
  },

  syncHistorical: () =>
    apiFetch<{ status: string; results: Record<string, unknown>; timestamp: string }>(
      "/api/historical/sync",
      { method: "POST" }
    ),
};
