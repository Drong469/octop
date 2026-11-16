#!/usr/bin/env python3
"""Fail packaging when PORTABLE_ZIP does not match the requested VERSION."""

from __future__ import annotations

import sys
import zipfile
from pathlib import Path


def main(argv: list[str]) -> int:
    if len(argv) != 3:
        print(f"usage: {argv[0]} <portable.zip> <expected-version>", file=sys.stderr)
        return 2

    zip_path = Path(argv[1])
    expected = argv[2].strip()
    if not zip_path.is_file():
        print(f"portable zip not found: {zip_path}", file=sys.stderr)
        return 1

    try:
        with zipfile.ZipFile(zip_path) as archive:
            candidates = [
                name
                for name in archive.namelist()
                if name == "VERSION.txt" or name.endswith("/VERSION.txt")
            ]
            if len(candidates) != 1:
                print(
                    f"expected exactly one VERSION.txt in {zip_path}, found {len(candidates)}",
                    file=sys.stderr,
                )
                return 1
            text = archive.read(candidates[0]).decode("utf-8", "replace")
    except (OSError, zipfile.BadZipFile) as exc:
        print(f"cannot read portable zip {zip_path}: {exc}", file=sys.stderr)
        return 1

    actual = ""
    for line in text.splitlines():
        if line.strip().startswith("octop_version="):
            actual = line.split("=", 1)[1].strip()
            break

    if actual != expected:
        print(
            f"portable zip version mismatch: {zip_path} has {actual or '<missing>'}, "
            f"installer expects {expected}",
            file=sys.stderr,
        )
        return 1

    print(f"portable zip version ok: {actual}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
