"""Precompile the modules a cold desktop start actually imports.

Two lessons baked in (see plan/v0.1b/002-startup-speed.md):
  * Shipping .pyc for every installed module adds ~25k files; on Windows each
    extracted file costs a few ms, so the compile saving was eaten by the
    extraction cost. Compile the boot path only.
  * Zip extraction resets source mtimes, which invalidates timestamp-based
    .pyc — the interpreter then silently recompiles everything at first launch.
    Write hash-based .pyc with unchecked validation instead: the portable tree
    is immutable, so no source check is needed.

Usage: <portable python> compile_boot_path.py [--no-clean] <staging>/packages

By default, stale ``packages/**/__pycache__`` directories are removed before
boot-path compilation so reused staging trees never leak outdated ``.pyc``
files into ``packages/modules.zip``. Pass ``--no-clean`` to keep them.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import py_compile
import shutil
import site
import sys
from pathlib import Path


def _bootstrap(packages: Path) -> None:
    site.addsitedir(str(packages))
    if sys.platform == "win32":
        dll_dir = packages / "pywin32_system32"
        if dll_dir.is_dir():
            os.add_dll_directory(str(dll_dir))


def _run_boot() -> None:
    """Import (and boot) the same path the desktop shell takes.

    ``build_app`` belongs here: routing pulls in every router module, and a
    boot probe without it under-counts the module set that packages/modules.zip
    is built from (plan/v0.1b/007).
    """
    import octop.cli.main  # noqa: F401
    import octop.launch  # noqa: F401
    from octop.api.app import build_app
    from octop.infra.server import OctopServer

    async def _start_stop() -> None:
        server = OctopServer()
        await server.start()
        build_app(server)
        await server.stop()

    asyncio.run(_start_stop())


def clean_pycache(packages: Path) -> tuple[int, int]:
    """Remove stale __pycache__ trees before boot-path compilation."""
    dirs_removed = 0
    pyc_removed = 0
    for cache_dir in sorted(packages.rglob("__pycache__")):
        if not cache_dir.is_dir():
            continue
        pyc_removed += sum(1 for p in cache_dir.rglob("*.pyc") if p.is_file())
        shutil.rmtree(cache_dir)
        dirs_removed += 1
    return dirs_removed, pyc_removed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packages", type=Path, help="Path to staging packages/ directory.")
    parser.add_argument(
        "--no-clean",
        action="store_true",
        help="Keep existing packages/**/__pycache__ before boot-path compilation.",
    )
    args = parser.parse_args(argv)

    packages = args.packages.resolve()
    if not packages.is_dir():
        print(f"packages dir missing: {packages}", file=sys.stderr)
        return 2

    if not args.no_clean:
        dirs_removed, pyc_removed = clean_pycache(packages)
        print(f"[compile-boot] cleaned stale __pycache__: dirs={dirs_removed} pyc={pyc_removed}")

    _bootstrap(packages)
    try:
        _run_boot()
    except Exception as exc:  # noqa: BLE001
        # A failed boot must not fail packaging; compile whatever was imported.
        print(f"boot probe failed ({exc!r}) — compiling partial set", file=sys.stderr)

    compiled = 0
    failed = 0
    for module in list(sys.modules.values()):
        source = getattr(module, "__file__", None)
        if not source or not source.endswith(".py"):
            continue
        try:
            path = Path(source).resolve()
        except OSError:
            continue
        if packages not in path.parents:
            continue
        try:
            py_compile.compile(
                str(path),
                doraise=True,
                invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH,
            )
            compiled += 1
        except Exception as exc:  # noqa: BLE001
            failed += 1
            print(f"skip {path.name}: {exc}", file=sys.stderr)

    print(f"boot modules precompiled={compiled} failed={failed}")
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
