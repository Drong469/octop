"""tests/unit/db/test_usage_by_day_model.py

Cross-tab (day × model) aggregation used by the Token usage dashboard trend
chart. Buckets must follow the viewer's local day, because the window bounds
are local too.
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from octop.infra.db.migrate import run_migrations
from octop.infra.db.pool import SqlitePool
from octop.infra.db.repos.agents import AgentRepo
from octop.infra.db.repos.usage import UsageRepo
from octop.infra.db.repos.users import UserRepo

TZ = "Asia/Shanghai"


def _ts(year: int, month: int, day: int, hour: int = 12, minute: int = 0) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=ZoneInfo(TZ)).timestamp())


def _repo(tmp_path: Path) -> tuple[UsageRepo, int]:
    db = SqlitePool(tmp_path / "u.db")
    run_migrations(db)
    uid = UserRepo(db).create(username="u", password_hash="h", role="user")
    AgentRepo(db).create(agent_id="a1", user_id=uid, name="a")
    return UsageRepo(db), uid


def test_by_day_model_groups_per_day_and_model(tmp_path: Path) -> None:
    repo, uid = _repo(tmp_path)
    rows = [
        # day 1, model A (10 in / 4 uncached / 6 cached / 5 out)
        (1, "m-a", {"input_tokens": 10, "uncached_input_tokens": 4, "cache_read_tokens": 6, "output_tokens": 5}),
        # day 1, model A again -> must merge with the row above
        (1, "m-a", {"input_tokens": 2, "output_tokens": 1}),
        # day 1, model B
        (1, "m-b", {"input_tokens": 7, "output_tokens": 3}),
        # day 2, model A
        (2, "m-a", {"input_tokens": 4, "output_tokens": 2}),
    ]
    for day, model, kw in rows:
        repo.record(
            agent_id="a1",
            user_id=uid,
            thread_id="t1",
            model=model,
            ts=_ts(2026, 10, day),
            **kw,
        )

    result = repo.summary(
        window="range:2026-10-01:2026-10-02",
        granularity="by_day_model",
        timezone=TZ,
    )
    buckets = result["buckets"]

    assert [(b["key"], b["model"]) for b in buckets] == [
        ("2026-10-01", "m-a"),
        ("2026-10-01", "m-b"),
        ("2026-10-02", "m-a"),
    ]

    merged = buckets[0]
    assert merged["input_tokens"] == 12
    # The second row omitted ``uncached_input_tokens``, and ``record()`` defaults
    # it to ``input_tokens`` (2), so the merged value is 4 + 2.
    assert merged["uncached_input_tokens"] == 6
    assert merged["cache_read_tokens"] == 6
    assert merged["output_tokens"] == 6
    assert merged["total_tokens"] == 18  # input + output, computed on write
    assert merged["turns"] == 2

    # Bucket totals reconcile with the roll-up totals.
    assert sum(b["total_tokens"] for b in buckets) == result["total_tokens"]
    assert sum(b["turns"] for b in buckets) == result["turns"]


def test_by_day_model_buckets_use_local_day(tmp_path: Path) -> None:
    """23:30 and 00:30 CST are the same UTC day but different local days."""
    repo, uid = _repo(tmp_path)
    repo.record(
        agent_id="a1",
        user_id=uid,
        thread_id="t1",
        model="m-a",
        input_tokens=1,
        output_tokens=1,
        ts=_ts(2026, 10, 1, 23, 30),
    )
    repo.record(
        agent_id="a1",
        user_id=uid,
        thread_id="t1",
        model="m-a",
        input_tokens=2,
        output_tokens=2,
        ts=_ts(2026, 10, 2, 0, 30),
    )

    result = repo.summary(
        window="range:2026-10-01:2026-10-02",
        granularity="by_day_model",
        timezone=TZ,
    )

    assert [(b["key"], b["total_tokens"]) for b in result["buckets"]] == [
        ("2026-10-01", 2),
        ("2026-10-02", 4),
    ]


def test_by_day_buckets_use_local_day(tmp_path: Path) -> None:
    """``by_day`` follows the same local-day rule as the cross-tab."""
    repo, uid = _repo(tmp_path)
    repo.record(
        agent_id="a1",
        user_id=uid,
        thread_id="t1",
        model="m-a",
        input_tokens=1,
        output_tokens=1,
        ts=_ts(2026, 10, 1, 23, 30),
    )
    repo.record(
        agent_id="a1",
        user_id=uid,
        thread_id="t1",
        model="m-a",
        input_tokens=2,
        output_tokens=2,
        ts=_ts(2026, 10, 2, 0, 30),
    )

    result = repo.summary(
        window="range:2026-10-01:2026-10-02",
        granularity="by_day",
        timezone=TZ,
    )

    # Ordered DESC by bucket, matching the existing by_day contract.
    assert [(b["key"], b["total_tokens"]) for b in result["buckets"]] == [
        ("2026-10-02", 4),
        ("2026-10-01", 2),
    ]


def test_by_day_model_empty_window(tmp_path: Path) -> None:
    repo, uid = _repo(tmp_path)
    repo.record(
        agent_id="a1",
        user_id=uid,
        thread_id="t1",
        model="m-a",
        input_tokens=5,
        output_tokens=5,
        ts=_ts(2026, 9, 1),
    )

    result = repo.summary(
        window="range:2026-10-01:2026-10-31",
        granularity="by_day_model",
        timezone=TZ,
    )

    assert result["buckets"] == []
    assert result["total_tokens"] == 0


def test_by_day_model_works_without_model(tmp_path: Path) -> None:
    """Rows written without a model collapse into the '(unknown)' bucket."""
    repo, uid = _repo(tmp_path)
    repo.record(
        agent_id="a1",
        user_id=uid,
        thread_id="t1",
        input_tokens=3,
        output_tokens=2,
        ts=_ts(2026, 10, 5),
    )

    result = repo.summary(
        window="day:2026-10-05",
        granularity="by_day_model",
        timezone=TZ,
    )

    assert [b["model"] for b in result["buckets"]] == ["(unknown)"]
    assert result["buckets"][0]["total_tokens"] == 5
