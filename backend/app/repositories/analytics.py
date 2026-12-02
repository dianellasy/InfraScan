"""PostgreSQL aggregate queries for InfraScan road-damage analytics."""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from math import floor
from uuid import UUID

from sqlalchemy import ColumnElement, Row, func, select
from sqlalchemy.orm import InstrumentedAttribute, Session

from app.models import (
    MODEL_CLASS_ISSUE_TYPES,
    DetectionRecord,
    InferenceJob,
    InferenceJobStatus,
    InputMedia,
    Issue,
    IssueStatus,
)
from app.schemas import (
    AnalyticsDashboardDTO,
    AnalyticsKPIsDTO,
    AnalyticsOverviewDTO,
    ClassConfidenceDTO,
    DailyTrendPointDTO,
    DamageDistributionDTO,
    GeographicAggregateDTO,
    ModelVersionCountDTO,
    PipelineTelemetryDTO,
    ReviewReasonCountDTO,
    RoadConditionDTO,
    SpatialHotspotDTO,
    StatusCountDTO,
    UrgentIssueDTO,
)

EVIDENCE_PATH_PREFIX = "/api/v1/evidence"
# ~220 m at the equator; groups nearby issues into corridor cells without Road rows.
GRID_SIZE_DEG = 0.002
HOTSPOT_PADDING_DEG = 0.001
MAX_HOTSPOTS = 10
MAX_URGENT_ISSUES = 5
LOW_CONFIDENCE_THRESHOLD = 0.5
SEVERITY_WEIGHTS: dict[str, int] = {"critical": 3, "moderate": 2, "minor": 1}


@dataclass(frozen=True)
class _OpenIssueCandidate:
    issue_id: UUID
    issue_type_code: str
    severity: str
    status: str
    latitude: float | None
    longitude: float | None
    last_seen_at: datetime


@dataclass
class _IssueAggregation:
    total_issues: int = 0
    open_critical_issues: int = 0
    located_issues: int = 0
    unlocated_issues: int = 0
    status_counts: Counter[str] = field(default_factory=Counter)
    reason_counts: Counter[str] = field(default_factory=Counter)
    matrix_counts: Counter[tuple[str, str]] = field(default_factory=Counter)
    surveyed_cells: set[tuple[float, float]] = field(default_factory=set)
    accuracy_values: list[float] = field(default_factory=list)
    cells: dict[tuple[float, float], list[tuple[str, str]]] = field(
        default_factory=lambda: defaultdict(list)
    )
    open_candidates: list[_OpenIssueCandidate] = field(default_factory=list)


@dataclass
class _TrendAggregation:
    daily_discovered: Counter[str] = field(default_factory=Counter)
    daily_resolved: Counter[str] = field(default_factory=Counter)


@dataclass
class _DetectionAggregation:
    total_detections: int = 0
    low_confidence_detections: int = 0
    all_confidences: list[float] = field(default_factory=list)
    daily_detections: Counter[str] = field(default_factory=Counter)
    counts_by_issue: Counter[UUID] = field(default_factory=Counter)
    best_evidence_by_issue: dict[UUID, tuple[float, UUID]] = field(default_factory=dict)
    confidences_by_type: dict[str, list[float]] = field(
        default_factory=lambda: defaultdict(list)
    )


@dataclass
class _JobAggregation:
    total_jobs: int = 0
    image_jobs: int = 0
    video_jobs: int = 0
    status_counts: Counter[str] = field(default_factory=Counter)
    version_counts: Counter[str] = field(default_factory=Counter)
    durations_sec: list[float] = field(default_factory=list)


def _evidence_url(media_id: UUID | None) -> str | None:
    return f"{EVIDENCE_PATH_PREFIX}/{media_id}" if media_id is not None else None


def _cell_origin(coord: float) -> float:
    return round(floor(coord / GRID_SIZE_DEG) * GRID_SIZE_DEG, 6)


def _cell_center(origin: float) -> float:
    return round(origin + GRID_SIZE_DEG / 2.0, 6)


