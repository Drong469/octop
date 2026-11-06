"""Stage the bundled ONNX embedding model into the green package.

Run at build time (see ``package.sh::stage_embedding_model``). Standard library
only: the build machine may not have octop's dependencies installed for the
interpreter that runs this.

The result is a Hugging Face cache snapshot exactly like the runtime downloader
writes (``onnx_download.hf_cache_snapshot_dir``), because ``fastembed`` resolves
models through that layout:

    <dest>/models--<owner>--<name>/snapshots/cos-mirror/<weights>
    <dest>/models--<owner>--<name>/refs/main          (bare "cos-mirror")

``refs/main`` must not end with a newline — huggingface_hub >= 1.x fails to
resolve the snapshot when it does.
"""

from __future__ import annotations

import argparse
import json
import shutil
import sys
import urllib.error
import urllib.request
from pathlib import Path

COS_BASE_DEFAULT = "https://octop-1258344699.cos.ap-guangzhou.myqcloud.com"
COS_PREFIX = "models/embedding"
COS_MANIFEST = "files.json"
COS_REVISION = "cos-mirror"
USER_AGENT = "octop-green-builder"
# Mirrors onnx_catalog._HF_SOURCE_FALLBACK: the ONNX mirror lives under a
# different repo id than the public model name.
HF_SOURCES = {
    "BAAI/bge-small-zh-v1.5": "Qdrant/bge-small-zh-v1.5",
}


def cos_url(base: str, model: str, rel: str) -> str:
    return f"{base.rstrip('/')}/{COS_PREFIX}/{model}/{rel}"


def fetch(url: str, dest: Path) -> int:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    tmp = dest.with_name(dest.name + ".part")
    written = 0
    with urllib.request.urlopen(request, timeout=120) as response, tmp.open("wb") as handle:
        while True:
            chunk = response.read(1024 * 1024)
            if not chunk:
                break
            handle.write(chunk)
            written += len(chunk)
    tmp.replace(dest)
    return written


def cache_root(cache: Path, hf_repo: str) -> Path:
    return cache / ("models--" + hf_repo.replace("/", "--"))


def snapshot_ready(root: Path) -> bool:
    snapshot = root / "snapshots" / COS_REVISION
    ref = root / "refs" / "main"
    if not ref.is_file() or ref.read_text(encoding="utf-8") != COS_REVISION:
        return False
    return snapshot.is_dir() and any(snapshot.rglob("*.onnx"))


def download(base: str, model: str, root: Path) -> None:
    manifest_url = cos_url(base, model, COS_MANIFEST)
    print(f"[embedding] manifest {manifest_url}")
    with urllib.request.urlopen(
        urllib.request.Request(manifest_url, headers={"User-Agent": USER_AGENT}),
        timeout=60,
    ) as response:
        payload = json.loads(response.read().decode("utf-8"))
    files = payload.get("files") if isinstance(payload, dict) else payload
    if not isinstance(files, list) or not files:
        raise SystemExit(f"COS manifest for {model} lists no files")

    snapshot = root / "snapshots" / COS_REVISION
    total = 0
    for rel in files:
        if not isinstance(rel, str) or rel.startswith("/") or ".." in rel:
            raise SystemExit(f"unsafe object path in manifest: {rel!r}")
        target = snapshot / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        written = fetch(cos_url(base, model, rel), target)
        total += written
        print(f"[embedding]   {rel} ({written / 1048576:.1f} MB)")

    ref = root / "refs" / "main"
    ref.parent.mkdir(parents=True, exist_ok=True)
    ref.write_text(COS_REVISION, encoding="utf-8")
    if not any(snapshot.rglob("*.onnx")):
        raise SystemExit(f"snapshot for {model} has no ONNX weights")
    print(f"[embedding] downloaded {len(files)} files, {total / 1048576:.1f} MB")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--model", required=True, help="catalog model id, e.g. BAAI/bge-small-zh-v1.5"
    )
    parser.add_argument("--dest", required=True, type=Path, help="green root embedding_models dir")
    parser.add_argument("--cache", type=Path, help="reuse a previously downloaded snapshot")
    parser.add_argument("--hf-repo", help="override the HF repo id used for the cache dir name")
    parser.add_argument("--cos-base", default=COS_BASE_DEFAULT)
    args = parser.parse_args()

    model = args.model.strip()
    hf_repo = args.hf_repo or HF_SOURCES.get(model, model)
    cache = (args.cache or args.dest).expanduser()
    root = cache_root(cache, hf_repo)

    if snapshot_ready(root):
        print(f"[embedding] reusing cached snapshot {root}")
    else:
        if root.exists():
            shutil.rmtree(root)
        download(args.cos_base, model, root)

    args.dest.mkdir(parents=True, exist_ok=True)
    shutil.copytree(root, args.dest / root.name, dirs_exist_ok=True)
    copied = sum(1 for _ in (args.dest / root.name).rglob("*") if _.is_file())
    print(f"[embedding] staged {model} -> {args.dest / root.name} ({copied} files)")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (urllib.error.URLError, TimeoutError) as exc:
        print(f"[embedding] download failed: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
