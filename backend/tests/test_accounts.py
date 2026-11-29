"""InfraScan's own accounts: sign-up, sign-in, refresh rotation, sign-out (PostgreSQL)."""

from __future__ import annotations

import io
from pathlib import Path
from uuid import UUID

import pytest
import sqlalchemy as sa
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from app.api import auth
from app.api.errors import register_exception_handlers
from app.api.v1.router import api_router
from app.models import AuthSession, User
from app.services.accounts import AccountService, InvalidAccountInputError

PASSWORD = "correct horse battery"


@pytest.fixture
def accounts(session_factory: sessionmaker[Session]) -> AccountService:
    return AccountService(session_factory)


@pytest.fixture
def client(accounts: AccountService) -> TestClient:
    app = FastAPI()
    app.state.accounts = accounts
    register_exception_handlers(app)
    app.include_router(api_router, prefix="/api/v1")
    return TestClient(app)


def register(client: TestClient, email: str = "Ada@Example.test", password: str = PASSWORD):
    return client.post("/api/v1/auth/register", json={"email": email, "password": password})


def login(client: TestClient, email: str = "ada@example.test", password: str = PASSWORD):
    return client.post("/api/v1/auth/login", json={"email": email, "password": password})


def me(client: TestClient, access_token: str):
    return client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {access_token}"})


# --- Sign-up ---


def test_sign_up_creates_a_citizen_and_signs_in(client, session_factory) -> None:
    response = register(client)

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == auth.DEFAULT_ACCESS_TOKEN_SECONDS
    assert body["user"]["email"] == "ada@example.test"  # stored lowercase
    assert body["user"]["role"] == "citizen"
    assert me(client, body["access_token"]).json()["id"] == body["user"]["id"]
    with session_factory() as session:
        user = session.scalar(sa.select(User))
        assert user.password_hash.startswith("$argon2id$")
        assert PASSWORD not in user.password_hash
        stored = session.scalar(sa.select(AuthSession))
        assert stored.refresh_token_hash != body["refresh_token"]  # only the hash is stored


def test_duplicate_email_is_409(client) -> None:
    assert register(client).status_code == 201
    response = register(client, email="ADA@example.test")
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "EMAIL_TAKEN"


@pytest.mark.parametrize(
    ("email", "password", "field"),
    [("not-an-email", PASSWORD, "email"), ("a@b.test", "short", "password"), ("a@b.test", "x" * 129, "password")],
)
def test_invalid_sign_up_input_is_422(client, email: str, password: str, field: str) -> None:
    response = register(client, email=email, password=password)
    assert response.status_code == 422
    assert response.json()["error"]["field"] == field


def test_sign_up_can_be_closed(client, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AUTH_ALLOW_SIGNUP", "0")
    response = register(client)
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "SIGN_UP_DISABLED"


# --- Sign-in ---


def test_sign_in_with_correct_password(client) -> None:
    register(client)
    response = login(client, email="  ADA@example.test ")
    assert response.status_code == 200
    assert me(client, response.json()["access_token"]).status_code == 200


@pytest.mark.parametrize(
    ("email", "password"),
    [("ada@example.test", "wrong password"), ("nobody@example.test", PASSWORD), ("garbage", PASSWORD)],
)
def test_wrong_credentials_look_the_same(client, email: str, password: str) -> None:
    register(client)
    response = login(client, email=email, password=password)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "INVALID_CREDENTIALS"


def test_disabled_account_cannot_sign_in(client, accounts) -> None:
    register(client)
    accounts.set_active("ada@example.test", False)
    assert login(client).status_code == 401


def test_sign_in_is_rate_limited(client) -> None:
    register(client)
    codes = [login(client, password="wrong password").status_code for _ in range(11)]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429


# --- Refresh and sign-out ---


def test_refresh_rotates_the_refresh_token(client) -> None:
    first = register(client).json()
    second = client.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})

    assert second.status_code == 200
    body = second.json()
    assert body["refresh_token"] != first["refresh_token"]
    assert me(client, body["access_token"]).status_code == 200


def test_reusing_a_rotated_refresh_token_ends_every_session(client) -> None:
    first = register(client).json()
    rotated = client.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]}).json()

    replay = client.post("/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "INVALID_REFRESH_TOKEN"
    # The legitimate holder's newer token was revoked too.
    later = client.post("/api/v1/auth/refresh", json={"refresh_token": rotated["refresh_token"]})
    assert later.status_code == 401


def test_sign_out_revokes_the_session(client) -> None:
    session = register(client).json()
    assert client.post("/api/v1/auth/logout", json={"refresh_token": session["refresh_token"]}).status_code == 204
    refresh = client.post("/api/v1/auth/refresh", json={"refresh_token": session["refresh_token"]})
    assert refresh.status_code == 401


def test_unknown_refresh_token_is_401(client) -> None:
    response = client.post("/api/v1/auth/refresh", json={"refresh_token": "made-up"})
    assert response.status_code == 401


def test_role_change_applies_at_the_next_refresh(client, accounts) -> None:
    session = register(client).json()
    accounts.set_role("ada@example.test", "municipal_administrator", "stanton")

    assert me(client, session["access_token"]).json()["role"] == "citizen"
    refreshed = client.post("/api/v1/auth/refresh", json={"refresh_token": session["refresh_token"]}).json()
    assert me(client, refreshed["access_token"]).json() == {
        "id": session["user"]["id"],
        "role": "municipal_administrator",
        "municipality_id": "stanton",
    }


def test_password_reset_signs_out_everywhere(client, accounts) -> None:
    session = register(client).json()
    accounts.set_password("ada@example.test", "a brand new password")

    assert client.post("/api/v1/auth/refresh", json={"refresh_token": session["refresh_token"]}).status_code == 401
    assert login(client).status_code == 401
    assert login(client, password="a brand new password").status_code == 200


def test_unconfigured_accounts_are_503() -> None:
    app = FastAPI()
    register_exception_handlers(app)
    app.include_router(api_router, prefix="/api/v1")
    response = TestClient(app).post("/api/v1/auth/login", json={"email": "a@b.test", "password": PASSWORD})
    assert response.status_code == 503


# --- Administration ---


def test_admin_operations_validate_input(accounts) -> None:
    with pytest.raises(InvalidAccountInputError):
        accounts.create_user("dev@example.test", PASSWORD, role="superuser")
    with pytest.raises(InvalidAccountInputError):
        accounts.set_role("nobody@example.test", "developer")


def test_manage_users_script(migrated_engine, monkeypatch: pytest.MonkeyPatch, capsys) -> None:
    monkeypatch.syspath_prepend(str(Path(__file__).resolve().parents[1] / "scripts"))
    import manage_users

    monkeypatch.setenv("DATABASE_URL", migrated_engine.url.render_as_string(hide_password=False))
    monkeypatch.setattr("sys.stdin", io.StringIO(f"{PASSWORD}\n"))
    assert manage_users.main(["create", "Dev@Example.test", "--role", "developer", "--password-stdin"]) == 0
    created = capsys.readouterr().out
    assert "OK: dev@example.test (developer)" in created
    UUID(created.strip().split()[-1])

    assert manage_users.main(["set-role", "dev@example.test", "citizen"]) == 0
    assert manage_users.main(["list"]) == 0
    assert "dev@example.test" in capsys.readouterr().out
    assert manage_users.main(["set-role", "dev@example.test", "superuser"]) == 1
