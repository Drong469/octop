"""Tests for SubagentCatalog bundled library."""

from __future__ import annotations

import asyncio
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace

import pytest

from octop.infra.agents.subagents.catalog import (
    TRANSLATION_PLACEHOLDER_NAME,
    SubagentCatalog,
    default_package_root,
    slugify,
)
from octop.infra.server import OctopServer
from octop.launch import _cancel_background_task, _schedule_subagent_catalog_warmup


def _make_locale(
    root: Path,
    locale: str,
    divisions: dict[str, dict[str, str]],
    agents: dict[str, dict[str, str]],
) -> None:
    """Stamp out ``root/<locale>/divisions.json`` and per-division .md files."""
    locale_root = root / "library" / locale
    locale_root.mkdir(parents=True, exist_ok=True)
    (locale_root / "divisions.json").write_text(
        json.dumps({"divisions": divisions}, ensure_ascii=False),
        encoding="utf-8",
    )
    # group by division
    by_div: dict[str, list[tuple[str, dict[str, str]]]] = {}
    for slug, spec in agents.items():
        by_div.setdefault(spec["division"], []).append((slug, spec))
    for div_id, entries in by_div.items():
        div_dir = locale_root / div_id
        div_dir.mkdir(parents=True, exist_ok=True)
        for _slug, spec in entries:
            front_lines = ["---"]
            for key in ("name", "description", "color", "emoji"):
                if key in spec:
                    front_lines.append(f"{key}: {spec[key]}")
            front_lines.append("---")
            front = "\n".join(front_lines) + "\n"
            body = f"# {spec['name']}\n\n{spec.get('body', '')}"
            # File stem = "{div_id}-{slug}" — this is the canonical slug used
            # by the catalog (file-stem-based slug scheme).
            (div_dir / f"{div_id}-{_slug}.md").write_text(
                front + "\n" + body,
                encoding="utf-8",
            )


def _make_library(tmp_path: Path) -> Path:
    root = tmp_path / "subagents"
    root.mkdir()
    divisions = {
        "engineering": {"label": "Engineering", "icon": "Code", "color": "#3B82F6"},
        "testing": {"label": "Testing", "icon": "FlaskConical", "color": "#F59E0B"},
    }
    # English source of truth
    en_agents = {
        "software-architect": {
            "division": "engineering",
            "name": "Software Architect",
            "description": "Designs scalable systems",
            "emoji": "🏛️",
            "color": "indigo",
            "body": "Original English body.",
        },
        "api-tester": {
            "division": "testing",
            "name": "API Tester",
            "description": "Tests HTTP APIs",
            "body": "Original English API tester body.",
        },
    }
    _make_locale(root, "en", divisions, en_agents)
    # Translated zh version for software-architect; api-tester is a placeholder
    zh_divisions = {
        "engineering": {"label": "工程", "icon": "Code", "color": "#3B82F6"},
        "testing": {"label": "测试", "icon": "FlaskConical", "color": "#F59E0B"},
    }
    zh_agents = {
        "software-architect": {
            "division": "engineering",
            "name": "软件架构师",
            "description": "设计可扩展系统",
            "body": "中文正文",
        },
        "api-tester": {
            "division": "testing",
            "name": TRANSLATION_PLACEHOLDER_NAME,
            "description": "TODO",
        },
    }
    _make_locale(root, "zh", zh_divisions, zh_agents)
    return root


# Canonical slug is the file stem: "{division}-{agent-key}"
_SA_SLUG = "engineering-software-architect"
_AT_SLUG = "testing-api-tester"


def test_slugify() -> None:
    assert slugify("Software Architect") == "software-architect"


def test_catalog_loads_agent_files(tmp_path: Path) -> None:
    catalog = SubagentCatalog(_make_library(tmp_path))
    catalog.refresh()

    assert len(catalog.list_summaries()) == 2
    item = catalog.get(_SA_SLUG)
    assert item is not None
    assert item.summary.division == "engineering"
    # summary.name reflects the authoritative (default=zh) locale name.
    assert item.summary.name == "软件架构师"
    assert "Software Architect" in item.content_for("en")


