"""Blocking Analytics queries; callers run these in Starlette's thread pool."""

from __future__ import annotations

from collections.abc import Callable, Sequence
from datetime import datetime

from sqlalchemy.orm import Session

from app.repositories import AnalyticsRepository
from app.schemas import (
    AnalyticsDashboardDTO,
    AnalyticsOverviewDTO,
    DamageDistributionDTO,
    GeographicAggregateDTO,
    RoadConditionDTO,
)


class AnalyticsQueries:
    """Short-lived-session wrapper around `AnalyticsRepository`."""

    def __init__(self, session_factory: Callable[[], Session]) -> None:
        self._session_factory = session_factory

    def overview(
        self, from_date: datetime | None, to_date: datetime | None
    ) -> AnalyticsOverviewDTO:
        with self._session_factory() as session:
            return AnalyticsRepository(session).overview(from_date, to_date)

    def road_conditions(
        self, from_date: datetime | None, to_date: datetime | None, severity: str | None
    ) -> list[RoadConditionDTO]:
        with self._session_factory() as session:
            return AnalyticsRepository(session).road_conditions(
                from_date, to_date, severity
            )

    def geographic(
        self,
        from_date: datetime | None,
        to_date: datetime | None,
        classification: str | None,
        severity: str | None,
        min_latitude: float | None,
        min_longitude: float | None,
        max_latitude: float | None,
        max_longitude: float | None,
    ) -> list[GeographicAggregateDTO]:
        with self._session_factory() as session:
            return AnalyticsRepository(session).geographic(
                from_date,
                to_date,
                classification,
                severity,
                min_latitude,
                min_longitude,
                max_latitude,
                max_longitude,
            )

    def damage_distribution(
        self, from_date: datetime | None, to_date: datetime | None
    ) -> list[DamageDistributionDTO]:
        with self._session_factory() as session:
            return AnalyticsRepository(session).damage_distribution(from_date, to_date)

    def dashboard(
        self,
        from_date: datetime | None,
        to_date: datetime | None,
        issue_types: Sequence[str] | None = None,
        severities: Sequence[str] | None = None,
        statuses: Sequence[str] | None = None,
    ) -> AnalyticsDashboardDTO:
        with self._session_factory() as session:
            return AnalyticsRepository(session).dashboard(
                from_date,
                to_date,
                issue_types=issue_types,
                severities=severities,
                statuses=statuses,
            )
