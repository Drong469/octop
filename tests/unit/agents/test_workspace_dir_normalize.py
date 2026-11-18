"""tests/unit/agents/test_workspace_dir_normalize.py"""

from __future__ import annotations

from pathlib import Path


def test_get_config_rewrites_and_persists_legacy_workspace_dir(
    tmp_path: Path, monkeypatch
) -> None:
    import json

    from octop.config import OctopConfig
    from octop.infra.agents.manager import AgentManager
    from octop.infra.db.migrate import run_migrations
    from octop.infra.db.pool import SqlitePool
    from octop.infra.db.services import build_shared_services
    from octop.infra.utils.paths import PathLayout

    home = tmp_path / "home"
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: home))
    paths = PathLayout(home / ".metactl")
    db = SqlitePool(tmp_path / "factory.db")
    run_migrations(db)
    services = build_shared_services(db=db, paths=paths, config=OctopConfig())
    manager = AgentManager(repos=services.repos, paths=paths)

    legacy_dir = str(home / ".octop" / "agents" / "ag1")
    services.repos.agent_repo.create(
        agent_id="ag1",
        user_id=None,
        name="Bot",
        config_json=json.dumps({"workspace_dir": legacy_dir}),
    )

    cfg = manager.get_config("ag1")

    expected = str(paths.root / "agents" / "ag1")
    assert cfg["workspace_dir"] == expected
    row = services.repos.agent_repo.get("ag1")
    assert row is not None
    assert json.loads(row.config_json or "{}")["workspace_dir"] == expected


def test_workspace_dir_from_config_json_drops_legacy_prefix(
    tmp_path: Path, monkeypatch
) -> None:
    import json

    from octop.infra.agents.workspace.dir import workspace_dir_from_config_json
    from octop.infra.utils.paths import PathLayout

    home = tmp_path / "home"
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: home))
    paths = PathLayout(home / ".metactl")
    config_json = json.dumps({"workspace_dir": str(home / ".octop" / "agents" / "ag1")})

    out = workspace_dir_from_config_json(
        config_json, paths=paths, agent_id="ag1", ensure=False
    )

    assert out == paths.root / "agents" / "ag1"


def test_normalize_leaves_other_paths_alone(tmp_path: Path, monkeypatch) -> None:
    from octop.infra.agents.workspace.dir import normalize_legacy_workspace_dir
    from octop.infra.utils.paths import PathLayout

    home = tmp_path / "home"
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: home))
    paths = PathLayout(home / ".metactl")

    values = [
        str(tmp_path / "elsewhere" / "ws"),
        "/.octop/workspaces/ag1",
        "D:/work/ws",
        "",
    ]
    for value in values:
        cfg = {"workspace_dir": value}
        assert normalize_legacy_workspace_dir(cfg, paths=paths) is False
        assert cfg["workspace_dir"] == value


def test_rewrites_workspace_dir_under_legacy_root(tmp_path: Path, monkeypatch) -> None:
    from octop.infra.agents.workspace.dir import normalize_legacy_workspace_dir
    from octop.infra.utils.paths import PathLayout

    home = tmp_path / "home"
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: home))
    paths = PathLayout(home / ".metactl")
    cfg = {
        "workspace_dir": str(home / ".octop" / "agents" / "main"),
        "backend": {"type": "local_shell", "virtual_mode": True},
    }

    assert normalize_legacy_workspace_dir(cfg, paths=paths) is True
    assert cfg["workspace_dir"] == str(paths.root / "agents" / "main")
    assert cfg["backend"] == {"type": "local_shell", "virtual_mode": True}
