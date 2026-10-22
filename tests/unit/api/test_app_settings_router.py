"""Application-settings endpoints: network proxy + storage."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi import HTTPException

from octop.api.routers import settings as settings_router
from octop.infra import network_proxy
from octop.infra.agents.workspace.dir import WORKSPACE_DEFAULT_ROOT_KEY


class _FakeSettingsRepo:
    def __init__(self) -> None:
        self.data: dict[str, str] = {}

    def get(self, key: str) -> str | None:
        return self.data.get(key)

    def set(self, key: str, value: str) -> None:
        self.data[key] = value

    def delete(self, key: str) -> None:
        self.data.pop(key, None)


class _FakeRegistry:
    def __init__(self) -> None:
        self.reloads = 0
        self.provider_resyncs = 0

    async def reload_all(self) -> None:
        self.reloads += 1

    async def on_provider_changed(self) -> None:
        self.provider_resyncs += 1


def _server(home: Path) -> Any:
    repo = _FakeSettingsRepo()
    services = SimpleNamespace(
        settings_repo=repo,
        paths=SimpleNamespace(root=home, agents_dir=home / "agents"),
    )
    runtime = SimpleNamespace(agent_registry=_FakeRegistry())
    return SimpleNamespace(services=services, app_runtime=runtime)


@pytest.mark.asyncio
async def test_get_network_defaults_to_direct(tmp_path: Path) -> None:
    server = _server(tmp_path)

    response = await settings_router.get_network_settings(server=server)

    assert response.mode == "direct"
    assert response.url == ""


@pytest.mark.asyncio
async def test_put_network_persists_and_applies(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    server = _server(tmp_path)
    applied: list[network_proxy.ProxyConfig] = []
    monkeypatch.setattr(network_proxy, "apply_to_env", lambda cfg, **_: applied.append(cfg))

    response = await settings_router.put_network_settings(
        settings_router.NetworkSettingsPut(mode="manual", url=" http://proxy.corp:8080 "),
        server=server,
    )

    assert response.mode == "manual"
    assert response.url == "http://proxy.corp:8080"
    stored = json.loads(server.services.settings_repo.data[network_proxy.PROXY_SETTING_KEY])
    assert stored == {"mode": "manual", "url": "http://proxy.corp:8080"}
    assert applied == [network_proxy.ProxyConfig(mode="manual", url="http://proxy.corp:8080")]


@pytest.mark.asyncio
async def test_put_network_rebuilds_running_agents(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    server = _server(tmp_path)
    monkeypatch.setattr(network_proxy, "apply_to_env", lambda cfg, **_: None)

    await settings_router.put_network_settings(
        settings_router.NetworkSettingsPut(mode="direct"), server=server
    )
    await asyncio.sleep(0)

    registry = server.app_runtime.agent_registry
    # Provider re-sync rebuilds the harness factory that owns the HTTP clients.
    assert registry.provider_resyncs == 1
    assert registry.reloads == 0


@pytest.mark.asyncio
async def test_put_network_rejects_an_invalid_url(tmp_path: Path) -> None:
    server = _server(tmp_path)

    with pytest.raises(HTTPException) as exc:
        await settings_router.put_network_settings(
            settings_router.NetworkSettingsPut(mode="manual", url="socks5://p:1"),
            server=server,
        )

    assert exc.value.status_code == 400
    assert network_proxy.PROXY_SETTING_KEY not in server.services.settings_repo.data


@pytest.mark.asyncio
async def test_get_storage_reports_app_footprint_and_disk(tmp_path: Path) -> None:
    home = tmp_path / ".octop"
    (home / "logs").mkdir(parents=True)
    (home / "logs" / "octop.log").write_bytes(b"x" * 128)
    server = _server(home)

    response = await settings_router.get_storage_settings(server=server)

    assert response.total_bytes == 128
    assert {bucket.key: bucket.bytes for bucket in response.buckets}["logs"] == 128
    assert response.disk_total_bytes > 0
    assert response.default_root is None
    assert response.effective_default_root == str(home / "agents")
    assert response.is_desktop is False


@pytest.mark.asyncio
async def test_put_storage_rejects_a_relative_path(tmp_path: Path) -> None:
    server = _server(tmp_path)

    with pytest.raises(HTTPException) as exc:
        await settings_router.put_storage_settings(
            settings_router.StorageSettingsPut(default_root="relative/dir"),
            server=server,
        )

    assert exc.value.status_code == 400
    assert server.services.settings_repo.data.get(WORKSPACE_DEFAULT_ROOT_KEY) is None


@pytest.mark.asyncio
async def test_put_storage_persists_an_existing_directory(tmp_path: Path) -> None:
    server = _server(tmp_path)
    target = tmp_path / "workspaces"
    target.mkdir()

    response = await settings_router.put_storage_settings(
        settings_router.StorageSettingsPut(default_root=str(target)),
        server=server,
    )

    assert response.default_root == str(target)
    assert server.services.settings_repo.data[WORKSPACE_DEFAULT_ROOT_KEY] == str(target)


@pytest.mark.asyncio
async def test_put_storage_clears_the_root_with_null(tmp_path: Path) -> None:
    server = _server(tmp_path)
    server.services.settings_repo.set(WORKSPACE_DEFAULT_ROOT_KEY, str(tmp_path))

    response = await settings_router.put_storage_settings(
        settings_router.StorageSettingsPut(default_root=None), server=server
    )

    assert response.default_root is None
    assert WORKSPACE_DEFAULT_ROOT_KEY not in server.services.settings_repo.data


@pytest.mark.asyncio
async def test_effective_root_follows_the_stored_setting(tmp_path: Path) -> None:
    server = _server(tmp_path)
    target = tmp_path / "ws"
    target.mkdir()

    await settings_router.put_storage_settings(
        settings_router.StorageSettingsPut(default_root=str(target)), server=server
    )
    response = await settings_router.get_storage_settings(server=server)

    assert response.effective_default_root == str(target)


@pytest.mark.asyncio
async def test_open_storage_is_rejected_outside_desktop_mode(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    server = _server(tmp_path)
    monkeypatch.setattr(settings_router, "desktop_mode", lambda: False)

    with pytest.raises(HTTPException) as exc:
        await settings_router.post_open_storage(
            settings_router.OpenStorageBody(target="app"), server=server
        )

    assert exc.value.status_code == 400
