"""User accounts, password sign-in and refresh-token sessions.

- Passwords are hashed with argon2id (argon2-cffi defaults).
- A sign-in returns a short-lived access token (app/api/auth.py) and a random
  refresh token. Only the refresh token's SHA-256 hash is stored.
- Every refresh revokes the presented refresh token and issues a new one. A
  revoked token presented again means it leaked or was replayed, so all of
  that user's sessions are revoked.
- Failed sign-ins take the same time whether or not the email exists.
"""

from __future__ import annotations

import hashlib
import os
import re
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.auth import issue_access_token
from app.authorization import DEFAULT_ROLE, SUPPORTED_ROLES
from app.models import AuthSession, User

DEFAULT_REFRESH_TOKEN_DAYS = 30
MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

_hasher = PasswordHasher()
# Verified against when the email is unknown, so timing does not reveal accounts.
_DUMMY_HASH = _hasher.hash("infrascan-timing-equalizer")


class AccountError(Exception):
    code = "ACCOUNT_ERROR"


class InvalidCredentialsError(AccountError):
    code = "INVALID_CREDENTIALS"


class EmailTakenError(AccountError):
    code = "EMAIL_TAKEN"


class InvalidAccountInputError(AccountError):
    code = "INVALID_ACCOUNT_INPUT"

    def __init__(self, message: str, field: str) -> None:
        super().__init__(message)
        self.message = message
        self.field = field


class InvalidRefreshTokenError(AccountError):
    code = "INVALID_REFRESH_TOKEN"


@dataclass(frozen=True)
class AccountView:
    id: UUID
    email: str
    role: str
    municipality_id: str | None


@dataclass(frozen=True)
class SignedIn:
    access_token: str
    expires_in: int
    refresh_token: str
    user: AccountView


def normalize_email(email: str) -> str:
    value = email.strip().lower()
    if len(value) > 320 or not _EMAIL.match(value):
        raise InvalidAccountInputError("Enter a valid email address.", "email")
    return value


def check_password(password: str) -> None:
    if len(password) < MIN_PASSWORD_LENGTH:
        raise InvalidAccountInputError(
            f"Use a password of at least {MIN_PASSWORD_LENGTH} characters.", "password"
        )
    if len(password) > MAX_PASSWORD_LENGTH:
        raise InvalidAccountInputError(
            f"Use a password of at most {MAX_PASSWORD_LENGTH} characters.", "password"
        )


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _refresh_days() -> int:
    raw = os.environ.get("AUTH_REFRESH_TOKEN_DAYS", "").strip()
    return int(raw) if raw.isdigit() and int(raw) > 0 else DEFAULT_REFRESH_TOKEN_DAYS


def _view(user: User) -> AccountView:
    return AccountView(user.user_id, user.email, user.role, user.municipality_id)


