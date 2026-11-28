"""Manage InfraScan accounts from the server.

Run inside the API container, which already has DATABASE_URL:

    docker compose exec api python scripts/manage_users.py create you@example.com --role developer
    docker compose exec api python scripts/manage_users.py set-role someone@example.com municipal_administrator
    docker compose exec api python scripts/manage_users.py set-password someone@example.com
    docker compose exec api python scripts/manage_users.py disable someone@example.com
    docker compose exec api python scripts/manage_users.py list

Passwords are asked for interactively (not echoed), or read from standard
input with --password-stdin. Roles: citizen, maintenance_crew, city_engineer,
municipal_administrator, developer. A role change applies at the user's next
token refresh (within 15 minutes) or sign-in.
"""

from __future__ import annotations

import argparse
import getpass
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import create_db_engine, create_session_factory  # noqa: E402
from app.services.accounts import AccountError, AccountService, InvalidAccountInputError  # noqa: E402


def _password(args: argparse.Namespace) -> str:
    if args.password_stdin:
        return sys.stdin.readline().rstrip("\r\n")
    first = getpass.getpass("Password: ")
    if getpass.getpass("Repeat password: ") != first:
        raise SystemExit("Passwords do not match.")
    return first


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest="command", required=True)

    create = commands.add_parser("create", help="create an account")
    create.add_argument("email")
    create.add_argument("--role", default="citizen")
    create.add_argument("--password-stdin", action="store_true")

    role = commands.add_parser("set-role", help="change an account's role")
    role.add_argument("email")
    role.add_argument("role")
    role.add_argument("--municipality", default=None)

    password = commands.add_parser("set-password", help="reset a password (signs out everywhere)")
    password.add_argument("email")
    password.add_argument("--password-stdin", action="store_true")

    for name, text in (("disable", "block sign-in"), ("enable", "allow sign-in again")):
        command = commands.add_parser(name, help=text)
        command.add_argument("email")

    commands.add_parser("list", help="list accounts")

    args = parser.parse_args(argv)
    accounts = AccountService(create_session_factory(create_db_engine()))
    try:
        if args.command == "create":
            user = accounts.create_user(args.email, _password(args), args.role)
        elif args.command == "set-role":
            user = accounts.set_role(args.email, args.role, args.municipality)
        elif args.command == "set-password":
            user = accounts.set_password(args.email, _password(args))
        elif args.command in {"disable", "enable"}:
            user = accounts.set_active(args.email, args.command == "enable")
        else:
            for view, active in accounts.list_users():
                print(f"{view.email:40} {view.role:24} {'active' if active else 'disabled'}  {view.id}")
            return 0
    except InvalidAccountInputError as exc:
        print(f"Error: {exc.message}", file=sys.stderr)
        return 1
    except AccountError as exc:
        print(f"Error: {exc.code}", file=sys.stderr)
        return 1
    print(f"OK: {user.email} ({user.role}) {user.id}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
