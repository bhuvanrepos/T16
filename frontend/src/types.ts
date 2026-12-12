export type EventCategory =
  | "Rainfall"
  | "Thunderstorms"
  | "Flooding"
  | "Heatwaves"
  | "Fog"
  | "Dust Storms"
  | "Strong Winds";

export type VerificationStatus = "verified" | "pending" | "flagged" | "duplicate";

export type SourceType =
  | "social_imd"
  | "open_meteo"
  | "public_dataset"
  | "rss_news"
  | "citizen_report";

export type SeverityLevel = "Low" | "Moderate" | "High" | "Severe";

export interface TelemetrySnapshot {
  temperature_c?: number;
  humidity_pct?: number;
  precipitation_mm?: number;
  wind_speed_kmh?: number;
  weather_code?: number;
  condition_label?: string;
  source?: string;
  observed_at?: string;
}

export interface WeatherEvent {
  id: string;
  source_type: SourceType;
  source_handle: string;
  source_trust_score: number;
  title: string;
  content: string;
  hashtags: string[];
  event_category: EventCategory;
  ml_confidence: number;
  ml_keywords: string[];
  city: string;
  state: string;
  region: string;
  latitude: number;
  longitude: number;
  event_timestamp: string;
  ingested_at: string;
  media_type: "none" | "image" | "video";
  media_url: string | null;
  verification_status: VerificationStatus;
  credibility_score: number;
  fake_risk_reasons: string[];
  duplicate_of_id: string | null;
  similarity_score: number;
  severity: SeverityLevel;
  telemetry_snapshot: TelemetrySnapshot;
  admin_notes: string | null;
  marker_badge?: string;
}

export interface CityInfo {
  city: string;
  state: string;
  lat: number;
  lon: number;
  region: string;
  climate_zone: string;
}

export interface CityTelemetry extends TelemetrySnapshot {
  city: string;
  state: string;
  latitude: number;
  longitude: number;
}

export interface SourceConnector {
  id: string;
  name: string;
  source_type: SourceType;
  endpoint: string;
  status: "active" | "paused";
  last_run_at: string | null;
  total_ingested: number;
  last_run_count: number;
  avg_latency_ms: number;
  description: string;
}

export interface AnalyticsResponse {
  kpis: {
    total: number;
    verified: number;
    pending: number;
    flagged: number;
    duplicate: number;
    states_covered: number;
    avg_credibility: number;
    avg_ml_confidence: number;
  };
  by_category: Array<{
    category: EventCategory;
    count: number;
    severe: number;
    verified: number;
  }>;
  by_status: Record<VerificationStatus, number>;
  by_source: Record<SourceType, number>;
  top_states: Array<{
    state: string;
    count: number;
    verified: number;
    flagged: number;
    severe: number;
  }>;
  timeline: Array<{
    date: string;
    total: number;
    verified: number;
    flagged: number;
    duplicate: number;
  }>;
  top_hashtags: Array<{ tag: string; count: number }>;
  connectors: SourceConnector[];
}

export interface FilterState {
  date_from: string;
  date_to: string;
  category: string;
  state: string;
  city: string;
  status: string;
  source_type: string;
  hashtag: string;
  search: string;
}

export interface MLAnalyzeResponse {
  resolved_location: {
    city: string;
    state: string;
    region: string;
    climate_zone: string;
    latitude: number;
    longitude: number;
  };
  classification: {
    category: EventCategory;
    confidence: number;
    probabilities: Record<EventCategory, number>;
    keywords: string[];
  };
  credibility: {
    credibility_score: number;
    fake_risk_probability: number;
    verification_status: VerificationStatus;
    reasons: string[];
    severity: SeverityLevel;
  };
  duplicate_match: {
    duplicate_of_id: string;
    similarity_score: number;
    matched_city: string;
    matched_title: string;
  } | null;
  telemetry_reference: TelemetrySnapshot;
  model_version: string;
  cv_accuracy: number;
}

export interface AuditLog {
  id: number;
  actor: string;
  action: string;
  target_id: string | null;
  details: string;
  created_at: string;
}

export type SeasonId = "All" | "Summer" | "Monsoon" | "Post-Monsoon" | "Winter";

export interface HistoricalEvent {
  id: string;
  title: string;
  summary: string;
  season: "Summer" | "Monsoon" | "Post-Monsoon" | "Winter";
  event_category: EventCategory;
  event_date: string;
  month_num: number;
  city: string;
  state: string;
  region: string;
  latitude: number;
  longitude: number;
  source_name: string;
  source_url: string | null;
  record_kind: "archive_weather" | "disaster_impact";
  severity: SeverityLevel;
  deaths_reported: number;
  affected_reported: number;
  damage_summary: string;
  peak_temp_c: number | null;
  min_temp_c: number | null;
  rain_mm: number | null;
  wind_kmh: number | null;
}

export interface SeasonDefinition {
  id: "Summer" | "Monsoon" | "Post-Monsoon" | "Winter";
  label: string;
  months: number[];
  typical_hazards: string[];
  summary: string;
  precautions: {
    before: string[];
    during: string[];
    rescue_and_helplines: string[];
  };
}

export interface HistoricalResponse {
  items: HistoricalEvent[];
  kpis: {
    total_records: number;
    total_deaths: number;
    total_affected: number;
    states_affected: number;
    max_temp: number | null;
    min_temp: number | null;
    max_rain: number | null;
    max_wind: number | null;
  };
  monthly_timeline: Array<{ month: string; events: number; deaths: number }>;
  top_states: Array<{
    state: string;
    region: string;
    events: number;
    deaths: number;
    affected: number;
  }>;
  top_rescue_stations: Array<{ city: string; state: string; episodes: number }>;
  by_region: Array<{
    region: string;
    total: number;
    deaths: number;
    affected: number;
    categories: Array<{ category: EventCategory; count: number }>;
  }>;
  precautions: SeasonDefinition[];
}
