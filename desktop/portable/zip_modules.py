"""Pack the boot path into ``packages/modules.zip`` (plan/v0.1b/007).

Why this exists: firewalls that charge per file read make a cold start pay for
every module it imports. The same modules inside one archive cost one file
instead of ~4k (measured 54.6s → 4.0s with Huorong running).

Shape (B2): the archive is a pure accelerator. Nothing is removed from disk, so
subprocesses, CLI runs and agent-written scripts keep importing from the
source tree.

Inputs
  packages/                      staging site-packages
  packages/**/__pycache__/*.pyc  startup-path bytecode from compile_boot_path.py;
                                 the module set is derived from these.

Output
  packages/modules.zip           legacy-layout ``<pkg>/<mod>.pyc`` entries plus an
                                 empty ``__init__.pyc`` for namespace directories.

A package goes in only when it is pure Python and never locates files through
``__file__``. Anything containing ``.pyd``/``.dll``, shipping non-doc data, or
using ``__file__`` next to a read stays on disk. ``octop*`` always stays on
disk: treating our own code as immutable bytecode buys nothing and would break
the first ``Path(__file__)`` somebody adds.
"""

from __future__ import annotations

import argparse
import json
import os
import py_compile
import shutil
import sys
import tempfile
import zipfile
from collections import defaultdict
from importlib.util import source_hash
from pathlib import Path

CACHE_TAG = sys.implementation.cache_tag or "cpython-312"
PYC_SUFFIX = f".{CACHE_TAG}.pyc"
OWN_PREFIX = "octop"
BINARY_EXT = {".pyd", ".dll", ".so", ".exe", ".lib"}
DOC_EXT = {".md", ".rst", ".txt", ".license", ".typed"}
DOC_PREFIX = ("LICENSE", "README", "NOTICE", "AUTHORS", "CHANGELOG", "COPYING")
DOC_NAMES = {"py.typed", ".keep"}
DATA_READ_HINTS = (
    "open(",
    "read_text",
    "read_bytes",
    "os.listdir",
    "listdir(",
    "scandir(",
    "iterdir(",
    "os.walk(",
    "glob(",
)
MIN_BOOT_MODULES = 2500
ZIP_DATE = (1980, 1, 1, 0, 0, 0)


def module_name(pyc: Path, packages: Path) -> str | None:
    rel = pyc.relative_to(packages)
    parts = list(rel.parts)
    if "__pycache__" not in parts or not parts[-1].endswith(PYC_SUFFIX):
        return None
    idx = parts.index("__pycache__")
    stem = parts[-1][: -len(PYC_SUFFIX)]
    if idx == 0:
        return stem
    parent = parts[:idx]
    if stem == "__init__":
        return ".".join(parent)
    return ".".join([*parent, stem])


def boot_packages(packages: Path) -> dict[str, int]:
    counts: dict[str, int] = defaultdict(int)
    for pyc in packages.rglob("*" + PYC_SUFFIX):
        name = module_name(pyc, packages)
        if name:
            counts[name.split(".")[0]] += 1
    if not counts:
        raise SystemExit(f"[zip-modules] no startup-path .pyc under {packages}")
    total = sum(counts.values())
    if total < MIN_BOOT_MODULES:
        raise SystemExit(
            f"[zip-modules] only {total} boot modules found "
            f"(expected >= {MIN_BOOT_MODULES}); did compile_boot_path.py fail?"
        )
    return dict(counts)


def package_root(packages: Path, top: str) -> Path | None:
    pkg = packages / top
    if pkg.is_dir():
        return pkg
    single = packages / f"{top}.py"
    if single.is_file():
        return single
    return None


def is_doc(path: Path) -> bool:
    if path.name in DOC_NAMES:
        return True
    if path.suffix.lower() in DOC_EXT:
        return True
    return path.name.upper().startswith(DOC_PREFIX)


def classify(root: Path, packages: Path) -> tuple[str, str]:
    files = [root] if root.is_file() else [p for p in root.rglob("*") if p.is_file()]
    has_binary = has_data = False
    py_files: list[Path] = []
    for path in files:
        if not root.is_file() and "__pycache__" in path.parts:
            continue
        suffix = path.suffix.lower()
        if suffix == ".py":
            py_files.append(path)
        elif suffix == ".pyc":
            continue
        elif suffix == ".pyi" or is_doc(path):
            continue
        elif suffix in BINARY_EXT:
            has_binary = True
        else:
            has_data = True
    if has_binary:
        return "binary", ".pyd/.dll"
    if has_data:
        return "data", "ships data files"
    for path in py_files:
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        if "__file__" not in text and "importlib.resources" not in text:
            continue
        if "importlib.resources" in text or any(h in text for h in DATA_READ_HINTS):
            return "file", f"{path.relative_to(packages)} uses __file__"
    return "candidate", ""


def cached_pyc(src: Path) -> Path | None:
    """A cached .pyc is only reusable when its recorded source hash matches.

    UNCHECKED_HASH bytecode is trusted by the interpreter without any source
    comparison, so a stale .pyc in the staging tree would silently ship old
    code. b18 already shipped one such pair (typing_extensions).
    """
    candidate = src.parent / "__pycache__" / f"{src.stem}{PYC_SUFFIX}"
    if not candidate.is_file():
        return None
    try:
        data = candidate.read_bytes()
        flags = int.from_bytes(data[4:8], "little")
        if not flags & 0b1:
            return None
        if data[8:16] != source_hash(src.read_bytes()):
            return None
    except OSError:
        return None
    return candidate


