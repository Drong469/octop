"""Prune vendor payloads the product does not ship as features.

Pure packaging: no source is changed, everything here is re-derived on each
build, so the result is reproducible and reversible.

Two targets:

* ``lark_oapi`` — 10,727 modules. Nothing imports it at boot: the Feishu channel
  imports it inside ``_start_ws_client()`` and the bot creator script only on
  demand. The Feishu channel is not part of the delivered feature set, so the
  payload goes. Feishu *SSO login* is unaffected (it does not use this SDK).
* ``botocore/data`` — one service definition per AWS service; the workspace
  backend only reaches s3 (and sts for temporary credentials).

The check that matters before deleting lark: no module in the boot path may
import it. ``assert_no_boot_import`` enforces that by importing the real boot
path first and inspecting ``sys.modules``.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

BOTOCORE_DATA_KEEP = ("s3", "sts")
BOOT_MODULES = ("octop.infra.server", "octop.api.app")


BOOT_PROBE = r"""
import importlib.util, json, os, sys
from pathlib import Path

green = Path(os.environ["OCTOP_GREEN"]).resolve()
spec = importlib.util.spec_from_file_location("green_launch", green / "launch.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
mod._bootstrap()          # pywin32 DLL dirs, site.addsitedir, etc.

for name in json.loads(os.environ["OCTOP_BOOT_MODULES"]):
    importlib.import_module(name)

print(json.dumps([m for m in sys.modules if m == "lark_oapi" or m.startswith("lark_oapi.")]))
"""


def assert_no_boot_import(root: Path) -> None:
    """Abort if the boot path itself needs lark_oapi (would break the app).

    Runs in a child because the real boot needs ``launch._bootstrap()`` to wire
    up pywin32 DLL directories; importing here directly fails on pywintypes.
    """
    env = dict(os.environ)
    env.setdefault("OCTOP_GREEN", str(root.parent))
    env["OCTOP_BOOT_MODULES"] = repr(list(BOOT_MODULES)).replace("'", '"')
    env.setdefault("OCTOP_HOME", str(root.parent / ".prune-probe-home"))
    proc = subprocess.run(
        [sys.executable, "-W", "ignore", "-c", BOOT_PROBE],
        capture_output=True,
        text=True,
        env=env,
        timeout=600,
    )
    if proc.returncode != 0:
        raise SystemExit(f"[prune] boot probe failed:\n{proc.stderr[-2000:]}")
    loaded = json.loads(proc.stdout.strip().splitlines()[-1])
    if loaded:
        raise SystemExit(
            "[prune] boot path imports lark_oapi — refusing to delete it "
            f"({len(loaded)} modules, e.g. {loaded[0]})"
        )


def prune_lark(root: Path, dry_run: bool) -> int:
    pkg = root / "lark_oapi"
    if not pkg.is_dir():
        return 0
    count = sum(1 for p in pkg.rglob("*") if p.is_file())
    if not dry_run:
        shutil.rmtree(pkg, ignore_errors=True)
    return count


def prune_botocore(root: Path, dry_run: bool) -> int:
    data = root / "botocore" / "data"
    if not data.is_dir():
        return 0
    removed = 0
    for service in sorted(data.iterdir()):
        if not service.is_dir() or service.name in BOTOCORE_DATA_KEEP:
            continue
        removed += sum(1 for p in service.rglob("*") if p.is_file())
        if not dry_run:
            shutil.rmtree(service, ignore_errors=True)
    return removed


def prune_dev_tools(root: Path, dry_run: bool) -> int:
    """uv/uvx are build tools; the runtime never shells out to them (38MB)."""
    removed = 0
    bin_dir = root / "bin"
    if not bin_dir.is_dir():
        return 0
    for exe in sorted(bin_dir.glob("uv*.exe")):
        removed += exe.stat().st_size
        if not dry_run:
            exe.unlink()
    return removed


def prune_google_discovery_cache(root: Path, dry_run: bool) -> int:
    """googleapiclient ships a cache of every Google API schema (~98MB).

    The client downloads the schema it needs at call time, so removing the
    pre-baked cache costs a one-time fetch, not a feature.
    """
    cache = root / "googleapiclient" / "discovery_cache" / "documents"
    if not cache.is_dir():
        return 0
    removed = 0
    for doc in sorted(cache.glob("*.json")):
        removed += doc.stat().st_size
        if not dry_run:
            doc.unlink()
    return removed


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("packages", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--skip-boot-check", action="store_true")
    args = parser.parse_args()

    root = args.packages.resolve()
    if not root.is_dir():
        print(f"[prune] not a directory: {root}", file=sys.stderr)
        return 2

    if not args.skip_boot_check:
        assert_no_boot_import(root)

    lark = prune_lark(root, args.dry_run)
    data = prune_botocore(root, args.dry_run)
    dev_mb = prune_dev_tools(root, args.dry_run) / (1024 * 1024)
    gcache_mb = prune_google_discovery_cache(root, args.dry_run) / (1024 * 1024)
    total = sum(1 for p in root.rglob("*") if p.is_file())
    print(
        f"[prune] lark_oapi removed={lark}; botocore/data removed={data}; "
        f"uv removed={dev_mb:.1f}MB; google discovery cache removed={gcache_mb:.1f}MB; "
        f"packages files now={total}"
        f"{' (dry run)' if args.dry_run else ''}",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
