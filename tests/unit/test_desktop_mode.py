"""Desktop single-user mode: env gate, auto-provisioned admin, sqlite bypass.

Desktop mode activates only via ``OCTOP_DESKTOP_USER``; server deployments must
behave exactly as before (greenfield DB deferral stays intact).
"""

from __future__ import annotations

from pathlib import Path

import pytest

from octop.infra.desktop_mode import desktop_mode, desktop_username
from octop.infra.server import OctopServer
from octop.infra.users.identity import Role

ENV_USER = "OCTOP_DESKTOP_USER"


def _suspend_scheduler(srv: OctopServer) -> None:
    if srv.app_runtime is not None:
        srv.app_runtime.proactive_scheduler.suspend()


# ----- env gate -----


def test_desktop_username_unset(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(ENV_USER, raising=False)
    assert desktop_username() is None
    assert desktop_mode() is False


def test_desktop_username_simple(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ENV_USER, "Admin")
    assert desktop_username() == "Admin"
    assert desktop_mode() is True


def test_desktop_username_strips_and_sanitizes(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ENV_USER, "  张三@Corp! ")
    assert desktop_username() == "张三Corp"


def test_desktop_username_blank_is_none(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ENV_USER, "   ")
    assert desktop_username() is None
    assert desktop_mode() is False


def test_desktop_username_all_illegal_is_none(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ENV_USER, "@#$%^")
    assert desktop_username() is None


def test_desktop_username_truncated_to_32(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ENV_USER, "a" * 100)
    name = desktop_username()
    assert name is not None
    assert len(name) <= 32


# ----- startup hook -----


@pytest.fixture
async def desktop_server(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv(ENV_USER, "Admin")
    srv = OctopServer(home=tmp_path)
    await srv.start()
    _suspend_scheduler(srv)
    yield srv
    await srv.stop()


async def test_desktop_start_provisions_admin(desktop_server: OctopServer) -> None:
    srv = desktop_server
    assert srv.user_manager is not None
    assert srv.user_manager.count() == 1
    user = srv.user_manager.get("Admin")
    assert user is not None
    assert user.role == Role.ADMIN


async def test_desktop_start_binds_sqlite_bypassing_defer(
    desktop_server: OctopServer,
) -> None:
    assert desktop_server.database_bound is True


async def test_desktop_provision_skips_when_user_exists(
    desktop_server: OctopServer,
) -> None:
    srv = desktop_server
    assert srv.user_manager is not None
    await srv.bootstrap_desktop_user()
    assert srv.user_manager.count() == 1


async def test_desktop_second_start_reuses_existing_user(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv(ENV_USER, "Admin")
    first = OctopServer(home=tmp_path)
    await first.start()
    _suspend_scheduler(first)
    await first.stop()

    second = OctopServer(home=tmp_path)
    await second.start()
    _suspend_scheduler(second)
    try:
        assert second.user_manager is not None
        assert second.user_manager.count() == 1
        assert second.user_manager.get("Admin") is not None
    finally:
        await second.stop()


async def test_non_desktop_start_keeps_greenfield_defer(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv(ENV_USER, raising=False)
    srv = OctopServer(home=tmp_path)
    await srv.start()
    try:
        assert srv.database_bound is False
        assert srv.user_manager is None or srv.user_manager.count() == 0
    finally:
        await srv.stop()
