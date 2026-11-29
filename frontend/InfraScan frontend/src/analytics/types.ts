export interface AnalyticsKPIs {
  total_issues: number;
  open_critical_issues: number;
  pending_review_issues: number;
  accepted_issues: number;
  resolved_issues: number;
  dismissed_issues: number;
  resolution_rate: number;
  total_detections: number;
  avg_detections_per_issue: number;
  total_jobs: number;
  completed_jobs: number;
  failed_jobs: number;
  surveyed_cells: number;
}

export interface StatusCount {
  status: string;
  count: number;
  percentage: number;
}

export interface ReviewReasonCount {
  reason: string;
  count: number;
}

export interface DamageMatrixEntry {
  classification: string;
  severity: string;
  detection_count: number;
  percentage: number;
}

export interface DailyTrendPoint {
  date: string;
  issues_discovered: number;
  issues_resolved: number;
  detections: number;
}

export interface SpatialHotspot {
  latitude: number;
  longitude: number;
  south: number;
  west: number;
  north: number;
  east: number;
  issue_count: number;
  critical_count: number;
  moderate_count: number;
  minor_count: number;
  severity_score: number;
  dominant_type: string;
}

export interface ModelVersionCount {
  model_version: string;
  job_count: number;
}

export interface ClassConfidence {
  classification: string;
  avg_confidence: number;
  detection_count: number;
}

export interface PipelineTelemetry {
  avg_confidence: number | null;
  low_confidence_detections: number;
  low_confidence_rate: number;
  located_issues: number;
  unlocated_issues: number;
  avg_location_accuracy_m: number | null;
  image_jobs: number;
  video_jobs: number;
  avg_job_duration_seconds: number | null;
  model_versions: ModelVersionCount[];
  confidence_by_type: ClassConfidence[];
}

export interface UrgentIssue {
  issue_id: string;
  issue_type_code: string;
  severity: string;
  status: string;
  latitude: number | null;
  longitude: number | null;
  detection_count: number;
  last_seen_at: string;
  evidence_thumbnail_url: string | null;
}

export interface AnalyticsDashboard {
  kpis: AnalyticsKPIs;
  status_breakdown: StatusCount[];
  review_reasons: ReviewReasonCount[];
  damage_matrix: DamageMatrixEntry[];
  daily_trend: DailyTrendPoint[];
  hotspots: SpatialHotspot[];
  pipeline_telemetry: PipelineTelemetry;
  urgent_issues: UrgentIssue[];
}

export interface AnalyticsFilters {
  fromDate: string;
  toDate: string;
  issueTypes: string[];
  severities: string[];
  statuses: string[];
}