def compile_package(
    root: Path, packages: Path, stage: Path
) -> tuple[int, int, list[str]]:
    compiled = reused = 0
    failures: list[str] = []
    sources = [root] if root.is_file() else [
        p for p in root.rglob("*.py") if "__pycache__" not in p.parts
    ]
    for src in sources:
        dst = stage / src.relative_to(packages).with_suffix(".pyc")
        dst.parent.mkdir(parents=True, exist_ok=True)
        hit = cached_pyc(src)
        if hit is not None:
            shutil.copyfile(hit, dst)
            reused += 1
            continue
        try:
            py_compile.compile(
                str(src),
                cfile=str(dst),
                doraise=True,
                invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH,
            )
            compiled += 1
        except Exception as exc:  # noqa: BLE001
            failures.append(f"{src.relative_to(packages)}: {exc}")
    return compiled, reused, failures


def add_namespace_inits(stage: Path) -> list[str]:
    """zipimport only sees a directory as a package when __init__.pyc exists."""
    empty = stage.parent / "_empty_module.py"
    empty.write_text("", encoding="utf-8")
    dirs: set[Path] = set()
    for pyc in stage.rglob("*.pyc"):
        cur = pyc.parent
        while cur != stage and stage in cur.parents:
            dirs.add(cur)
            cur = cur.parent
    injected: list[str] = []
    for directory in sorted(dirs):
        target = directory / "__init__.pyc"
        if target.exists():
            continue
        py_compile.compile(
            str(empty),
            cfile=str(target),
            doraise=True,
            invalidation_mode=py_compile.PycInvalidationMode.UNCHECKED_HASH,
        )
        injected.append(directory.relative_to(stage).as_posix())
    empty.unlink(missing_ok=True)
    return injected


def write_zip(stage: Path, archive: Path) -> int:
    entries = sorted(p for p in stage.rglob("*") if p.is_file())
    tmp = archive.with_suffix(".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for path in entries:
            rel = path.relative_to(stage).as_posix()
            info = zipfile.ZipInfo(rel, date_time=ZIP_DATE)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, path.read_bytes())
    os.replace(tmp, archive)
    return len(entries)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("packages", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    packages = args.packages.resolve()
    if not packages.is_dir():
        print(f"[zip-modules] not a directory: {packages}", file=sys.stderr)
        return 2

    boot = boot_packages(packages)
    candidates: list[str] = []
    excluded: dict[str, list[str]] = defaultdict(list)
    for top, count in sorted(boot.items()):
        if top.startswith(OWN_PREFIX):
            excluded["own"].append(top)
            continue
        root = package_root(packages, top)
        if root is None:
            excluded["missing"].append(top)
            continue
        verdict, reason = classify(root, packages)
        if verdict == "candidate":
            candidates.append(top)
        else:
            excluded[verdict].append(top)

    boot_packed = sum(boot[name] for name in candidates)
    summary = {
        "boot_modules": sum(boot.values()),
        "boot_packages": len(boot),
        "candidate_packages": len(candidates),
        "candidate_boot_modules": boot_packed,
        "excluded": {k: len(v) for k, v in sorted(excluded.items())},
    }
    print(
        f"[zip-modules] boot modules={summary['boot_modules']} "
        f"packages={summary['boot_packages']}",
        file=sys.stderr,
    )
    print(
        f"[zip-modules] candidate packages={len(candidates)} "
        f"boot modules={boot_packed} "
        f"excluded={summary['excluded']}",
        file=sys.stderr,
    )
    if args.dry_run:
        print(json.dumps({**summary, "candidates": candidates, **excluded}, indent=2))
        return 0

    archive = packages / "modules.zip"
    stage = Path(tempfile.mkdtemp(prefix="modules-zip-"))
    try:
        compiled = reused = 0
        failures: list[str] = []
        for top in candidates:
            root = package_root(packages, top)
            assert root is not None
            c, r, f = compile_package(root, packages, stage)
            compiled += c
            reused += r
            failures.extend(f)
        if failures:
            for line in failures[:20]:
                print(f"[zip-modules] compile failed: {line}", file=sys.stderr)
            raise SystemExit(f"[zip-modules] {len(failures)} module(s) failed to compile")
        injected = add_namespace_inits(stage)
        entries = write_zip(stage, archive)
    finally:
        shutil.rmtree(stage, ignore_errors=True)

    with zipfile.ZipFile(archive) as zf:
        names = zf.namelist()
    if any(n.startswith(f"{OWN_PREFIX}/") for n in names):
        raise SystemExit("[zip-modules] archive contains octop/ — own code must stay on disk")
    if len(names) != entries:
        raise SystemExit(f"[zip-modules] entry mismatch: {len(names)} != {entries}")
    if len(names) - len(injected) != compiled + reused:
        raise SystemExit(
            f"[zip-modules] bytecode mismatch: {len(names) - len(injected)} "
            f"!= {compiled + reused} compiled/reused"
        )

    size_mb = archive.stat().st_size / 1e6
    print(
        f"[zip-modules] compiled={compiled} reused={reused} "
        f"namespace_inits={len(injected)} entries={entries} "
        f"zip={size_mb:.1f}MB",
        file=sys.stderr,
    )
    if injected:
        print(
            f"[zip-modules] injected __init__.pyc into: {', '.join(injected)}",
            file=sys.stderr,
        )
    if args.json:
        print(
            json.dumps(
                {
                    **summary,
                    "compiled": compiled,
                    "reused": reused,
                    "namespace_inits": injected,
                    "entries": entries,
                    "zip_mb": round(size_mb, 1),
                }
            )
        )
    else:
        print(f"[zip-modules] wrote {archive}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