def _pct(part: int, total: int) -> float:
    if total <= 0:
        return 0.0
    return round((part / total) * 100.0, 2)


def _utc_day(timestamp: datetime) -> str:
    return timestamp.astimezone(UTC).date().isoformat()


def _issue_clauses(
    from_date: datetime | None,
    to_date: datetime | None,
    issue_types: Sequence[str] | None = None,
    severities: Sequence[str] | None = None,
    statuses: Sequence[str] | None = None,
) -> list[ColumnElement[bool]]:
    clauses: list[ColumnElement[bool]] = []
    if from_date is not None:
        clauses.append(Issue.last_seen_at >= from_date)
    if to_date is not None:
        clauses.append(Issue.last_seen_at <= to_date)
    if issue_types:
        clauses.append(Issue.issue_type_code.in_(list(issue_types)))
    if severities:
        clauses.append(Issue.severity.in_(list(severities)))
    if statuses:
        clauses.append(Issue.status.in_(list(statuses)))
    return clauses


def _detection_ts_expr() -> ColumnElement[datetime]:
    return func.coalesce(DetectionRecord.observed_at, DetectionRecord.detected_at)


def _detection_date_clauses(
    from_date: datetime | None, to_date: datetime | None
) -> list[ColumnElement[bool]]:
    clauses: list[ColumnElement[bool]] = []
    ts_col = _detection_ts_expr()
    if from_date is not None:
        clauses.append(ts_col >= from_date)
    if to_date is not None:
        clauses.append(ts_col <= to_date)
    return clauses


def _job_date_clauses(
    from_date: datetime | None, to_date: datetime | None
) -> list[ColumnElement[bool]]:
    clauses: list[ColumnElement[bool]] = []
    if from_date is not None:
        clauses.append(InferenceJob.created_at >= from_date)
    if to_date is not None:
        clauses.append(InferenceJob.created_at <= to_date)
    return clauses


def _aggregate_issues(
    issue_rows: Sequence[Row], status_filtered: bool
) -> _IssueAggregation:
    """Summarise issues.

    Without an explicit status filter, hotspots rank only open issues (work still
    to do) and the damage matrix leaves out dismissed ones (not real damage).
    """
    summary = _IssueAggregation(total_issues=len(issue_rows))
    open_statuses = (IssueStatus.PENDING_REVIEW.value, IssueStatus.ACCEPTED.value)

    for (
        issue_id,
        issue_type,
        severity,
        status,
        review_reason,
        latitude,
        longitude,
        accuracy_m,
        last_seen_at,
    ) in issue_rows:
        summary.status_counts[status] += 1
        if review_reason:
            summary.reason_counts[review_reason] += 1
        if status_filtered or status != IssueStatus.DISMISSED.value:
            summary.matrix_counts[(issue_type, severity)] += 1
        if status in open_statuses:
            if severity == "critical":
                summary.open_critical_issues += 1
            summary.open_candidates.append(
                _OpenIssueCandidate(
                    issue_id=issue_id,
                    issue_type_code=issue_type,
                    severity=severity,
                    status=status,
                    latitude=latitude,
                    longitude=longitude,
                    last_seen_at=last_seen_at,
                )
            )
        if latitude is not None and longitude is not None:
            summary.located_issues += 1
            cell = (_cell_origin(latitude), _cell_origin(longitude))
            summary.surveyed_cells.add(cell)
            if status_filtered or status in open_statuses:
                summary.cells[cell].append((issue_type, severity))
            if accuracy_m is not None:
                summary.accuracy_values.append(float(accuracy_m))
        else:
            summary.unlocated_issues += 1

    return summary