class AccountService:
    """Blocking account operations; API routes run them in the thread pool."""

    def __init__(
        self,
        session_factory: Callable[[], Session],
        clock: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._session_factory = session_factory
        self._clock = clock

    # --- Sign-up and sign-in ---------------------------------------------------

    def register(self, email: str, password: str) -> SignedIn:
        """Create a citizen account and sign it in."""
        email = normalize_email(email)
        check_password(password)
        try:
            with self._session_factory() as session, session.begin():
                user = User(email=email, password_hash=_hasher.hash(password), role=DEFAULT_ROLE.value)
                session.add(user)
                session.flush()
                return self._sign_in(session, user)
        except IntegrityError as exc:
            raise EmailTakenError() from exc

    def sign_in(self, email: str, password: str) -> SignedIn:
        try:
            email = normalize_email(email)
        except InvalidAccountInputError as exc:
            raise InvalidCredentialsError() from exc
        with self._session_factory() as session, session.begin():
            user = session.scalar(select(User).where(User.email == email))
            if user is None or not user.is_active:
                _verify(_DUMMY_HASH, password)
                raise InvalidCredentialsError()
            if not _verify(user.password_hash, password):
                raise InvalidCredentialsError()
            if _hasher.check_needs_rehash(user.password_hash):
                user.password_hash = _hasher.hash(password)
            return self._sign_in(session, user)

    def refresh(self, refresh_token: str) -> SignedIn:
        now = self._clock()
        # Rejections are raised after the transaction commits, so the
        # revocations they record are kept (raising inside it rolls back).
        with self._session_factory() as session, session.begin():
            stored = session.scalar(
                select(AuthSession)
                .where(AuthSession.refresh_token_hash == _token_hash(refresh_token))
                .with_for_update()
            )
            signed_in: SignedIn | None = None
            if stored is None:
                pass
            elif stored.revoked_at is not None:
                # Reuse of a rotated token: assume it was stolen, end every session.
                self._revoke_all(session, stored.user_id, now)
            else:
                stored.revoked_at = now
                user = session.get(User, stored.user_id)
                if stored.expires_at > now and user is not None and user.is_active:
                    signed_in = self._sign_in(session, user, record_sign_in=False)
        if signed_in is None:
            raise InvalidRefreshTokenError()
        return signed_in

    def sign_out(self, refresh_token: str) -> None:
        with self._session_factory() as session, session.begin():
            session.execute(
                update(AuthSession)
                .where(
                    AuthSession.refresh_token_hash == _token_hash(refresh_token),
                    AuthSession.revoked_at.is_(None),
                )
                .values(revoked_at=self._clock())
            )

    def _sign_in(self, session: Session, user: User, record_sign_in: bool = True) -> SignedIn:
        now = self._clock()
        refresh_token = secrets.token_urlsafe(48)
        session.add(
            AuthSession(
                user_id=user.user_id,
                refresh_token_hash=_token_hash(refresh_token),
                created_at=now,
                expires_at=now + timedelta(days=_refresh_days()),
            )
        )
        if record_sign_in:
            user.last_sign_in_at = now
        access_token, expires_in = issue_access_token(
            user.user_id, user.email, user.role, user.municipality_id
        )
        return SignedIn(access_token, expires_in, refresh_token, _view(user))

    def _revoke_all(self, session: Session, user_id: UUID, now: datetime) -> None:
        session.execute(
            update(AuthSession)
            .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=now)
        )

    # --- Administration (scripts/manage_users.py) ------------------------------

    def create_user(self, email: str, password: str, role: str = DEFAULT_ROLE.value) -> AccountView:
        email = normalize_email(email)
        check_password(password)
        _check_role(role)
        try:
            with self._session_factory() as session, session.begin():
                user = User(email=email, password_hash=_hasher.hash(password), role=role)
                session.add(user)
                session.flush()
                return _view(user)
        except IntegrityError as exc:
            raise EmailTakenError() from exc

    def set_role(self, email: str, role: str, municipality_id: str | None = None) -> AccountView:
        """Takes effect at the user's next token refresh (within the access-token lifetime)."""
        _check_role(role)
        with self._session_factory() as session, session.begin():
            user = self._require(session, email)
            user.role = role
            user.municipality_id = municipality_id
            return _view(user)

    def set_password(self, email: str, password: str) -> AccountView:
        """Also signs the user out everywhere."""
        check_password(password)
        with self._session_factory() as session, session.begin():
            user = self._require(session, email)
            user.password_hash = _hasher.hash(password)
            self._revoke_all(session, user.user_id, self._clock())
            return _view(user)

    def set_active(self, email: str, active: bool) -> AccountView:
        with self._session_factory() as session, session.begin():
            user = self._require(session, email)
            user.is_active = active
            if not active:
                self._revoke_all(session, user.user_id, self._clock())
            return _view(user)

    def list_users(self) -> list[tuple[AccountView, bool]]:
        with self._session_factory() as session:
            users = session.scalars(select(User).order_by(User.created_at)).all()
            return [(_view(user), user.is_active) for user in users]

    def _require(self, session: Session, email: str) -> User:
        user = session.scalar(select(User).where(User.email == normalize_email(email)))
        if user is None:
            raise InvalidAccountInputError("No account uses that email address.", "email")
        return user


def _verify(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def _check_role(role: str) -> None:
    if role not in SUPPORTED_ROLES:
        raise InvalidAccountInputError(
            f"Role must be one of: {', '.join(sorted(SUPPORTED_ROLES))}.", "role"
        )
