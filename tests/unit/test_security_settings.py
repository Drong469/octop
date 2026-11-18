"""Tests for security settings store."""

from __future__ import annotations

from unittest.mock import MagicMock

from octop_harness.security.models import SecurityPolicy

from octop.infra.agents.security import SecuritySettingsStore, tool_execution_may_pause


def test_load_defaults_when_missing() -> None:
    repo = MagicMock()
    repo.get.return_value = None
    store = SecuritySettingsStore(settings_repo=repo)
    policy = store.load()
    # Human approval ships on: the high-risk tools pause before running.
    assert policy.hitl.enabled is True
    assert policy.tool_guard.enabled is True
    assert policy.tool_guard.mode == "warn"
    interrupt_on = policy.resolve_interrupt_on()
    assert interrupt_on is not None
    assert {"bash", "execute", "write_file", "edit_file", "delete"} <= set(interrupt_on)


def test_save_round_trip() -> None:
    repo = MagicMock()
    repo.get.return_value = None
    store = SecuritySettingsStore(settings_repo=repo)
    policy = SecurityPolicy.from_dict({"hitl": {"enabled": False}})
    saved = store.save(policy)
    assert saved.hitl.enabled is False
    repo.set.assert_called_once()
    key, raw = repo.set.call_args[0]
    assert key == "security_policy"
    assert '"enabled": false' in raw or '"enabled": false' in raw.replace(" ", "")


def test_tool_execution_may_pause() -> None:
    assert tool_execution_may_pause(SecurityPolicy.defaults()) is False
    assert tool_execution_may_pause(SecurityPolicy.from_dict({"hitl": {"enabled": True}})) is True
    assert (
        tool_execution_may_pause(
            SecurityPolicy.from_dict({"tool_guard": {"enabled": True, "mode": "require_approval"}})
        )
        is True
    )
    assert (
        tool_execution_may_pause(
            SecurityPolicy.from_dict({"tool_guard": {"enabled": False, "mode": "require_approval"}})
        )
        is False
    )


def test_saved_policy_wins_over_new_default() -> None:
    """An explicit "off" survives the default flip (existing deployments)."""
    repo = MagicMock()
    repo.get.return_value = '{"hitl": {"enabled": false}}'
    store = SecuritySettingsStore(settings_repo=repo)
    assert store.load().hitl.enabled is False
