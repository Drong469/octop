"""Skill-package mounting must work on Windows drive-root backends.

Regression for the upstream gap where `_backend_supports_host_skill_packages`
accepted only a literal ``"/"`` or the workspace root, and where host absolute
Windows paths were handed to the harness unchanged (its path rules treat only
``/``-prefixed strings as absolute).
"""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from octop.infra.agents.manager import AgentManager
from octop.infra.agents.workspace.dir import backend_virtual_path

WORKSPACE = Path(r"C:\Users\demo\.octop\agents\AGENT1")
SKILL_DIR = Path(r"C:\Users\demo\.octop\skill-packages\pkg-1\skills")
OTHER_DRIVE_SKILL_DIR = Path(r"D:\octop-data\skill-packages\pkg-1\skills")


def _supports(root_dir: str, package_roots: list[Path]) -> bool:
    return AgentManager._backend_supports_host_skill_packages(
        {"type": "local_shell", "root_dir": root_dir, "virtual_mode": True},
        workspace_dir=WORKSPACE,
        package_roots=package_roots,
    )


pytestmark = pytest.mark.skipif(
    os.name != "nt", reason="drive-root semantics only exist on Windows"
)


def test_drive_root_accepts_packages_on_the_same_drive() -> None:
    assert _supports("C:/", [SKILL_DIR]) is True


def test_drive_root_rejects_packages_on_another_drive() -> None:
    assert _supports("C:/", [OTHER_DRIVE_SKILL_DIR]) is False


def test_workspace_root_rejects_packages_outside_the_workspace() -> None:
    assert _supports(str(WORKSPACE), [SKILL_DIR]) is False


def test_workspace_root_accepts_packages_inside_the_workspace(tmp_path: Path) -> None:
    inside = WORKSPACE / ".octop" / "skills" / "pkg"
    assert _supports(str(WORKSPACE), [inside]) is True


def test_virtual_path_drops_the_drive_letter() -> None:
    assert (
        backend_virtual_path(SKILL_DIR, root_dir="C:/")
        == "/Users/demo/.octop/skill-packages/pkg-1/skills"
    )


def test_virtual_path_allows_an_ancestor_root() -> None:
    assert (
        backend_virtual_path(SKILL_DIR, root_dir=r"C:\Users\demo\.octop")
        == "/skill-packages/pkg-1/skills"
    )


def test_virtual_path_rejects_other_drives() -> None:
    assert backend_virtual_path(OTHER_DRIVE_SKILL_DIR, root_dir="C:/") is None


def test_virtual_path_rejects_outside_scoped_workspace() -> None:
    assert backend_virtual_path(SKILL_DIR, root_dir=str(WORKSPACE)) is None


def test_ancestor_root_accepts_packages_below_it() -> None:
    assert _supports(r"C:\Users\demo\.octop", [SKILL_DIR]) is True
