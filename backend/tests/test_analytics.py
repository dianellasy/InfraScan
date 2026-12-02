"""Analytics repository, service, and HTTP route tests (PostgreSQL)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.api.errors import register_exception_handlers
from app.api.v1.router import api_router
from app.models import (
    DetectionRecord,
    EvidenceMedia,
    InferenceJob,
    InferenceJobStatus,
    InputMedia,
    Issue,
    IssueReviewReason,
    IssueStatus,
    IssueTypeCode,
)
from app.services.inference_jobs import DatabaseInfraScanService
from auth_support import auth_headers, developer


class NoopQueue:
    def enqueue(self, job_id: UUID) -> None:
        raise AssertionError("Analytics reads must not enqueue work")


@pytest.fixture
def client(session_factory: sessionmaker[Session]) -> TestClient:
    app = FastAPI()
    app.state.infrascan_service = DatabaseInfraScanService(session_factory, NoopQueue())
    register_exception_handlers(app)
    app.include_router(api_router, prefix="/api/v1")
    return TestClient(app, headers=developer())


def _seed_sample_data(session_factory: sessionmaker[Session]) -> tuple[datetime, datetime, UUID]:
    now = datetime(2026, 11, 20, 12, 0, tzinfo=UTC)
    old = now - timedelta(days=20)

    with session_factory() as session, session.begin():
        img_media = InputMedia(
            media_id=uuid4(),
            object_storage_key="input/upload/sample.jpg",
            content_type="image/jpeg",
            filename="sample.jpg",
        )
        vid_media = InputMedia(
            media_id=uuid4(),
            object_storage_key="input/upload/dashcam.mp4",
            content_type="video/mp4",
            filename="dashcam.mp4",
        )
        session.add_all([img_media, vid_media])

        job_ok = InferenceJob(
            job_id=uuid4(),
            input_media_id=img_media.media_id,
            status=InferenceJobStatus.COMPLETED.value,
            model_version="v1",
            created_at=now,
            started_at=now,
            completed_at=now + timedelta(seconds=2),
            captured_at=now,
            latitude=Decimal("33.8025"),
            longitude=Decimal("-117.9932"),
        )
        job_fail = InferenceJob(
            job_id=uuid4(),
            input_media_id=vid_media.media_id,
            status=InferenceJobStatus.FAILED.value,
            model_version="v1",
            created_at=old,
            captured_at=old,
            latitude=Decimal("33.8353"),
            longitude=Decimal("-117.9145"),
        )
        session.add_all([job_ok, job_fail])

        evidence = EvidenceMedia(
            media_id=uuid4(),
            job_id=job_ok.job_id,
            object_storage_key="evidence/annotated.jpg",
            content_type="image/jpeg",
            filename="annotated.jpg",
        )
        session.add(evidence)

        issue_crit = Issue(
            issue_id=uuid4(),
            issue_type_code=IssueTypeCode.POTHOLE.value,
            severity="critical",
            status=IssueStatus.ACCEPTED.value,
            latitude=33.8025,
            longitude=-117.9932,
            location_accuracy_m=4.5,
            first_seen_at=now,
            last_seen_at=now,
        )
        issue_review = Issue(
            issue_id=uuid4(),
            issue_type_code=IssueTypeCode.ALLIGATOR_CRACK.value,
            severity="moderate",
            status=IssueStatus.PENDING_REVIEW.value,
            review_reason=IssueReviewReason.TYPE_CONFLICT.value,
            latitude=33.8026,
            longitude=-117.9931,
            location_accuracy_m=5.5,
            first_seen_at=now,
            last_seen_at=now,
        )
        issue_resolved = Issue(
            issue_id=uuid4(),
            issue_type_code=IssueTypeCode.LONGITUDINAL_CRACK.value,
            severity="minor",
            status=IssueStatus.RESOLVED.value,
            latitude=33.8353,
            longitude=-117.9145,
            first_seen_at=old,
            last_seen_at=old,
            updated_at=old,
        )
        session.add_all([issue_crit, issue_review, issue_resolved])

        session.add_all(
            [
                DetectionRecord(
                    job_id=job_ok.job_id,
                    issue_id=issue_crit.issue_id,
                    issue_type=3,
                    evidence_media=evidence.media_id,
                    confidence=0.92,
                    severity="critical",
                    bounding_box=[10.0, 10.0, 100.0, 100.0],
                    detected_at=now,
                    observed_at=now,
                ),
                DetectionRecord(
                    job_id=job_ok.job_id,
                    issue_id=issue_crit.issue_id,
                    issue_type=3,
                    evidence_media=evidence.media_id,
                    confidence=0.88,
                    severity="critical",
                    bounding_box=[12.0, 12.0, 98.0, 98.0],
                    detected_at=now,
                    observed_at=now,
                ),
                DetectionRecord(
                    job_id=job_ok.job_id,
                    issue_id=issue_review.issue_id,
                    issue_type=2,
                    confidence=0.45,
                    severity="moderate",
                    bounding_box=[20.0, 20.0, 80.0, 80.0],
                    detected_at=now,
                    observed_at=now,
                ),
            ]
        )

    return old, now, evidence.media_id


def test_analytics_empty_database(client: TestClient) -> None:
    overview = client.get("/api/v1/analytics/overview")
    assert overview.status_code == 200
    assert overview.json() == {
        "surveyed_road_segments": 0,
        "unique_detections": 0,
        "severity_distribution": {},
    }

    dashboard = client.get("/api/v1/analytics/dashboard")
    assert dashboard.status_code == 200
    body = dashboard.json()
    assert body["kpis"]["total_issues"] == 0
    assert body["kpis"]["resolution_rate"] == 0.0
    assert body["hotspots"] == []
    assert body["daily_trend"] == []
    assert body["urgent_issues"] == []
    assert body["pipeline_telemetry"]["avg_confidence"] is None


def test_analytics_dashboard_and_legacy_endpoints(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    _old, now, evidence_id = _seed_sample_data(session_factory)

    resp = client.get("/api/v1/analytics/dashboard")
    assert resp.status_code == 200
    payload = resp.json()

    kpis = payload["kpis"]
    assert kpis["total_issues"] == 3
    assert kpis["open_critical_issues"] == 1
    assert kpis["pending_review_issues"] == 1
    assert kpis["accepted_issues"] == 1
    assert kpis["resolved_issues"] == 1
    assert kpis["total_detections"] == 3
    assert kpis["avg_detections_per_issue"] == 1.0
    assert kpis["total_jobs"] == 2
    assert kpis["completed_jobs"] == 1
    assert kpis["failed_jobs"] == 1
    assert kpis["surveyed_cells"] == 2

    telemetry = payload["pipeline_telemetry"]
    assert telemetry["avg_confidence"] == 0.75
    assert telemetry["low_confidence_detections"] == 1
    assert telemetry["located_issues"] == 3
    assert telemetry["unlocated_issues"] == 0
    assert telemetry["avg_location_accuracy_m"] == 5.0
    assert telemetry["image_jobs"] == 1
    assert telemetry["video_jobs"] == 1
    assert telemetry["avg_job_duration_seconds"] == 2.0
    assert telemetry["model_versions"] == [{"model_version": "v1", "job_count": 2}]

    urgent = payload["urgent_issues"]
    assert len(urgent) == 2
    assert urgent[0]["severity"] == "critical"
    assert urgent[0]["detection_count"] == 2
    assert urgent[0]["evidence_thumbnail_url"] == f"/api/v1/evidence/{evidence_id}"

    filtered = client.get(
        "/api/v1/analytics/dashboard",
        params={"issue_type": ["pothole"], "severity": ["critical"]},
    )
    assert filtered.status_code == 200
    filtered_body = filtered.json()
    assert filtered_body["kpis"]["total_issues"] == 1
    assert filtered_body["kpis"]["total_detections"] == 2
    assert len(filtered_body["urgent_issues"]) == 1
    assert len(filtered_body["hotspots"]) == 1

    filtered_empty = client.get(
        "/api/v1/analytics/dashboard",
        params={"issue_type": ["transverse_crack"]},
    )
    assert filtered_empty.status_code == 200
    assert filtered_empty.json()["kpis"]["total_issues"] == 0
    assert filtered_empty.json()["kpis"]["total_detections"] == 0
    assert filtered_empty.json()["hotspots"] == []

    recent = client.get(
        "/api/v1/analytics/dashboard",
        params={"from_date": (now - timedelta(days=1)).isoformat()},
    )
    assert recent.status_code == 200
    assert recent.json()["kpis"]["total_issues"] == 2
    assert recent.json()["kpis"]["resolved_issues"] == 0

    geo = client.get(
        "/api/v1/analytics/geographic",
        params={"classification": "pothole", "min_latitude": 33.7, "max_latitude": 33.82},
    )
    assert geo.status_code == 200
    assert len(geo.json()) == 1
    assert geo.json()[0]["classification"] == "pothole"
    assert geo.json()[0]["detection_count"] == 1

    dist = client.get("/api/v1/analytics/damage-distribution")
    assert dist.status_code == 200
    assert sum(row["detection_count"] for row in dist.json()) == 3

    forbidden = client.get(
        "/api/v1/analytics/dashboard", headers=auth_headers(role="city_engineer")
    )
    assert forbidden.status_code == 403


WINDOW_END = datetime(2026, 11, 20, 12, 0, tzinfo=UTC)


def _issue(status: IssueStatus, latitude: float, **overrides) -> Issue:
    values = {
        "issue_id": uuid4(),
        "issue_type_code": IssueTypeCode.POTHOLE.value,
        "severity": "critical",
        "status": status.value,
        "latitude": latitude,
        "longitude": -117.99,
        "first_seen_at": WINDOW_END,
        "last_seen_at": WINDOW_END,
        "updated_at": WINDOW_END,
    }
    values.update(overrides)
    return Issue(**values)


def _add(session_factory: sessionmaker[Session], *rows: object) -> None:
    with session_factory() as session, session.begin():
        session.add_all(rows)


def _dashboard(client: TestClient, **params: object) -> dict:
    response = client.get("/api/v1/analytics/dashboard", params=params)
    assert response.status_code == 200, response.text
    return response.json()


def test_hotspots_rank_only_open_issues(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    _add(
        session_factory,
        _issue(IssueStatus.ACCEPTED, 33.8001),
        _issue(IssueStatus.PENDING_REVIEW, 33.8001),
        _issue(IssueStatus.DISMISSED, 33.8001),
        _issue(IssueStatus.RESOLVED, 33.8101),
        _issue(IssueStatus.DISMISSED, 33.8201),
    )

    body = _dashboard(client)

    assert [(spot["issue_count"], spot["severity_score"]) for spot in body["hotspots"]] == [(2, 6)]
    # Every located issue still counts as surveyed ground.
    assert body["kpis"]["surveyed_cells"] == 3


def test_hotspots_follow_an_explicit_status_filter(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    _add(
        session_factory,
        _issue(IssueStatus.ACCEPTED, 33.8001),
        _issue(IssueStatus.RESOLVED, 33.8101),
    )

    body = _dashboard(client, status=["resolved"])

    assert [spot["issue_count"] for spot in body["hotspots"]] == [1]
    assert body["hotspots"][0]["south"] > 33.805


def test_damage_matrix_leaves_out_dismissed_issues_unless_selected(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    _add(
        session_factory,
        _issue(IssueStatus.ACCEPTED, 33.8001),
        _issue(IssueStatus.RESOLVED, 33.8101),
        _issue(IssueStatus.DISMISSED, 33.8201),
    )

    default = _dashboard(client)["damage_matrix"]
    assert [(row["detection_count"], row["percentage"]) for row in default] == [(2, 100.0)]

    selected = _dashboard(client, status=["dismissed"])["damage_matrix"]
    assert [(row["detection_count"], row["percentage"]) for row in selected] == [(1, 100.0)]


def test_daily_trend_stays_inside_the_date_window(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    long_ago = WINDOW_END - timedelta(days=40)
    _add(
        session_factory,
        # Found long ago and seen again inside the window: not a new discovery.
        _issue(IssueStatus.ACCEPTED, 33.8001, first_seen_at=long_ago),
        # Found inside the window and seen again after it: still a discovery in it.
        _issue(
            IssueStatus.ACCEPTED,
            33.8101,
            first_seen_at=WINDOW_END - timedelta(days=2),
            last_seen_at=WINDOW_END + timedelta(days=5),
        ),
        # Last seen before the window, resolved inside it.
        _issue(
            IssueStatus.RESOLVED,
            33.8201,
            first_seen_at=long_ago,
            last_seen_at=long_ago,
            updated_at=WINDOW_END - timedelta(days=1),
        ),
        # Resolved after the window.
        _issue(IssueStatus.RESOLVED, 33.8301, updated_at=WINDOW_END + timedelta(days=3)),
    )

    trend = _dashboard(
        client,
        from_date=(WINDOW_END - timedelta(days=7)).isoformat(),
        to_date=WINDOW_END.isoformat(),
    )["daily_trend"]

    assert [(p["date"], p["issues_discovered"], p["issues_resolved"]) for p in trend] == [
        ("2026-11-18", 1, 0),
        ("2026-11-19", 0, 1),
        ("2026-11-20", 1, 0),
    ]


def test_filtered_trend_keeps_detections_of_issues_seen_again_later(
    client: TestClient, session_factory: sessionmaker[Session]
) -> None:
    media = InputMedia(
        media_id=uuid4(),
        object_storage_key="input/upload/later.jpg",
        content_type="image/jpeg",
        filename="later.jpg",
    )
    job = InferenceJob(
        job_id=uuid4(),
        input_media_id=media.media_id,
        status=InferenceJobStatus.COMPLETED.value,
        model_version="v1",
        created_at=WINDOW_END,
        captured_at=WINDOW_END,
        latitude=Decimal("33.8001"),
        longitude=Decimal("-117.99"),
    )
    issue = _issue(IssueStatus.ACCEPTED, 33.8001, last_seen_at=WINDOW_END + timedelta(days=5))
    _add(session_factory, media)
    _add(session_factory, job, issue)
    _add(
        session_factory,
        DetectionRecord(
            job_id=job.job_id,
            issue_id=issue.issue_id,
            issue_type=3,
            confidence=0.9,
            severity="critical",
            bounding_box=[1.0, 1.0, 2.0, 2.0],
            detected_at=WINDOW_END,
            observed_at=WINDOW_END,
        ),
    )

    body = _dashboard(client, to_date=WINDOW_END.isoformat(), severity=["critical"])

    assert [(p["date"], p["detections"]) for p in body["daily_trend"]] == [("2026-11-20", 1)]