def test_catalog_filters_by_division_and_query(tmp_path: Path) -> None:
    catalog = SubagentCatalog(_make_library(tmp_path))
    catalog.refresh()

    eng_only = catalog.list_summaries(division="engineering")
    assert len(eng_only) == 1
    assert eng_only[0].slug == _SA_SLUG

    searched = catalog.list_summaries(query="api")
    assert len(searched) == 1
    assert searched[0].slug == _AT_SLUG


def test_catalog_localized_names(tmp_path: Path) -> None:
    catalog = SubagentCatalog(_make_library(tmp_path))
    catalog.refresh()

    sa = catalog.get(_SA_SLUG)
    assert sa is not None
    # English locale reads the en frontmatter name; zh locale reads the
    # translated zh frontmatter name.
    assert sa.name_for("en") == "Software Architect"
    assert sa.name_for("zh") == "软件架构师"
    assert sa.description_for("en") == "Designs scalable systems"
    assert sa.description_for("zh") == "设计可扩展系统"
    assert "Original English body." in sa.content_for("en")
    assert "中文正文" in sa.content_for("zh")


def test_catalog_no_fallback_for_untranslated_locale(tmp_path: Path) -> None:
    catalog = SubagentCatalog(_make_library(tmp_path))
    catalog.refresh()

    api = catalog.get(_AT_SLUG)
    assert api is not None
    # The zh/ file is a placeholder (excluded from the catalog) so
    # content_for('zh') returns empty string (no fallback).
    assert api.content_for("zh") == ""
    assert api.summary.available_locales == ("en",)
    # The agent should not appear in zh locale summaries.
    zh_rows = catalog.list_summaries(locale="zh")
    assert all(r.slug != _AT_SLUG for r in zh_rows)


def test_catalog_list_summaries_localized(tmp_path: Path) -> None:
    catalog = SubagentCatalog(_make_library(tmp_path))
    catalog.refresh()

    zh_rows = catalog.list_summaries(locale="zh")
    sa = next(r for r in zh_rows if r.slug == _SA_SLUG)
    assert sa.description == "设计可扩展系统"
    en_rows = catalog.list_summaries(locale="en")
    sa_en = next(r for r in en_rows if r.slug == _SA_SLUG)
    assert sa_en.description == "Designs scalable systems"


def test_catalog_list_divisions_localized(tmp_path: Path) -> None:
    catalog = SubagentCatalog(_make_library(tmp_path))
    catalog.refresh()

    zh_divs = catalog.list_divisions(locale="zh")
    eng = next(d for d in zh_divs if d["id"] == "engineering")
    assert eng["label"] == "工程"
    assert eng["labels"]["en"] == "Engineering"
    assert eng["labels"]["zh"] == "工程"
    en_divs = catalog.list_divisions(locale="en")
    eng_en = next(d for d in en_divs if d["id"] == "engineering")
    assert eng_en["label"] == "Engineering"


def test_bundled_library_non_empty() -> None:
    catalog = SubagentCatalog(default_package_root())
    catalog.refresh()
    assert len(catalog.list_summaries()) > 100
    assert len(catalog.list_divisions()) == 19
    assert catalog.get("engineering-software-architect") is not None


def test_bundled_library_en_path_exists() -> None:
    """The migration produced ``library/en/`` with 217 agent files."""
    library_root = default_package_root() / "library"
    en_root = library_root / "en"
    assert en_root.is_dir(), "library/en/ should exist after migration"
    en_agents = sum(1 for _ in en_root.rglob("*.md"))
    assert en_agents > 100


