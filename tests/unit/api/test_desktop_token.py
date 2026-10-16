"""Desktop auto-login endpoint: secret-gated JWT issuance for the desktop shell.

Seam: ``POST /api/auth/desktop-token`` — public HTTP surface. Outside desktop
mode the endpoint must refuse (server deployments never present the header).
"""

from __future__ import annotations

from pathlib import Path

import httpx
import pytest
from tests.support.app import ensure_control_plane_bound
from tests.support.auth import bootstrap_admin

from octop.api.app import build_app
from octop.infra.desktop_mode import DESKTOP_SECRET_FILE_ENV, DESKTOP_USER_ENV
from octop.infra.server import OctopServer

SECRET = "test-secret-0123456789abcdef"
SECRET_HEADER = "X-Desktop-Secret"


async def _suspend_scheduler(srv: OctopServer) -> None:
    if srv.app_runtime is not None:
        await srv.app_runtime.proactive_scheduler.shutdown()
        srv.app_runtime.proactive_scheduler.suspend()


def _make_client(srv: OctopServer) -> httpx.AsyncClient:
    app = build_app(srv)
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://testserver")


def _write_secret(home: Path) -> Path:
    path = home / "desktop-secret"
    path.write_text(SECRET + "\n", encoding="utf-8")
    return path


@pytest.fixture
async def desktop_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv(DESKTOP_USER_ENV, "Admin")
    monkeypatch.setenv(DESKTOP_SECRET_FILE_ENV, str(_write_secret(tmp_path)))
    srv = OctopServer(home=tmp_path)
    await srv.start()
    await _suspend_scheduler(srv)
    async with _make_client(srv) as c:
        yield c, srv, tmp_path
    await srv.stop()


@pytest.fixture
async def server_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Non-desktop server mode with an existing admin (lockdown satisfied)."""
    monkeypatch.delenv(DESKTOP_USER_ENV, raising=False)
    monkeypatch.delenv(DESKTOP_SECRET_FILE_ENV, raising=False)
    srv = OctopServer(home=tmp_path)
    await srv.start()
    await ensure_control_plane_bound(srv)
    await _suspend_scheduler(srv)
    async with _make_client(srv) as c:
        await bootstrap_admin(c, tmp_path)
        yield c, srv, tmp_path
    await srv.stop()


async def test_desktop_token_refused_outside_desktop_mode(server_client) -> None:
    c, _srv, _home = server_client
    r = await c.post("/api/auth/desktop-token", headers={SECRET_HEADER: SECRET})
    assert r.status_code == 403


async def test_desktop_token_issues_working_jwt(desktop_client) -> None:
    c, _srv, _home = desktop_client
    r = await c.post("/api/auth/desktop-token", headers={SECRET_HEADER: SECRET})
    assert r.status_code == 200
    body = r.json()
    assert body["token_type"] == "Bearer"
    assert body["user"]["username"] == "Admin"
    me = await c.get("/api/auth/me", headers={"Authorization": f"Bearer {body['access_token']}"})
    assert me.status_code == 200
    assert me.json()["username"] == "Admin"


async def test_desktop_token_rejects_wrong_secret(desktop_client) -> None:
    c, _srv, _home = desktop_client
    r = await c.post("/api/auth/desktop-token", headers={SECRET_HEADER: "not-the-secret"})
    assert r.status_code == 401


async def test_desktop_token_rejects_missing_secret(desktop_client) -> None:
    c, _srv, _home = desktop_client
    r = await c.post("/api/auth/desktop-token")
    assert r.status_code == 401


async def test_setup_status_reports_desktop_fields(desktop_client) -> None:
    c, srv, _home = desktop_client
    r = await c.get("/api/setup/status")
    assert r.status_code == 200
    body = r.json()
    assert body["desktop_mode"] is True
    assert body["model_configured"] is False
    assert body["desktop_setup_done"] is False
    assert srv.services is not None
    srv.services.settings_repo.set_active_model("ollama", "qwen3")
    r2 = await c.get("/api/setup/status")
    assert r2.json()["model_configured"] is True


async def test_setup_status_non_desktop_fields(server_client) -> None:
    c, _srv, _home = server_client
    r = await c.get("/api/setup/status")
    assert r.status_code == 200
    assert r.json()["desktop_mode"] is False


async def test_desktop_finish_marks_setup_done(desktop_client) -> None:
    c, _srv, _home = desktop_client
    tok = await c.post("/api/auth/desktop-token", headers={SECRET_HEADER: SECRET})
    jwt = tok.json()["access_token"]
    r = await c.post(
        "/api/setup/finish",
        json={"provider_draft": None},
        headers={"Authorization": f"Bearer {jwt}"},
    )
    assert r.status_code == 200
    status = await c.get("/api/setup/status")
    assert status.json()["desktop_setup_done"] is True


# ----- upgrade path: adopt pre-existing users (pre-desktop-mode installs) -----

async def _seed_legacy_users(home: Path, names: list[str], monkeypatch) -> None:
    """Stage 1 of the upgrade simulation: a legacy (non-desktop) install."""
    monkeypatch.delenv(DESKTOP_USER_ENV, raising=False)
    monkeypatch.delenv(DESKTOP_SECRET_FILE_ENV, raising=False)
    legacy = OctopServer(home=home)
    await legacy.start()
    await ensure_control_plane_bound(legacy)
    assert legacy.services is not None
    for i, name in enumerate(names):
        legacy.services.user_repo.create(
            username=name,
            password_hash=None,
            role="admin" if i == 0 else "user",
        )
    await _suspend_scheduler(legacy)
    await legacy.stop()


async def _desktop_over(home: Path, monkeypatch: pytest.MonkeyPatch):
    """Stage 2: the desktop shell boots over the legacy install."""
    monkeypatch.setenv(DESKTOP_USER_ENV, "Admin")
    monkeypatch.setenv(DESKTOP_SECRET_FILE_ENV, str(_write_secret(home)))
    srv = OctopServer(home=home)
    await srv.start()
    await _suspend_scheduler(srv)
    client = _make_client(srv)
    return client, srv


async def test_desktop_token_adopts_case_variant_admin(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Legacy installs have lowercase ``admin``; Windows account is ``Admin``."""
    await _seed_legacy_users(tmp_path, ["admin"], monkeypatch)
    client, srv = await _desktop_over(tmp_path, monkeypatch)
    try:
        r = await client.post("/api/auth/desktop-token", headers={SECRET_HEADER: SECRET})
        assert r.status_code == 200
        assert r.json()["user"]["username"] == "admin"
    finally:
        await client.aclose()
        await srv.stop()


async def test_desktop_token_adopts_sole_existing_admin(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Legacy admin with an unrelated name is adopted (machine has one owner)."""
    await _seed_legacy_users(tmp_path, ["zhangsan"], monkeypatch)
    client, srv = await _desktop_over(tmp_path, monkeypatch)
    try:
        r = await client.post("/api/auth/desktop-token", headers={SECRET_HEADER: SECRET})
        assert r.status_code == 200
        assert r.json()["user"]["username"] == "zhangsan"
    finally:
        await client.aclose()
        await srv.stop()


async def test_desktop_token_refuses_when_multiple_users_and_no_match(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """With several users and none matching the desktop name, do not guess."""
    await _seed_legacy_users(tmp_path, ["zhangsan", "lisi"], monkeypatch)
    client, srv = await _desktop_over(tmp_path, monkeypatch)
    try:
        r = await client.post("/api/auth/desktop-token", headers={SECRET_HEADER: SECRET})
        assert r.status_code == 401
    finally:
        await client.aclose()
        await srv.stop()
