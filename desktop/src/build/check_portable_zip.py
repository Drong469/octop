#!/usr/bin/env python3
"""Fail packaging when PORTABLE_ZIP does not match the requested VERSION."""

from __future__ import annotations

import argparse
import sys
import zipfile
from pathlib import Path


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Validate bundled portable zip VERSION.txt and optionally extract it.",
    )
    parser.add_argument("portable_zip", type=Path, help="Path to portable archive (.zip)")
    parser.add_argument("expected_version", help="Expected octop_version in VERSION.txt")
    parser.add_argument(
        "--write-meta",
        type=Path,
        default=None,
        help="Write the extracted VERSION.txt text to this path for go:embed.",
    )
    parser.add_argument(
        "--skip-version-check",
        action="store_true",
        help="Extract metadata without failing on expected_version mismatch.",
    )
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = _parse_args(argv[1:])
    zip_path: Path = args.portable_zip
    expected = str(args.expected_version).strip()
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

    if not args.skip_version_check and actual != expected:
        print(
            f"portable zip version mismatch: {zip_path} has {actual or '<missing>'}, "
            f"installer expects {expected}",
            file=sys.stderr,
        )
        return 1

    if args.write_meta is not None:
        args.write_meta.parent.mkdir(parents=True, exist_ok=True)
        normalized = text.replace("\r\n", "\n")
        if normalized and not normalized.endswith("\n"):
            normalized += "\n"
        args.write_meta.write_text(normalized, encoding="utf-8", newline="\n")

    print(f"portable zip version ok: {actual}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
