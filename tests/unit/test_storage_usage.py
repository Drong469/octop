"""Storage usage aggregation for the application data directory."""

from __future__ import annotations

from pathlib import Path

from octop.infra import storage_usage


def _write(path: Path, size: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"x" * size)


def _sample_home(root: Path) -> Path:
    _write(root / "agents" / "a1" / "file.bin", 1000)
    _write(root / "logs" / "metactl.log", 500)
    _write(root / "metactl.db", 200)
    _write(root / "metactl.db-wal", 100)
    _write(root / "skill-packages" / "s" / "SKILL.md", 50)
    _write(root / "notes.txt", 10)
    return root


def test_breaks_down_usage_by_area(tmp_path: Path) -> None:
    home = _sample_home(tmp_path / ".octop")

    usage = storage_usage.app_usage(home, use_cache=False)

    buckets = {bucket.key: bucket.bytes for bucket in usage.buckets}
    assert buckets["agents"] == 1000
    assert buckets["logs"] == 500
    assert buckets["database"] == 300
    assert buckets["skill-packages"] == 50
    assert buckets["other"] == 10
    assert buckets.get("backups", 0) == 0
    assert usage.total_bytes == 1860


def test_missing_home_reports_zero(tmp_path: Path) -> None:
    usage = storage_usage.app_usage(tmp_path / "does-not-exist", use_cache=False)

    assert usage.total_bytes == 0
    assert all(bucket.bytes == 0 for bucket in usage.buckets)


def test_cache_reuses_the_previous_result_until_cleared(tmp_path: Path) -> None:
    home = _sample_home(tmp_path / ".octop")

    first = storage_usage.app_usage(home)
    _write(home / "agents" / "a2.bin", 4000)
    assert storage_usage.app_usage(home).total_bytes == first.total_bytes

    storage_usage.clear_cache()
    assert storage_usage.app_usage(home).total_bytes == first.total_bytes + 4000


def test_disk_usage_reports_a_consistent_snapshot(tmp_path: Path) -> None:
    snapshot = storage_usage.disk_usage(tmp_path)

    assert snapshot.total_bytes > 0
    assert 0 <= snapshot.used_bytes <= snapshot.total_bytes
    assert snapshot.free_bytes <= snapshot.total_bytes
