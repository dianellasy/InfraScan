"""InfraScan access tokens and the FastAPI authentication dependencies.

The API issues its own access tokens (HS256 JWTs signed with AUTH_JWT_SECRET)
when a user signs in or refreshes a session (see app/services/accounts.py),
and verifies them here on every request. The claims keep the shape the rest of
the app already reads: `sub` is the user ID and the role is in the signed
`app_metadata` claim. Access tokens must never be logged.
"""

from __future__ import annotations

import logging
import os
import time
from typing import Annotated, Any
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, Request, status

from app.authorization import (
    PRIVILEGED_ROLES,
    AuthenticatedUser,
    InvalidClaimsError,
    JobAccess,
    user_from_claims,
)

logger = logging.getLogger(__name__)

ALGORITHM = "HS256"
AUDIENCE = "authenticated"
ISSUER = "infrascan-api"
MIN_SECRET_BYTES = 32
DEFAULT_ACCESS_TOKEN_SECONDS = 15 * 60
# Tolerates small clock differences between servers.
CLOCK_SKEW_SECONDS = 30
REQUIRED_CLAIMS = ("exp", "iat", "sub", "aud", "iss")

_BEARER_CHALLENGE = {"WWW-Authenticate": "Bearer"}


class AuthenticationError(HTTPException):
    """401: the request has no usable bearer token."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(status.HTTP_401_UNAUTHORIZED, message, _BEARER_CHALLENGE)
        self.code = code


class AuthenticationUnavailableError(HTTPException):
    """503: tokens cannot be issued or verified (the signing secret is not configured)."""

    def __init__(self, message: str = "Authentication is temporarily unavailable.") -> None:
        super().__init__(status.HTTP_503_SERVICE_UNAVAILABLE, message)
        self.code = "AUTHENTICATION_UNAVAILABLE"


class PermissionDeniedError(HTTPException):
    """403: the caller's role may not use this operation."""

    def __init__(self) -> None:
        super().__init__(
            status.HTTP_403_FORBIDDEN, "Your role is not allowed to perform this operation."
        )
        self.code = "FORBIDDEN"


def _invalid_token() -> AuthenticationError:
    return AuthenticationError("INVALID_TOKEN", "The access token is invalid or expired.")


def signing_secret() -> bytes:
    """AUTH_JWT_SECRET as bytes; 503 when it is missing or too short to be safe."""
    secret = os.environ.get("AUTH_JWT_SECRET", "").strip().encode()
    if len(secret) < MIN_SECRET_BYTES:
        logger.error("AUTH_JWT_SECRET is missing or shorter than %d bytes", MIN_SECRET_BYTES)
        raise AuthenticationUnavailableError("Authentication is not configured.")
    return secret


def access_token_seconds() -> int:
    raw = os.environ.get("AUTH_ACCESS_TOKEN_SECONDS", "").strip()
    return int(raw) if raw.isdigit() and int(raw) > 0 else DEFAULT_ACCESS_TOKEN_SECONDS


def issue_access_token(
    user_id: UUID, email: str, role: str, municipality_id: str | None = None
) -> tuple[str, int]:
    """A signed access token and its lifetime in seconds."""
    now = int(time.time())
    lifetime = access_token_seconds()
    app_metadata: dict[str, Any] = {"role": role}
    if municipality_id:
        app_metadata["municipality_id"] = municipality_id
    claims = {
        "iss": ISSUER,
        "aud": AUDIENCE,
        "sub": str(user_id),
        "iat": now,
        "exp": now + lifetime,
        "email": email,
        "app_metadata": app_metadata,
    }
    return jwt.encode(claims, signing_secret(), algorithm=ALGORITHM), lifetime


def verify_access_token(token: str) -> AuthenticatedUser:
    secret = signing_secret()
    try:
        claims = jwt.decode(
            token,
            secret,
            # Fixed here; the token's header is never trusted to choose it.
            algorithms=[ALGORITHM],
            audience=AUDIENCE,
            issuer=ISSUER,
            leeway=CLOCK_SKEW_SECONDS,
            options={"require": list(REQUIRED_CLAIMS)},
        )
    except jwt.PyJWTError as exc:
        raise _invalid_token() from exc
    try:
        return user_from_claims(claims)
    except InvalidClaimsError as exc:
        raise _invalid_token() from exc


def _bearer_token(request: Request) -> str:
    authorization = request.headers.get("Authorization")
    if not authorization:
        raise AuthenticationError("AUTHENTICATION_REQUIRED", "Sign in to use this endpoint.")
    scheme, _, token = authorization.partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token or " " in token:
        raise _invalid_token()
    return token


def require_user(request: Request) -> AuthenticatedUser:
    return verify_access_token(_bearer_token(request))


CurrentUser = Annotated[AuthenticatedUser, Depends(require_user)]


def require_privileged_user(user: CurrentUser) -> AuthenticatedUser:
    """For global or administrative operations that cannot be scoped to one owner."""
    if user.role not in PRIVILEGED_ROLES:
        raise PermissionDeniedError()
    return user


PrivilegedUser = Annotated[AuthenticatedUser, Depends(require_privileged_user)]


def get_job_access(user: CurrentUser) -> JobAccess:
    return JobAccess.for_user(user)


CurrentJobAccess = Annotated[JobAccess, Depends(get_job_access)]
