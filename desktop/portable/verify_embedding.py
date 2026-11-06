"""Smoke-check the bundled embedding model inside a staged green package.

CI runs this for every Windows build so an arm64 wheel built from source (the
only way to get ``py-rust-stemmers`` there) cannot ship broken: it loads the
model the way the app does — offline, from the green root — and embeds one
string. Import paths come from ``PYTHONPATH=<staging>/packages``.

Usage:
    <staging>/runtime/python.exe verify_embedding.py --green <staging>

The script wires ``<staging>/packages`` onto sys.path itself (``site.addsitedir``,
same as ``launch.py``), so no PYTHONPATH is needed.
"""

from __future__ import annotations

import argparse
import site
import sys
from pathlib import Path

DEFAULT_MODEL = "BAAI/bge-small-zh-v1.5"
EXPECTED_DIM = 512


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--green", required=True, type=Path, help="staged Octop-<plat> root")
    parser.add_argument("--model", default=DEFAULT_MODEL)
    parser.add_argument("--dim", type=int, default=EXPECTED_DIM)
    args = parser.parse_args()

    models_dir = args.green / "embedding_models"
    if not any(models_dir.rglob("*.onnx")):
        print(f"verify_embedding: no ONNX weights under {models_dir}", file=sys.stderr)
        return 1

    # Same wiring as launch.py: site-packages is appended, so the interpreter's
    # own copies keep winning over the staged tree.
    packages = args.green / "packages"
    if packages.is_dir():
        site.addsitedir(str(packages))

    try:
        from fastembed import TextEmbedding
    except Exception as exc:  # noqa: BLE001 - report the real import failure
        print(
            f"verify_embedding: import fastembed failed: {type(exc).__name__}: {exc}",
            file=sys.stderr,
        )
        return 1

    try:
        embedding = TextEmbedding(
            model_name=args.model,
            cache_dir=str(models_dir),
            local_files_only=True,
        )
        vector = next(iter(embedding.embed(["测试"])))
    except Exception as exc:  # noqa: BLE001 - any load failure must fail the build
        print(f"verify_embedding: load failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1

    values = [float(x) for x in vector]
    if len(values) != args.dim:
        print(f"verify_embedding: dim {len(values)} != {args.dim}", file=sys.stderr)
        return 1
    if not any(value != 0.0 for value in values):
        print("verify_embedding: all-zero vector", file=sys.stderr)
        return 1
    print(f"verify_embedding: ok ({args.model}, {len(values)} dims)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