def _aggregate_detections(detection_rows: Sequence[Row]) -> _DetectionAggregation:
    summary = _DetectionAggregation(total_detections=len(detection_rows))
    for det_ts, det_issue_id, det_class_id, confidence, evidence_id in detection_rows:
        summary.daily_detections[_utc_day(det_ts)] += 1
        summary.all_confidences.append(confidence)
        if confidence < LOW_CONFIDENCE_THRESHOLD:
            summary.low_confidence_detections += 1

        mapped_type = MODEL_CLASS_ISSUE_TYPES.get(det_class_id)
        type_key = mapped_type.value if mapped_type else f"class_{det_class_id}"
        summary.confidences_by_type[type_key].append(confidence)

        if det_issue_id is None:
            continue
        summary.counts_by_issue[det_issue_id] += 1
        if evidence_id is not None:
            prev = summary.best_evidence_by_issue.get(det_issue_id)
            if prev is None or confidence > prev[0]:
                summary.best_evidence_by_issue[det_issue_id] = (confidence, evidence_id)

    return summary


def _aggregate_jobs(job_rows: Sequence[Row]) -> _JobAggregation:
    summary = _JobAggregation(total_jobs=len(job_rows))
    for job_status, model_version, started_at, completed_at, content_type in job_rows:
        summary.status_counts[job_status] += 1
        summary.version_counts[model_version or "unassigned"] += 1
        if content_type.startswith("video/"):
            summary.video_jobs += 1
        else:
            summary.image_jobs += 1
        if started_at is not None and completed_at is not None:
            elapsed = (completed_at - started_at).total_seconds()
            if elapsed >= 0:
                summary.durations_sec.append(elapsed)
    return summary


def _build_hotspots(
    cells: dict[tuple[float, float], list[tuple[str, str]]],
) -> list[SpatialHotspotDTO]:
    scored: list[SpatialHotspotDTO] = []
    for (lat_origin, lon_origin), entries in cells.items():
        sev_counter = Counter(severity for _, severity in entries)
        type_counter = Counter(issue_type for issue_type, _ in entries)
        critical = sev_counter["critical"]
        moderate = sev_counter["moderate"]
        minor = sev_counter["minor"]
        score = (
            critical * SEVERITY_WEIGHTS["critical"]
            + moderate * SEVERITY_WEIGHTS["moderate"]
            + minor * SEVERITY_WEIGHTS["minor"]
        )
        scored.append(
            SpatialHotspotDTO(
                latitude=_cell_center(lat_origin),
                longitude=_cell_center(lon_origin),
                south=max(-90.0, round(lat_origin - HOTSPOT_PADDING_DEG, 6)),
                west=max(-180.0, round(lon_origin - HOTSPOT_PADDING_DEG, 6)),
                north=min(90.0, round(lat_origin + GRID_SIZE_DEG + HOTSPOT_PADDING_DEG, 6)),
                east=min(180.0, round(lon_origin + GRID_SIZE_DEG + HOTSPOT_PADDING_DEG, 6)),
                issue_count=len(entries),
                critical_count=critical,
                moderate_count=moderate,
                minor_count=minor,
                severity_score=score,
                dominant_type=type_counter.most_common(1)[0][0],
            )
        )
    scored.sort(key=lambda spot: (-spot.severity_score, -spot.issue_count, spot.latitude, spot.longitude))
    return scored[:MAX_HOTSPOTS]


def _build_urgent_issues(
    candidates: list[_OpenIssueCandidate],
    detections: _DetectionAggregation,
) -> list[UrgentIssueDTO]:
    ranked = sorted(
        candidates,
        key=lambda issue: (
            -SEVERITY_WEIGHTS.get(issue.severity, 0),
            -issue.last_seen_at.timestamp(),
        ),
    )
    return [
        UrgentIssueDTO(
            issue_id=issue.issue_id,
            issue_type_code=issue.issue_type_code,
            severity=issue.severity,
            status=issue.status,
            latitude=issue.latitude,
            longitude=issue.longitude,
            detection_count=detections.counts_by_issue[issue.issue_id],
            last_seen_at=issue.last_seen_at.astimezone(UTC),
            evidence_thumbnail_url=_evidence_url(
                detections.best_evidence_by_issue[issue.issue_id][1]
                if issue.issue_id in detections.best_evidence_by_issue
                else None
            ),
        )
        for issue in ranked[:MAX_URGENT_ISSUES]
    ]


