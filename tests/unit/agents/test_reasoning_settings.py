"""Tests that a turn's reasoning overrides reach ``model_settings``."""

from pathlib import Path

from octop.config import OctopConfig
from octop.infra.agents.manager import AgentManager
from octop.infra.db.migrate import run_migrations
from octop.infra.db.pool import SqlitePool
from octop.infra.db.services import build_shared_services
from octop.infra.utils.paths import PathLayout


def _make_registry(tmp_path: Path) -> tuple[AgentManager, object]:
    db = SqlitePool(tmp_path / "octop.db")
    run_migrations(db)
    services = build_shared_services(db=db, paths=PathLayout(tmp_path), config=OctopConfig())
    services.user_repo.create(username="u", password_hash="h", role="user")
    user = services.user_repo.get_by_username("u")
    assert user is not None
    services.agent_repo.create(agent_id="a1", user_id=user.id, name="x")
    registry = AgentManager(repos=services.repos, paths=services.paths)
    return registry, services


def test_model_fields_and_extra_body_become_model_settings(tmp_path: Path) -> None:
    registry, _services = _make_registry(tmp_path)

    out = registry._prepare_stream_request(
        "a1",
        {
            "model": "p/m",
            "configurable": {
                "octop_reasoning_overrides": {
                    "model_fields": {"reasoning_effort": "low"},
                    "extra_body": {"thinking": {"type": "enabled"}},
                }
            },
        },
    )

    assert out["configurable"]["model_settings"] == {
        "reasoning_effort": "low",
        "extra_body": {"thinking": {"type": "enabled"}},
    }


def test_existing_model_settings_are_preserved(tmp_path: Path) -> None:
    registry, _services = _make_registry(tmp_path)

    out = registry._prepare_stream_request(
        "a1",
        {
            "model": "p/m",
            "configurable": {
                "model_settings": {"temperature": 0.2},
                "octop_reasoning_overrides": {
                    "model_fields": {"reasoning_effort": "high"},
                },
            },
        },
    )

    assert out["configurable"]["model_settings"] == {
        "temperature": 0.2,
        "reasoning_effort": "high",
    }


def test_without_overrides_nothing_is_added(tmp_path: Path) -> None:
    registry, _services = _make_registry(tmp_path)

    out = registry._prepare_stream_request("a1", {"model": "p/m"})

    assert "model_settings" not in (out.get("configurable") or {})


def test_extra_body_merges_with_existing_extra_body(tmp_path: Path) -> None:
    registry, _services = _make_registry(tmp_path)

    out = registry._prepare_stream_request(
        "a1",
        {
            "model": "p/m",
            "configurable": {
                "model_settings": {"extra_body": {"keep": 1}},
                "octop_reasoning_overrides": {
                    "extra_body": {"reasoning_effort": "low"},
                },
            },
        },
    )

    assert out["configurable"]["model_settings"]["extra_body"] == {
        "keep": 1,
        "reasoning_effort": "low",
    }