def test_bundled_library_zh_path_exists() -> None:
    """The migration produced ``library/zh/`` with placeholder files."""
    library_root = default_package_root() / "library"
    zh_root = library_root / "zh"
    assert zh_root.is_dir(), "library/zh/ should exist after migration"
    # Each division should have at least a README + the per-file placeholders
    for div_dir in zh_root.iterdir():
        if not div_dir.is_dir():
            continue
        md_files = list(div_dir.glob("*.md"))
        assert md_files, f"zh/{div_dir.name}/ has no markdown files"


def test_catalog_lazy_loads_on_first_read(tmp_path: Path) -> None:
    lib_root = _make_library(tmp_path)
    catalog = SubagentCatalog(lib_root)
    assert catalog.loaded is False

    rows = catalog.list_summaries()
    assert catalog.loaded is True
    assert len(rows) == 2

    catalog2 = SubagentCatalog(lib_root)
    assert catalog2.loaded is False
    item = catalog2.get(_SA_SLUG)
    assert item is not None
    assert catalog2.loaded is True

    catalog3 = SubagentCatalog(lib_root)
    assert catalog3.loaded is False
    divs = catalog3.list_divisions()
    assert len(divs) == 2
    assert catalog3.loaded is True

    catalog4 = SubagentCatalog(lib_root)
    assert catalog4.loaded is False
    div = catalog4.get_division("engineering")
    assert div is not None
    assert div.label == "工程"
    assert catalog4.loaded is True


def test_catalog_ensure_loaded_thread_safe_once(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    catalog = SubagentCatalog(_make_library(tmp_path))
    calls = 0
    orig_refresh = catalog.refresh
    workers = 4
    barrier = threading.Barrier(workers)

    def _counting_refresh() -> None:
        nonlocal calls
        calls += 1
        orig_refresh()

    monkeypatch.setattr(catalog, "refresh", _counting_refresh)

    def _worker(_: int) -> None:
        barrier.wait()
        catalog.ensure_loaded()

    with ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(_worker, range(workers)))

    assert calls == 1
    assert catalog.loaded is True
    assert len(catalog.list_summaries()) == 2


def test_catalog_refresh_preserves_snapshot_until_swap(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    catalog = SubagentCatalog(_make_library(tmp_path))
    catalog.ensure_loaded()
    assert len(catalog.list_summaries()) == 2

    mid_scan_counts: list[int] = []
    mid_scan_div_labels: list[str] = []
    orig_scan_locale = catalog._scan_locale

    def _spying_scan_locale(locale: str, locale_root: Path, divisions: dict) -> dict:
        if not mid_scan_counts:
            mid_scan_counts.append(len(catalog.list_summaries()))
            div = catalog.get_division("engineering")
            mid_scan_div_labels.append(div.label if div else "")
        return orig_scan_locale(locale, locale_root, divisions)

    monkeypatch.setattr(catalog, "_scan_locale", _spying_scan_locale)
    catalog.refresh()

    assert mid_scan_counts == [2]
    assert mid_scan_div_labels == ["工程"]
    assert len(catalog.list_summaries()) == 2


async def test_server_start_defers_subagent_catalog_scan(tmp_path: Path) -> None:
    srv = OctopServer(home=tmp_path)
    await srv.start()
    try:
        assert srv.subagent_catalog is not None
        assert srv.subagent_catalog.loaded is False
    finally:
        await srv.stop()


async def test_schedule_subagent_catalog_warmup_waits_for_server_started(
    tmp_path: Path,
) -> None:
    srv = OctopServer(home=tmp_path)
    srv.subagent_catalog = SubagentCatalog(_make_library(tmp_path))
    fake_server = SimpleNamespace(started=False)

    task = _schedule_subagent_catalog_warmup(srv, [fake_server])
    assert task is not None
    await asyncio.sleep(0.08)
    assert srv.subagent_catalog.loaded is False

    fake_server.started = True
    await asyncio.wait_for(task, timeout=2.0)
    assert srv.subagent_catalog.loaded is True

    # Already-loaded catalog does not spawn another task; cancel helper handles None safely.
    assert _schedule_subagent_catalog_warmup(srv, [fake_server]) is None
    await _cancel_background_task(None)
