"""Default workspace root applied to newly created agents."""

from __future__ import annotations

from pathlib import Path

import pytest

from octop.infra.agents.workspace.dir import (
    WORKSPACE_DEFAULT_ROOT_KEY,
    apply_default_workspace_root,
    validate_workspace_root_path,
)


def test_ignores_empty_root() -> None:
    config = {"backend": {"type": "local_shell", "root_dir": "C:/"}}

    assert apply_default_workspace_root(config, None) is False
    assert apply_default_workspace_root(config, "   ") is False
    assert config["backend"]["root_dir"] == "C:/"


def test_points_a_local_backend_at_the_default_root() -> None:
    config = {"backend": {"type": "local_shell"}}

    assert apply_default_workspace_root(config, "D:/agent-data") is True
    assert config["backend"]["root_dir"].replace("\\", "/") == "D:/agent-data"
    # The workspace path stays the scoped default handled by seed_*.
    assert "workspace_dir" not in config


def test_keeps_an_explicit_root_dir() -> None:
    config = {"backend": {"type": "local_shell", "root_dir": "C:/"}}

    assert apply_default_workspace_root(config, "D:/agent-data") is False
    assert config["backend"]["root_dir"] == "C:/"


def test_keeps_an_explicit_workspace_dir() -> None:
    config = {"workspace_dir": "E:/custom/ws", "backend": {"type": "filesystem"}}

    assert apply_default_workspace_root(config, "D:/agent-data") is False
    assert "root_dir" not in config["backend"]


def test_ignores_non_local_backends() -> None:
    config = {"backend": {"type": "remote"}}

    assert apply_default_workspace_root(config, "D:/agent-data") is False
    assert "root_dir" not in config["backend"]


def test_handles_a_composite_default_backend() -> None:
    config = {
        "backend": {
            "type": "composite",
            "default": {"type": "filesystem"},
        }
    }

    assert apply_default_workspace_root(config, "D:/agent-data") is True
    assert config["backend"]["default"]["root_dir"].replace("\\", "/") == "D:/agent-data"


def test_ignores_configs_without_a_backend() -> None:
    assert apply_default_workspace_root({}, "D:/agent-data") is False


def test_setting_key_is_stable() -> None:
    assert WORKSPACE_DEFAULT_ROOT_KEY == "workspace.default_root"


def test_validate_accepts_an_existing_writable_directory(tmp_path: Path) -> None:
    assert validate_workspace_root_path(str(tmp_path)) == tmp_path


def test_validate_rejects_relative_and_missing_paths(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        validate_workspace_root_path("relative/dir")
    with pytest.raises(ValueError):
        validate_workspace_root_path(str(tmp_path / "missing"))
    with pytest.raises(ValueError):
        validate_workspace_root_path("  ")
