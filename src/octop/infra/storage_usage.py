"""On-disk usage of the application data directory (``OCTOP_HOME``).

Only the app directory is measured — the default workspace root may live
elsewhere, and the settings card intentionally reports the app footprint only.
A short TTL cache keeps the walk off the request path on repeated opens.
"""

from __future__ import annotations

import os
import shutil
import time
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

# Top-level directories that get their own bucket; everything else is "other".
_DIR_BUCKETS: tuple[tuple[str, str], ...] = (
    ("agents", "agents"),
    ("backups", "backups"),
    ("skill-packages", "skill-packages"),
    ("knowledge", "knowledge"),
    ("plugins", "plugins"),
    ("logs", "logs"),
)
_DB_PREFIX = "metactl.db"

BUCKET_KEYS: tuple[str, ...] = tuple(key for _, key in _DIR_BUCKETS) + (
    "database",
    "other",
)

_CACHE_TTL_SECONDS = 300.0


@dataclass(frozen=True)
class UsageBucket:
    key: str
    bytes: int


@dataclass(frozen=True)
class AppUsage:
    total_bytes: int
    buckets: tuple[UsageBucket, ...]


@dataclass(frozen=True)
class DiskUsage:
    total_bytes: int
    used_bytes: int
    free_bytes: int


_cache: dict[str, tuple[float, AppUsage]] = {}


def _tree_size(path: Path) -> int:
    total = 0
    for root, _dirs, files in os.walk(path, followlinks=False):
        for name in files:
            try:
                total += os.stat(os.path.join(root, name)).st_size
            except OSError:
                continue
    return total


def _file_size(path: Path) -> int:
    try:
        return path.stat().st_size
    except OSError:
        return 0


def _iter_top_level(home: Path) -> Iterator[Path]:
    try:
        entries = sorted(home.iterdir(), key=lambda item: item.name)
    except OSError:
        return
    yield from entries


def _compute(home: Path) -> AppUsage:
    totals: dict[str, int] = dict.fromkeys(BUCKET_KEYS, 0)
    dir_keys = dict(_DIR_BUCKETS)

    for entry in _iter_top_level(home):
        name = entry.name
        if entry.is_dir():
            key = dir_keys.get(name, "other")
            totals[key] += _tree_size(entry)
            continue
        if name.startswith(_DB_PREFIX):
            totals["database"] += _file_size(entry)
            continue
        totals["other"] += _file_size(entry)

    buckets = tuple(UsageBucket(key=key, bytes=totals[key]) for key in BUCKET_KEYS)
    return AppUsage(total_bytes=sum(totals.values()), buckets=buckets)


def app_usage(home: Path, *, use_cache: bool = True) -> AppUsage:
    """Usage of ``home`` broken down by area."""
    key = str(Path(home).expanduser())
    now = time.monotonic()
    if use_cache:
        cached = _cache.get(key)
        if cached is not None and now - cached[0] < _CACHE_TTL_SECONDS:
            return cached[1]

    usage = _compute(Path(key))
    _cache[key] = (now, usage)
    return usage


def clear_cache() -> None:
    """Drop cached usage (tests, or after a directory change)."""
    _cache.clear()


def disk_usage(path: Path) -> DiskUsage:
    """Total / used / free bytes of the volume holding ``path``."""
    target = Path(path).expanduser()
    while not target.exists() and target != target.parent:
        target = target.parent
    try:
        total, _used, free = shutil.disk_usage(target)
    except OSError:
        return DiskUsage(total_bytes=0, used_bytes=0, free_bytes=0)
    return DiskUsage(
        total_bytes=total,
        used_bytes=total - free,
        free_bytes=free,
    )
