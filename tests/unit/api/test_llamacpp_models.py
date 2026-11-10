"""llama.cpp status/sync endpoints."""

from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException

from octop.api.routers import llamacpp_models as router_module
from octop.infra.agents.providers.llamacpp import LlamaCppEngineError


def _row(models: list[dict[str, Any]] | None = None) -> SimpleNamespace:
    return SimpleNamespace(
        id=4,
        name="llama.cpp（本地）",
        base_url="http://127.0.0.1:8080/v1",
        api_key="llama-cpp",
        get_models=lambda: list(models or []),
    )


def _server(row: SimpleNamespace | None) -> SimpleNamespace:
    repo = MagicMock()
    repo.get.return_value = row
    registry = SimpleNamespace(on_provider_changed=AsyncMock())
    return SimpleNamespace(
        services=SimpleNamespace(
            provider_repo=repo,
            agent_repo=MagicMock(),
            settings_repo=MagicMock(),
        ),
        app_runtime=SimpleNamespace(agent_registry=registry),
    )


@pytest.mark.asyncio
async def test_status_returns_engine_models(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_status(_base: str) -> dict[str, Any]:
        return {
            "ok": True,
            "running": True,
            "models": [
                {
                    "id": "m",
                    "name": "M",
                    "state": "loaded",
                    "size": 10,
                    "quantization": "Q4_K - Medium",
                    "context_window": 16384,
                }
            ],
            "build_info": "b12110",
            "engine": "router",
            "error": None,
        }

    monkeypatch.setattr(router_module, "fetch_engine_status", fake_status)
    server = _server(_row())

    result = await router_module.get_llamacpp_status(4, server=server, _=None)

    assert result.ok is True
    assert result.running is True
    assert result.build_info == "b12110"
    assert result.models[0].context_window == 16384


@pytest.mark.asyncio
async def test_status_reports_unreachable_engine(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_status(_base: str) -> dict[str, Any]:
        return {
            "ok": False,
            "running": False,
            "models": [],
            "build_info": None,
            "engine": "unknown",
            "error": "connection refused",
        }

    monkeypatch.setattr(router_module, "fetch_engine_status", fake_status)
    server = _server(_row())

    result = await router_module.get_llamacpp_status(4, server=server, _=None)

    assert result.ok is False
    assert result.error == "connection refused"


@pytest.mark.asyncio
async def test_sync_merges_and_notifies_runtime(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fake_models(_base: str) -> list[dict[str, Any]]:
        return [
            {
                "id": "m",
                "name": "M",
                "state": "loaded",
                "quantization": "Q4_K - Medium",
                "context_window": 16384,
            }
        ]

    monkeypatch.setattr(router_module, "fetch_engine_models", fake_models)
    clear = MagicMock()
    monkeypatch.setattr(router_module, "clear_stale_pins_for_provider", clear)

    row = _row([{"id": "old", "name": "Old", "enabled": True}])
    server = _server(row)

    result = await router_module.sync_llamacpp_models(4, server=server, _=None)

    assert (result.ok, result.added, result.removed) == (True, 1, 1)
    server.services.provider_repo.update.assert_called_once()
    payload = json.loads(server.services.provider_repo.update.call_args.kwargs["models_json"])
    assert [m["id"] for m in payload] == ["m"]
    assert payload[0]["enabled"] is True
    clear.assert_called_once()
    server.app_runtime.agent_registry.on_provider_changed.assert_awaited_once_with(
        provider_name=row.name
    )


@pytest.mark.asyncio
async def test_sync_is_a_noop_when_nothing_changed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fake_models(_base: str) -> list[dict[str, Any]]:
        return [
            {
                "id": "m",
                "name": "M",
                "state": "loaded",
                "context_window": 16384,
            }
        ]

    monkeypatch.setattr(router_module, "fetch_engine_models", fake_models)
    clear = MagicMock()
    monkeypatch.setattr(router_module, "clear_stale_pins_for_provider", clear)

    row = _row([{"id": "m", "name": "M", "enabled": False, "context_window": 16384}])
    server = _server(row)

    result = await router_module.sync_llamacpp_models(4, server=server, _=None)

    assert (result.ok, result.added, result.removed, result.updated) == (
        True,
        0,
        0,
        0,
    )
    server.services.provider_repo.update.assert_not_called()
    clear.assert_not_called()


@pytest.mark.asyncio
async def test_sync_reports_engine_error(monkeypatch: pytest.MonkeyPatch) -> None:
    async def fake_models(_base: str) -> list[dict[str, Any]]:
        raise LlamaCppEngineError("connection refused")

    monkeypatch.setattr(router_module, "fetch_engine_models", fake_models)
    server = _server(_row())

    result = await router_module.sync_llamacpp_models(4, server=server, _=None)

    assert result.ok is False
    assert result.error == "connection refused"
    server.services.provider_repo.update.assert_not_called()


@pytest.mark.asyncio
async def test_unknown_provider_is_404() -> None:
    server = _server(None)

    with pytest.raises(HTTPException) as exc:
        await router_module.get_llamacpp_status(4, server=server, _=None)

    assert exc.value.status_code == 404


@pytest.mark.asyncio
async def test_non_llamacpp_row_is_400() -> None:
    row = SimpleNamespace(
        id=9,
        name="custom",
        base_url="http://127.0.0.1:8080/v1",
        api_key="sk-local",
        get_models=lambda: [],
    )

    with pytest.raises(HTTPException) as exc:
        await router_module.get_llamacpp_status(9, server=_server(row), _=None)

    assert exc.value.status_code == 400
