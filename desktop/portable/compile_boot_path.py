"""Precompile the modules a cold desktop start actually imports.

Two lessons baked in (see plan/v0.1b/002-startup-speed.md):
  * Shipping .pyc for every installed module adds ~25k files; on Windows each
    extracted file costs a few ms, so the compile saving was eaten by the
    extraction cost. Compile the boot path only.
  * Zip extraction resets source mtimes, which invalidates timestamp-based
    .pyc — the interpreter then silently recompiles everything at first launch.
    Write hash-based .pyc with unchecked validation instead: the portable tree
    is immutable, so no source check is needed.

Usage: <portable python> compile_boot_path.py <staging>/packages
"""

from __future__ import annotations

import asyncio
import os
import py_compile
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


def main() -> int:
    if len(sys.argv) < 2:
        print("usage: compile_boot_path.py <packages-dir>", file=sys.stderr)
        return 2

    packages = Path(sys.argv[1]).resolve()
    if not packages.is_dir():
        print(f"packages dir missing: {packages}", file=sys.stderr)
        return 2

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
