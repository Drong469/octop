"""Startup wiring: the user-level profile is projected into an agent workspace."""

from __future__ import annotations

import json
from pathlib import Path

from tests.support.harness import build_harness_manager_mock

from octop.config import OctopConfig
from octop.infra.agents.manager import AgentManager
from octop.infra.db.migrate import run_migrations
from octop.infra.db.pool import SqlitePool
from octop.infra.db.services import build_shared_services
from octop.infra.utils.paths import PathLayout


def _make_services(tmp_path: Path):
    db = SqlitePool(tmp_path / "octop.db")
    run_migrations(db)
    services = build_shared_services(db=db, paths=PathLayout(tmp_path), config=OctopConfig())
    services.provider_repo.create(
        name="test-openai",
        kind="openai",
        base_url="https://api.example.com/v1",
        api_key="sk-test",
        models_json=json.dumps(
            [{"id": "gpt-4o-mini", "name": "gpt-4o-mini", "enabled": True}],
        ),
    )
    return services


async def test_apply_global_profile_writes_names_into_user_md(tmp_path: Path) -> None:
    services = _make_services(tmp_path)
    services.user_repo.create(username="u", password_hash="h", role="user")
    user = services.user_repo.get_by_username("u")
    assert user is not None
    services.user_repo.set_preferences_json(
        user.id,
        json.dumps({"profile_ai_name": "小智", "profile_user_name": "老张"}),
    )
    services.agent_repo.create(agent_id="a1", user_id=user.id, name="助手")

    registry = AgentManager(repos=services.repos, paths=services.paths)
    row = services.agent_repo.get("a1")
    assert row is not None

    await registry._project_profile_into_workspace(row)

    workspace = registry.resolve_workspace_dir("a1")
    content = (workspace / "USER.md").read_text(encoding="utf-8")
    assert "- **名字：** 小智" in content
    assert "- **名字：** 老张" in content


async def test_apply_global_profile_skips_when_nothing_is_set(tmp_path: Path) -> None:
    services = _make_services(tmp_path)
    services.user_repo.create(username="u", password_hash="h", role="user")
    user = services.user_repo.get_by_username("u")
    assert user is not None
    services.agent_repo.create(agent_id="a2", user_id=user.id, name="助手")

    registry = AgentManager(repos=services.repos, paths=services.paths)
    row = services.agent_repo.get("a2")
    assert row is not None

    await registry._project_profile_into_workspace(row)

    workspace = registry.resolve_workspace_dir("a2")
    assert not (workspace / "USER.md").exists()


def _make_registry(services) -> AgentManager:
    registry = AgentManager(repos=services.repos, paths=services.paths)
    registry._harness_manager = build_harness_manager_mock(
        providers=registry.providers.build_harness_configs(),
    )
    return registry


async def test_apply_global_profile_skips_team_agents(tmp_path: Path) -> None:
    services = _make_services(tmp_path)
    services.user_repo.create(username="u", password_hash="h", role="user")
    user = services.user_repo.get_by_username("u")
    assert user is not None
    services.user_repo.set_preferences_json(user.id, json.dumps({"profile_ai_name": "小智"}))
    services.agent_repo.create(agent_id="team1", user_id=user.id, name="团队", kind="team")

    registry = AgentManager(repos=services.repos, paths=services.paths)
    row = services.agent_repo.get("team1")
    assert row is not None

    await registry._project_profile_into_workspace(row)

    workspace = registry.resolve_workspace_dir("team1")
    assert not (workspace / "USER.md").exists()


async def test_project_profile_marks_a_new_agent_as_bootstrapped(
    tmp_path: Path,
) -> None:
    services = _make_services(tmp_path)
    services.user_repo.create(username="u", password_hash="h", role="user")
    user = services.user_repo.get_by_username("u")
    assert user is not None
    services.user_repo.set_preferences_json(user.id, json.dumps({"profile_ai_name": "小智"}))
    services.agent_repo.create(agent_id="a4", user_id=user.id, name="助手")

    registry = AgentManager(repos=services.repos, paths=services.paths)
    row = services.agent_repo.get("a4")
    assert row is not None

    await registry._project_profile_into_workspace(row)

    assert (registry.resolve_workspace_dir("a4") / ".bootstrapped").exists()


async def test_project_profile_keeps_onboarding_when_no_name_is_set(
    tmp_path: Path,
) -> None:
    services = _make_services(tmp_path)
    services.user_repo.create(username="u", password_hash="h", role="user")
    user = services.user_repo.get_by_username("u")
    assert user is not None
    services.user_repo.set_preferences_json(user.id, json.dumps({"profile_persona": "# 通用人设"}))
    services.agent_repo.create(agent_id="a5", user_id=user.id, name="助手")

    registry = AgentManager(repos=services.repos, paths=services.paths)
    row = services.agent_repo.get("a5")
    assert row is not None

    await registry._project_profile_into_workspace(row)

    workspace = registry.resolve_workspace_dir("a5")
    assert not (workspace / ".bootstrapped").exists()
    assert (workspace / "SOUL.md").exists()


async def test_apply_profile_to_all_reloads_running_agents_only(
    tmp_path: Path, monkeypatch
) -> None:
    services = _make_services(tmp_path)
    services.user_repo.create(username="u", password_hash="h", role="user")
    user = services.user_repo.get_by_username("u")
    assert user is not None
    services.agent_repo.create(agent_id="run1", user_id=user.id, name="r1")
    services.agent_repo.create(agent_id="stop1", user_id=user.id, name="s1")
    services.agent_repo.set_state("run1", "running")
    services.agent_repo.set_state("stop1", "stopped")

    registry = AgentManager(repos=services.repos, paths=services.paths)
    scheduled: list[str] = []
    monkeypatch.setattr(registry, "_schedule_reload", scheduled.append)

    registry.apply_profile_to_all(user.id)

    assert scheduled == ["run1"]


async def test_start_agent_projects_the_profile_into_the_workspace(
    tmp_path: Path,
) -> None:
    services = _make_services(tmp_path)
    services.user_repo.create(username="u", password_hash="h", role="user")
    user = services.user_repo.get_by_username("u")
    assert user is not None
    services.user_repo.set_preferences_json(user.id, json.dumps({"profile_ai_name": "小智"}))
    services.agent_repo.create(agent_id="a3", user_id=user.id, name="助手")

    registry = _make_registry(services)
    row = services.agent_repo.get("a3")
    assert row is not None

    await registry._start_agent(row)

    workspace = registry.resolve_workspace_dir("a3")
    content = (workspace / "USER.md").read_text(encoding="utf-8")
    assert "- **名字：** 小智" in content
