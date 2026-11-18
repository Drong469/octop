"""tests/unit/utils/test_browser_record_replay_dir.py"""

from __future__ import annotations

import os
from pathlib import Path


def test_configure_browser_record_replay_dir_uses_data_root(tmp_path: Path) -> None:
    from octop.infra.utils.browser_media import configure_browser_record_replay_dir

    root = tmp_path / ".metactl"
    target = configure_browser_record_replay_dir(root)

    assert target == root / "browser" / "record-replay"
    assert target.is_dir()
    assert os.environ["BROWSER_RECORD_REPLAY_DIR"] == str(target)


def test_record_replay_settings_follow_configured_dir(tmp_path: Path) -> None:
    from octop_browser.record.settings import RecordReplaySettings

    from octop.infra.utils.browser_media import configure_browser_record_replay_dir

    target = configure_browser_record_replay_dir(tmp_path / ".metactl")

    assert Path(RecordReplaySettings().base_dir) == target


def test_configure_browser_record_replay_dir_defaults_to_path_layout(
    tmp_path: Path, monkeypatch
) -> None:
    from octop.infra.utils.browser_media import configure_browser_record_replay_dir

    monkeypatch.setenv("OCTOP_HOME", str(tmp_path / "custom-home"))
    target = configure_browser_record_replay_dir()

    assert target == tmp_path / "custom-home" / "browser" / "record-replay"
    assert os.environ["BROWSER_RECORD_REPLAY_DIR"] == str(target)