def _build_pipeline_telemetry(
    issues: _IssueAggregation,
    detections: _DetectionAggregation,
    jobs: _JobAggregation,
) -> PipelineTelemetryDTO:
    avg_confidence = (
        round(sum(detections.all_confidences) / len(detections.all_confidences), 4)
        if detections.all_confidences
        else None
    )
    avg_accuracy = (
        round(sum(issues.accuracy_values) / len(issues.accuracy_values), 2)
        if issues.accuracy_values
        else None
    )
    avg_duration = (
        round(sum(jobs.durations_sec) / len(jobs.durations_sec), 2)
        if jobs.durations_sec
        else None
    )
    return PipelineTelemetryDTO(
        avg_confidence=avg_confidence,
        low_confidence_detections=detections.low_confidence_detections,
        low_confidence_rate=_pct(
            detections.low_confidence_detections, detections.total_detections
        ),
        located_issues=issues.located_issues,
        unlocated_issues=issues.unlocated_issues,
        avg_location_accuracy_m=avg_accuracy,
        image_jobs=jobs.image_jobs,
        video_jobs=jobs.video_jobs,
        avg_job_duration_seconds=avg_duration,
        model_versions=[
            ModelVersionCountDTO(model_version=ver, job_count=count)
            for ver, count in sorted(
                jobs.version_counts.items(), key=lambda pair: (-pair[1], pair[0])
            )
        ],
        confidence_by_type=[
            ClassConfidenceDTO(
                classification=cls_name,
                avg_confidence=round(sum(scores) / len(scores), 4),
                detection_count=len(scores),
            )
            for cls_name, scores in sorted(
                detections.confidences_by_type.items(), key=lambda pair: (-len(pair[1]), pair[0])
            )
        ],
    )


def _build_kpis(
    issues: _IssueAggregation,
    detections: _DetectionAggregation,
    jobs: _JobAggregation,
) -> AnalyticsKPIsDTO:
    resolved = issues.status_counts[IssueStatus.RESOLVED.value]
    dismissed = issues.status_counts[IssueStatus.DISMISSED.value]
    actionable_total = issues.total_issues - dismissed
    avg_detections = (
        round(detections.total_detections / issues.total_issues, 2)
        if issues.total_issues > 0
        else 0.0
    )
    return AnalyticsKPIsDTO(
        total_issues=issues.total_issues,
        open_critical_issues=issues.open_critical_issues,
        pending_review_issues=issues.status_counts[IssueStatus.PENDING_REVIEW.value],
        accepted_issues=issues.status_counts[IssueStatus.ACCEPTED.value],
        resolved_issues=resolved,
        dismissed_issues=dismissed,
        resolution_rate=_pct(resolved, actionable_total),
        total_detections=detections.total_detections,
        avg_detections_per_issue=avg_detections,
        total_jobs=jobs.total_jobs,
        completed_jobs=jobs.status_counts[InferenceJobStatus.COMPLETED.value],
        failed_jobs=jobs.status_counts[InferenceJobStatus.FAILED.value],
        surveyed_cells=len(issues.surveyed_cells),
    )


def _build_daily_trend(
    trend: _TrendAggregation, detections: _DetectionAggregation
) -> list[DailyTrendPointDTO]:
    all_days = sorted(
        trend.daily_discovered.keys()
        | trend.daily_resolved.keys()
        | detections.daily_detections.keys()
    )
    return [
        DailyTrendPointDTO(
            date=day,
            issues_discovered=trend.daily_discovered[day],
            issues_resolved=trend.daily_resolved[day],
            detections=detections.daily_detections[day],
        )
        for day in all_days
    ]


