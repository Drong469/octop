"""Prune vendor payloads the product does not ship as features.

Pure packaging: no source is changed, everything here is re-derived on each
build, so the result is reproducible and reversible.

Target: ``botocore/data`` — one service definition per AWS service; the
workspace backend only reaches s3 (and sts for temporary credentials).
"""

from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

BOTOCORE_DATA_KEEP = ("s3", "sts")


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


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("packages", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    root = args.packages.resolve()
    if not root.is_dir():
        print(f"[prune] not a directory: {root}", file=sys.stderr)
        return 2

    data = prune_botocore(root, args.dry_run)
    total = sum(1 for p in root.rglob("*") if p.is_file())
    print(
        f"[prune] botocore/data removed={data} "
        f"(kept {','.join(BOTOCORE_DATA_KEEP)}); packages files now={total}"
        f"{' (dry run)' if args.dry_run else ''}",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
