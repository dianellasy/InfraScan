"""InfraScan access tokens signed with a throwaway test secret.

`conftest.py` sets AUTH_JWT_SECRET to TEST_SECRET for every test, so the
production verifier checks real signatures.
"""

from __future__ import annotations

import time
from typing import Any
from uuid import UUID

import jwt

from app.api.auth import AUDIENCE, ISSUER

TEST_SECRET = "infrascan-test-secret-0123456789abcdef"
# Long enough to be accepted, but not the configured secret: must not verify.
OTHER_SECRET = "some-other-secret-0123456789abcdefghij"

CITIZEN_A = UUID("0a0a0a0a-0000-4000-8000-00000000000a")
CITIZEN_B = UUID("0b0b0b0b-0000-4000-8000-00000000000b")
CREW_MEMBER = UUID("0c0c0c0c-0000-4000-8000-00000000000c")
ADMIN = UUID("0d0d0d0d-0000-4000-8000-00000000000d")
DEVELOPER = UUID("0e0e0e0e-0000-4000-8000-00000000000e")


def make_token(
    sub: UUID | str = CITIZEN_A,
    *,
    role: str | None = None,
    municipality_id: str | None = None,
    app_metadata: dict[str, Any] | None = None,
    user_metadata: dict[str, Any] | None = None,
    expires_in: int = 3600,
    issuer: str = ISSUER,
    audience: str = AUDIENCE,
    key: Any = TEST_SECRET,
    algorithm: str = "HS256",
    extra: dict[str, Any] | None = None,
) -> str:
    now = int(time.time())
    if app_metadata is None:
        app_metadata = {}
        if role is not None:
            app_metadata["role"] = role
        if municipality_id is not None:
            app_metadata["municipality_id"] = municipality_id
    claims = {
        "iss": issuer,
        "sub": str(sub),
        "aud": audience,
        "iat": now,
        "exp": now + expires_in,
        "email": f"{sub}@example.test",
        "app_metadata": app_metadata,
        **({"user_metadata": user_metadata} if user_metadata is not None else {}),
        **(extra or {}),
    }
    return jwt.encode(claims, key, algorithm=algorithm)


def auth_headers(sub: UUID | str = CITIZEN_A, **token_options: Any) -> dict[str, str]:
    return {"Authorization": f"Bearer {make_token(sub, **token_options)}"}


def citizen_a() -> dict[str, str]:
    return auth_headers(CITIZEN_A)


def citizen_b() -> dict[str, str]:
    return auth_headers(CITIZEN_B)


def administrator() -> dict[str, str]:
    return auth_headers(ADMIN, role="municipal_administrator")


def developer() -> dict[str, str]:
    return auth_headers(DEVELOPER, role="developer")