class AnalyticsRepository:
    """Read-only analytical aggregations over Issues, DetectionRecords, and Jobs."""

    def __init__(self, session: Session) -> None:
        self._session = session

    def overview(
        self, from_date: datetime | None = None, to_date: datetime | None = None
    ) -> AnalyticsOverviewDTO:
        rows = self._session.execute(
            select(Issue.severity, Issue.latitude, Issue.longitude).where(
                *_issue_clauses(from_date, to_date)
            )
        ).all()

        severity_counts: dict[str, int] = {}
        cells: set[tuple[float, float]] = set()
        for severity, latitude, longitude in rows:
            severity_counts[severity] = severity_counts.get(severity, 0) + 1
            if latitude is not None and longitude is not None:
                cells.add((_cell_origin(latitude), _cell_origin(longitude)))

        return AnalyticsOverviewDTO(
            surveyed_road_segments=len(cells),
            unique_detections=len(rows),
            severity_distribution=severity_counts,
        )

    def road_conditions(
        self,
        from_date: datetime | None = None,
        to_date: datetime | None = None,
        severity: str | None = None,
    ) -> list[RoadConditionDTO]:
        return []

    def geographic(
        self,
        from_date: datetime | None = None,
        to_date: datetime | None = None,
        classification: str | None = None,
        severity: str | None = None,
        min_latitude: float | None = None,
        min_longitude: float | None = None,
        max_latitude: float | None = None,
        max_longitude: float | None = None,
    ) -> list[GeographicAggregateDTO]:
        clauses: list[ColumnElement[bool]] = [
            *_issue_clauses(
                from_date,
                to_date,
                issue_types=[classification] if classification else None,
                severities=[severity] if severity else None,
            ),
            Issue.latitude.is_not(None),
            Issue.longitude.is_not(None),
        ]
        if min_latitude is not None:
            clauses.append(Issue.latitude >= min_latitude)
        if max_latitude is not None:
            clauses.append(Issue.latitude <= max_latitude)
        if min_longitude is not None:
            clauses.append(Issue.longitude >= min_longitude)
        if max_longitude is not None:
            clauses.append(Issue.longitude <= max_longitude)

        rows = self._session.execute(
            select(
                Issue.latitude,
                Issue.longitude,
                Issue.issue_type_code,
                Issue.severity,
            ).where(*clauses)
        ).all()

        buckets: Counter[tuple[float, float, str, str]] = Counter()
        for latitude, longitude, issue_type, sev in rows:
            if latitude is None or longitude is None:
                continue
            buckets[(_cell_origin(latitude), _cell_origin(longitude), issue_type, sev)] += 1

        return [
            GeographicAggregateDTO(
                latitude=_cell_center(lat_origin),
                longitude=_cell_center(lon_origin),
                detection_count=count,
                classification=issue_type,
                severity=sev,
            )
            for (lat_origin, lon_origin, issue_type, sev), count in sorted(
                buckets.items(), key=lambda entry: (-entry[1], entry[0])
            )
        ]

    def damage_distribution(
        self, from_date: datetime | None = None, to_date: datetime | None = None
    ) -> list[DamageDistributionDTO]:
        rows = self._session.execute(
            select(
                Issue.issue_type_code,
                Issue.severity,
                func.count(Issue.issue_id),
            )
            .where(*_issue_clauses(from_date, to_date))
            .group_by(Issue.issue_type_code, Issue.severity)
        ).all()

        total = sum(count for _, _, count in rows)
        items = [
            DamageDistributionDTO(
                classification=issue_type,
                severity=sev,
                detection_count=count,
                percentage=_pct(count, total),
            )
            for issue_type, sev, count in rows
        ]
        items.sort(key=lambda item: (-item.detection_count, item.classification, item.severity))
        return items

    def _fetch_filtered_issues(
        self,
        from_date: datetime | None,
        to_date: datetime | None,
        issue_types: Sequence[str] | None,
        severities: Sequence[str] | None,
        statuses: Sequence[str] | None,
    ) -> Sequence[Row]:
        clauses = _issue_clauses(
            from_date,
            to_date,
            issue_types=issue_types,
            severities=severities,
            statuses=statuses,
        )
        return self._session.execute(
            select(
                Issue.issue_id,
                Issue.issue_type_code,
                Issue.severity,
                Issue.status,
                Issue.review_reason,
                Issue.latitude,
                Issue.longitude,
                Issue.location_accuracy_m,
                Issue.last_seen_at,
            ).where(*clauses)
        ).all()

    def _fetch_trend(
        self,
        from_date: datetime | None,
        to_date: datetime | None,
        issue_clauses: Sequence[ColumnElement[bool]],
    ) -> _TrendAggregation:
        """Count each event by its own date, not by when the issue was last seen."""

        def days(
            timestamp: InstrumentedAttribute[datetime], *clauses: ColumnElement[bool]
        ) -> Counter[str]:
            window = list(clauses)
            if from_date is not None:
                window.append(timestamp >= from_date)
            if to_date is not None:
                window.append(timestamp <= to_date)
            rows = self._session.scalars(
                select(timestamp).where(*issue_clauses, *window)
            )
            return Counter(_utc_day(value) for value in rows)

        return _TrendAggregation(
            daily_discovered=days(Issue.first_seen_at),
            daily_resolved=days(
                Issue.updated_at, Issue.status == IssueStatus.RESOLVED.value
            ),
        )

    def _fetch_filtered_detections(
        self,
        from_date: datetime | None,
        to_date: datetime | None,
        issue_clauses: Sequence[ColumnElement[bool]],
    ) -> Sequence[Row]:
        det_clauses = list(_detection_date_clauses(from_date, to_date))
        if issue_clauses:
            # The date window applies to the detection itself, not to its issue.
            det_clauses.append(
                DetectionRecord.issue_id.in_(
                    select(Issue.issue_id).where(*issue_clauses)
                )
            )

        return self._session.execute(
            select(
                _detection_ts_expr(),
                DetectionRecord.issue_id,
                DetectionRecord.issue_type,
                DetectionRecord.confidence,
                DetectionRecord.evidence_media,
            ).where(*det_clauses)
        ).all()

    def dashboard(
        self,
        from_date: datetime | None = None,
        to_date: datetime | None = None,
        issue_types: Sequence[str] | None = None,
        severities: Sequence[str] | None = None,
        statuses: Sequence[str] | None = None,
    ) -> AnalyticsDashboardDTO:
        issue_rows = self._fetch_filtered_issues(
            from_date, to_date, issue_types, severities, statuses
        )
        # Type, severity, and status filters without the date window.
        cross_filters = _issue_clauses(
            None,
            None,
            issue_types=issue_types,
            severities=severities,
            statuses=statuses,
        )
        det_rows = self._fetch_filtered_detections(from_date, to_date, cross_filters)
        job_rows = self._session.execute(
            select(
                InferenceJob.status,
                InferenceJob.model_version,
                InferenceJob.started_at,
                InferenceJob.completed_at,
                InputMedia.content_type,
            )
            .join(InputMedia, InferenceJob.input_media_id == InputMedia.media_id)
            .where(*_job_date_clauses(from_date, to_date))
        ).all()

        issues = _aggregate_issues(issue_rows, status_filtered=bool(statuses))
        trend = self._fetch_trend(from_date, to_date, cross_filters)
        matrix_total = sum(issues.matrix_counts.values())
        detections = _aggregate_detections(det_rows)
        jobs = _aggregate_jobs(job_rows)

        return AnalyticsDashboardDTO(
            kpis=_build_kpis(issues, detections, jobs),
            status_breakdown=[
                StatusCountDTO(
                    status=st.value,
                    count=issues.status_counts[st.value],
                    percentage=_pct(issues.status_counts[st.value], issues.total_issues),
                )
                for st in IssueStatus
            ],
            review_reasons=[
                ReviewReasonCountDTO(reason=reason, count=count)
                for reason, count in sorted(
                    issues.reason_counts.items(), key=lambda pair: (-pair[1], pair[0])
                )
            ],
            damage_matrix=[
                DamageDistributionDTO(
                    classification=issue_type,
                    severity=sev,
                    detection_count=count,
                    percentage=_pct(count, matrix_total),
                )
                for (issue_type, sev), count in sorted(
                    issues.matrix_counts.items(), key=lambda pair: (-pair[1], pair[0])
                )
            ],
            daily_trend=_build_daily_trend(trend, detections),
            hotspots=_build_hotspots(issues.cells),
            pipeline_telemetry=_build_pipeline_telemetry(issues, detections, jobs),
            urgent_issues=_build_urgent_issues(issues.open_candidates, detections),
        )
