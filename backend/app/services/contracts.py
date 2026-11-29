from datetime import datetime
from typing import BinaryIO, Protocol
from uuid import UUID

from fastapi import UploadFile

from app.authorization import JobAccess
from app.schemas import (
    AnalyticsDashboardDTO,
    AnalyticsOverviewDTO,
    BoundingBox,
    DamageDistributionDTO,
    DetectionDTO,
    DetectionEvidenceDTO,
    DirectUploadTicket,
    GeographicAggregateDTO,
    InferenceJobAccepted,
    InferenceJobDTO,
    InferenceMetadata,
    InferenceSubmissionMetadata,
    IssueCreate,
    IssueDTO,
    IssueFeatureCollection,
    IssueFilters,
    IssueUpdate,
    Page,
    RoadConditionDTO,
    RoadDTO,
)
from app.services.issues import EvidenceImage, EvidenceUnavailableError  # noqa: F401


class SubmissionDependencyUnavailableError(Exception):
    """A required storage, persistence, or queue dependency is unavailable."""


class UploadNotFoundError(LookupError):
    """No uploaded object exists for this caller's upload ID."""


class UploadAlreadySubmittedError(Exception):
    """A job already uses this upload ID."""


class UploadTooLargeError(ValueError):
    """The uploaded object is larger than the contract allows."""

    def __init__(self, size_bytes: int) -> None:
        super().__init__(size_bytes)
        self.size_bytes = size_bytes


class DetectionNotFoundError(LookupError):
    """No detection exists for the requested detection ID."""


class JobNotFoundError(LookupError):
    """No inference job the caller may access exists for the requested job ID."""


class IssueNotFoundError(LookupError):
    """No Issue exists for the requested issue ID."""


class EvidenceNotFoundError(LookupError):
    """No evidence image the caller may access exists for the requested media ID."""


class InfraScanService(Protocol):
    """Application service behind the HTTP API.

    Methods taking a `JobAccess` must hide jobs, detections, and evidence it does
    not cover exactly as if they did not exist (callers answer 404), never with
    a distinct "forbidden" outcome.
    """

    async def submit_inference(
        self, file: UploadFile, metadata: InferenceSubmissionMetadata, user_id: UUID
    ) -> InferenceJobAccepted:
        """Accept one image without waiting for inference.

        Implementations must store the media, create and commit the application
        job with its metadata, media reference, and owner `user_id` (the
        verified user ID from the access token, never client input), then enqueue work
        using that job ID. The job must be committed before a worker can
        consume it. Dispatch failures must be handled explicitly by the
        implementation.
        """
        ...

    async def create_direct_upload(
        self, content_type: str, size_bytes: int, user_id: UUID
    ) -> DirectUploadTicket:
        """Sign a short-lived URL for the browser to upload one file to storage."""
        ...

    async def fetch_direct_upload(
        self, upload_id: UUID, content_type: str, user_id: UUID, max_bytes: int
    ) -> tuple[BinaryIO, int]:
        """Local copy (and size) of the caller's uploaded object, for validation.

        Raises UploadNotFoundError, UploadAlreadySubmittedError, or
        UploadTooLargeError (after deleting the object).
        """
        ...

    async def discard_direct_upload(
        self, upload_id: UUID, content_type: str, user_id: UUID
    ) -> None:
        """Delete an uploaded object that failed validation."""
        ...

    async def submit_direct_upload(
        self,
        upload_id: UUID,
        content_type: str,
        filename: str | None,
        metadata: InferenceSubmissionMetadata,
        user_id: UUID,
    ) -> InferenceJobAccepted:
        """Commit and publish a job for an already uploaded, validated object."""
        ...

    async def list_issue_map(
        self, bbox: BoundingBox, filters: IssueFilters, limit: int, access: JobAccess
    ) -> IssueFeatureCollection:
        """Located Issues in `bbox` as GeoJSON, one Feature per Issue.

        Returns at most `limit` features (most severe, then most recently seen,
        first) and reports in `meta` whether more Issues matched.
        """
        ...

    async def list_issues(
        self,
        filters: IssueFilters,
        bbox: BoundingBox | None,
        page: int,
        page_size: int,
        access: JobAccess,
    ) -> Page[IssueDTO]: ...

    async def get_issue(self, issue_id: UUID, access: JobAccess) -> IssueDTO: ...

    async def list_issue_detections(
        self, issue_id: UUID, page: int, page_size: int, access: JobAccess
    ) -> Page[DetectionDTO]: ...

    async def get_evidence_image(
        self, media_id: UUID, access: JobAccess
    ) -> EvidenceImage: ...

    async def create_issue(self, issue: IssueCreate) -> IssueDTO: ...

    async def update_issue(
        self, issue_id: UUID, update: IssueUpdate, reviewer_id: UUID, access: JobAccess
    ) -> IssueDTO:
        """Record a reviewer's decision; raises IssueNotFoundError."""
        ...

    async def list_review_queue(
        self, page: int, page_size: int, access: JobAccess
    ) -> Page[IssueDTO]: ...

    async def list_jobs(
        self,
        page: int,
        page_size: int,
        status: str | None,
        submitted_after: datetime | None,
        submitted_before: datetime | None,
        access: JobAccess,
    ) -> Page[InferenceJobDTO]: ...

    async def get_job(self, job_id: UUID, access: JobAccess) -> InferenceJobDTO: ...

    async def list_job_detections(
        self, job_id: UUID, page: int, page_size: int, access: JobAccess
    ) -> Page[DetectionDTO]: ...

    async def list_roads(
        self,
        page: int,
        page_size: int,
        min_latitude: float | None,
        min_longitude: float | None,
        max_latitude: float | None,
        max_longitude: float | None,
    ) -> Page[RoadDTO]: ...

    async def get_road(self, road_id: UUID) -> RoadDTO: ...

    async def list_road_issues(
        self, road_id: UUID, page: int, page_size: int
    ) -> Page[DetectionDTO]: ...

    async def list_detections(
        self,
        page: int,
        page_size: int,
        classification: str | None,
        severity: str | None,
        confidence_min: float | None,
        confidence_max: float | None,
        detected_after: datetime | None,
        detected_before: datetime | None,
        min_latitude: float | None,
        min_longitude: float | None,
        max_latitude: float | None,
        max_longitude: float | None,
    ) -> Page[DetectionDTO]: ...

    async def get_detection(self, detection_id: UUID) -> DetectionDTO:
        """Raises DetectionNotFoundError."""
        ...

    async def get_detection_evidence(
        self, detection_id: UUID
    ) -> DetectionEvidenceDTO: ...

    async def get_analytics_overview(
        self, from_date: datetime | None, to_date: datetime | None
    ) -> AnalyticsOverviewDTO: ...

    async def get_road_conditions(
        self, from_date: datetime | None, to_date: datetime | None, severity: str | None
    ) -> list[RoadConditionDTO]: ...

    async def get_geographic_analytics(
        self,
        from_date: datetime | None,
        to_date: datetime | None,
        classification: str | None,
        severity: str | None,
        min_latitude: float | None,
        min_longitude: float | None,
        max_latitude: float | None,
        max_longitude: float | None,
    ) -> list[GeographicAggregateDTO]: ...

    async def get_damage_distribution(
        self, from_date: datetime | None, to_date: datetime | None
    ) -> list[DamageDistributionDTO]: ...

    async def get_analytics_dashboard(
        self,
        from_date: datetime | None,
        to_date: datetime | None,
        issue_types: list[str] | None = None,
        severities: list[str] | None = None,
        statuses: list[str] | None = None,
    ) -> AnalyticsDashboardDTO: ...
