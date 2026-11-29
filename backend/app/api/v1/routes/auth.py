import os

from fastapi import APIRouter, Request, status
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from app.api import rate_limit
from app.api.auth import CurrentUser
from app.api.errors import error_response
from app.schemas import APIErrorResponse, CurrentUserDTO
from app.services.accounts import (
    AccountService,
    EmailTakenError,
    InvalidAccountInputError,
    InvalidCredentialsError,
    InvalidRefreshTokenError,
    SignedIn,
)

router = APIRouter(prefix="/auth", tags=["auth"])


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(max_length=320)
    password: str = Field(max_length=1024)


class RefreshRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    refresh_token: str = Field(min_length=1, max_length=256)


class SessionUser(BaseModel):
    id: str
    email: str
    role: str
    municipality_id: str | None = None


class SessionResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int = Field(description="Seconds until the access token expires.")
    refresh_token: str = Field(
        description="Single use: POST it to /auth/refresh for a new pair before or after "
        "the access token expires."
    )
    user: SessionUser


def _session(signed_in: SignedIn) -> SessionResponse:
    user = signed_in.user
    return SessionResponse(
        access_token=signed_in.access_token,
        expires_in=signed_in.expires_in,
        refresh_token=signed_in.refresh_token,
        user=SessionUser(
            id=str(user.id), email=user.email, role=user.role, municipality_id=user.municipality_id
        ),
    )


def _accounts(request: Request) -> AccountService | None:
    return getattr(request.app.state, "accounts", None)


def _unavailable() -> JSONResponse:
    return error_response(
        status.HTTP_503_SERVICE_UNAVAILABLE,
        "SERVICE_UNAVAILABLE",
        "Accounts are not available right now.",
    )


def _rate_limited() -> JSONResponse:
    return error_response(
        status.HTTP_429_TOO_MANY_REQUESTS,
        "RATE_LIMITED",
        "Too many attempts. Wait a few minutes and try again.",
    )


def _client(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def sign_up_enabled() -> bool:
    return os.environ.get("AUTH_ALLOW_SIGNUP", "1").strip().lower() not in {"0", "false", "no"}


_SESSION_RESPONSES = {
    429: {"model": APIErrorResponse, "description": "RATE_LIMITED"},
    503: {
        "model": APIErrorResponse,
        "description": "SERVICE_UNAVAILABLE or AUTHENTICATION_UNAVAILABLE",
    },
}


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=SessionResponse,
    summary="Create a citizen account and sign in",
    responses={
        403: {"model": APIErrorResponse, "description": "SIGN_UP_DISABLED"},
        409: {"model": APIErrorResponse, "description": "EMAIL_TAKEN"},
        422: {"model": APIErrorResponse, "description": "INVALID_ACCOUNT_INPUT"},
        **_SESSION_RESPONSES,
    },
)
async def register(body: Credentials, request: Request) -> SessionResponse | JSONResponse:
    if not sign_up_enabled():
        return error_response(
            status.HTTP_403_FORBIDDEN, "SIGN_UP_DISABLED", "Sign-up is closed. Ask an administrator."
        )
    accounts = _accounts(request)
    if accounts is None:
        return _unavailable()
    if not rate_limit.sign_up_by_address.allow(_client(request)):
        return _rate_limited()
    try:
        signed_in = await run_in_threadpool(accounts.register, body.email, body.password)
    except EmailTakenError:
        return error_response(
            status.HTTP_409_CONFLICT, "EMAIL_TAKEN", "An account already uses this email.", "email"
        )
    except InvalidAccountInputError as exc:
        return error_response(422, exc.code, exc.message, exc.field)
    return JSONResponse(
        status_code=status.HTTP_201_CREATED, content=_session(signed_in).model_dump(mode="json")
    )


@router.post(
    "/login",
    response_model=SessionResponse,
    summary="Sign in with email and password",
    responses={
        401: {"model": APIErrorResponse, "description": "INVALID_CREDENTIALS"},
        **_SESSION_RESPONSES,
    },
)
async def login(body: Credentials, request: Request) -> SessionResponse | JSONResponse:
    accounts = _accounts(request)
    if accounts is None:
        return _unavailable()
    client = _client(request)
    if not (
        rate_limit.sign_in_by_address.allow(client)
        and rate_limit.sign_in_by_account.allow(f"{client}|{body.email.strip().lower()}")
    ):
        return _rate_limited()
    try:
        return _session(await run_in_threadpool(accounts.sign_in, body.email, body.password))
    except InvalidCredentialsError:
        return error_response(
            status.HTTP_401_UNAUTHORIZED,
            "INVALID_CREDENTIALS",
            "The email address or password is incorrect.",
        )


@router.post(
    "/refresh",
    response_model=SessionResponse,
    summary="Exchange a refresh token for a new access token and refresh token",
    responses={
        401: {"model": APIErrorResponse, "description": "INVALID_REFRESH_TOKEN"},
        **_SESSION_RESPONSES,
    },
)
async def refresh(body: RefreshRequest, request: Request) -> SessionResponse | JSONResponse:
    accounts = _accounts(request)
    if accounts is None:
        return _unavailable()
    try:
        return _session(await run_in_threadpool(accounts.refresh, body.refresh_token))
    except InvalidRefreshTokenError:
        return error_response(
            status.HTTP_401_UNAUTHORIZED,
            "INVALID_REFRESH_TOKEN",
            "The session has ended. Sign in again.",
        )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="End the session that owns this refresh token",
)
async def logout(body: RefreshRequest, request: Request) -> Response:
    accounts = _accounts(request)
    if accounts is None:
        return _unavailable()
    await run_in_threadpool(accounts.sign_out, body.refresh_token)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get(
    "/me",
    response_model=CurrentUserDTO,
    summary="The signed-in user's ID and InfraScan role",
    responses={
        401: {"model": APIErrorResponse, "description": "Missing, invalid, or expired token"},
        503: {"model": APIErrorResponse, "description": "AUTHENTICATION_UNAVAILABLE"},
    },
)
def get_current_user(user: CurrentUser) -> CurrentUserDTO:
    """`role` comes from the access token. Missing or unknown roles are reported as
    `citizen`. A role change applies at the session's next token refresh."""
    return CurrentUserDTO(id=user.id, role=user.role, municipality_id=user.municipality_id)
