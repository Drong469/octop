"""Archive selected pure-Python packages into ``packages/<pkg>.zip`` + ``.pth``.

Targets third-party SDKs (currently ``lark_oapi``) that ship 10k+ loose
``.py`` files without binary extensions or runtime ``__file__`` data reads,
reducing green-zip extraction cost while preserving ``*.dist-info`` and disk
sources for all other packages (plan/v0.1f/003 S6).
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from typing import Any

ARCHIVE_PACKAGES = ("lark_oapi",)
REQUIRED_ENTRIES: dict[str, tuple[str, ...]] = {
    "lark_oapi": ("lark_oapi/__init__.pyc", "lark_oapi/ws/client.pyc"),
}


def _load_zip_modules() -> Any:
    try:
        import zip_modules  # type: ignore[import-not-found]

        return zip_modules
    except ImportError as exc:
        helper_path = Path(__file__).resolve().with_name("zip_modules.py")
        spec = importlib.util.spec_from_file_location("zip_modules", helper_path)
        if spec is None or spec.loader is None:
            raise ImportError(f"cannot load zip_modules helper from {helper_path}") from exc
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


def _verify_archive(archive: Path, required: tuple[str, ...]) -> int:
    with zipfile.ZipFile(archive) as zf:
        bad = zf.testzip()
        if bad is not None:
            raise RuntimeError(f"corrupt zip entry {bad!r} in {archive}")
        names = set(zf.namelist())
    missing = [entry for entry in required if entry not in names]
    if missing:
        raise RuntimeError(f"missing required entry {missing} in {archive}")
    return len(names)


def _ensure_pth(pth: Path, archive_name: str, *, dry_run: bool) -> None:
    expected = f"{archive_name}\n"
    if dry_run:
        return
    if pth.is_file() and pth.read_text(encoding="utf-8") == expected:
        return
    pth.write_text(expected, encoding="utf-8", newline="\n")


def archive_package(packages: Path, name: str, *, dry_run: bool = False) -> dict[str, object]:
    """Compile and archive *name* into ``packages/<name>.zip`` + ``.pth``."""
    pkg_dir = packages / name
    archive = packages / f"{name}.zip"
    pth = packages / f"{name}.pth"
    required = REQUIRED_ENTRIES.get(name, (f"{name}/__init__.pyc",))

    if not pkg_dir.is_dir():
        if archive.is_file():
            entries = _verify_archive(archive, required)
            _ensure_pth(pth, archive.name, dry_run=dry_run)
            print(
                f"[archive-packages] {name}: already archived ({archive.name}, entries={entries})",
                file=sys.stderr,
            )
            return {"package": name, "status": "already_archived", "entries": entries}
        print(
            f"[archive-packages] {name}: not present under {packages}; skipping",
            file=sys.stderr,
        )
        return {"package": name, "status": "missing"}

    zm = _load_zip_modules()
    verdict, reason = zm.classify(pkg_dir, packages)
    if verdict != "candidate":
        raise SystemExit(f"[archive-packages] refusing to archive {name}: {verdict} ({reason})")

    removed_files = sum(1 for p in pkg_dir.rglob("*") if p.is_file())
    if dry_run:
        print(
            f"[archive-packages] {name}: dry-run candidate (files={removed_files})",
            file=sys.stderr,
        )
        return {"package": name, "status": "dry_run", "files": removed_files}

    stage = Path(tempfile.mkdtemp(prefix=f"{name}-zip-"))
    try:
        compiled, reused, failures = zm.compile_package(pkg_dir, packages, stage)
        if failures:
            for line in failures[:20]:
                print(f"[archive-packages] compile failed: {line}", file=sys.stderr)
            raise SystemExit(
                f"[archive-packages] {name}: {len(failures)} module(s) failed to compile"
            )
        injected = zm.add_namespace_inits(stage)
        entries = zm.write_zip(stage, archive)
    finally:
        shutil.rmtree(stage, ignore_errors=True)

    verified_entries = _verify_archive(archive, required)
    if verified_entries != entries:
        raise RuntimeError(
            f"[archive-packages] entry mismatch in {archive}: {verified_entries} != {entries}"
        )
    _ensure_pth(pth, archive.name, dry_run=False)
    shutil.rmtree(pkg_dir)

    size_mb = archive.stat().st_size / 1e6
    print(
        f"[archive-packages] {name}: compiled={compiled} reused={reused} "
        f"namespace_inits={len(injected)} entries={entries} zip={size_mb:.1f}MB "
        f"removed_files={removed_files}",
        file=sys.stderr,
    )
    return {
        "package": name,
        "status": "archived",
        "compiled": compiled,
        "reused": reused,
        "namespace_inits": len(injected),
        "entries": entries,
        "zip_mb": round(size_mb, 1),
        "removed_files": removed_files,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("packages", type=Path, help="Path to staging packages/ directory.")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)

    packages = args.packages.resolve()
    if not packages.is_dir():
        print(f"[archive-packages] not a directory: {packages}", file=sys.stderr)
        return 2

    results: list[dict[str, object]] = []
    for name in ARCHIVE_PACKAGES:
        try:
            results.append(archive_package(packages, name, dry_run=args.dry_run))
        except (OSError, RuntimeError, zipfile.BadZipFile) as exc:
            print(f"[archive-packages] {name}: failed: {exc}", file=sys.stderr)
            return 1

    if args.json:
        print(json.dumps({"packages": str(packages), "results": results}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
