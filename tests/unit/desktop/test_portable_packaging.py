"""Tests for portable green-package build helpers."""

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
import zipfile
from pathlib import Path

import pytest

_PORTABLE_DIR = Path(__file__).resolve().parents[3] / "desktop" / "portable"


def _load_script(name: str, rel: str):
    path = _PORTABLE_DIR / rel
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


compile_boot_path = _load_script("octop_desktop_compile_boot_path", "compile_boot_path.py")
archive_packages = _load_script("octop_desktop_archive_packages", "archive_packages.py")
_LAUNCH_PATH = _PORTABLE_DIR / "templates" / "launch.py"


def _write_fake_lark_oapi(packages: Path) -> None:
    files = {
        packages / "lark_oapi" / "__init__.py": "VERSION = '1.7.3'\n",
        packages / "lark_oapi" / "ws" / "__init__.py": "from .client import Client\n",
        packages / "lark_oapi" / "ws" / "client.py": ("class Client:\n    pass\n"),
        # Namespace directory without its own __init__.py next to a nested module.
        packages / "lark_oapi" / "ws" / "pb" / "pbbp2_pb2.py": "FRAME = 'ok'\n",
        packages / "lark_oapi-1.7.3.dist-info" / "METADATA": (
            "Metadata-Version: 2.1\nName: lark-oapi\nVersion: 1.7.3\n"
        ),
    }
    for path, content in files.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")


def test_clean_pycache_removes_nested_caches_and_preserves_sources(tmp_path: Path) -> None:
    packages = tmp_path / "packages"
    lark_py = packages / "lark_oapi" / "api" / "foo.py"
    lark_pyc = packages / "lark_oapi" / "api" / "__pycache__" / "foo.cpython-312.pyc"
    docx_pyc = packages / "docx" / "__pycache__" / "bar.cpython-312.pyc"
    dist_meta = packages / "lark_oapi-1.7.3.dist-info" / "METADATA"

    for path in (lark_py, lark_pyc, docx_pyc, dist_meta):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"stub")

    dirs_removed, pyc_removed = compile_boot_path.clean_pycache(packages)

    assert (dirs_removed, pyc_removed) == (2, 2)
    assert list(packages.rglob("__pycache__")) == []
    assert lark_py.is_file()
    assert dist_meta.is_file()


def test_clean_pycache_idempotent_on_clean_tree(tmp_path: Path) -> None:
    packages = tmp_path / "packages"
    source = packages / "pkg" / "mod.py"
    source.parent.mkdir(parents=True, exist_ok=True)
    source.write_text("x = 1\n", encoding="utf-8")

    assert compile_boot_path.clean_pycache(packages) == (0, 0)
    assert source.is_file()


def test_compile_boot_path_main_cleans_by_default_and_respects_no_clean(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    packages = tmp_path / "packages"
    stale_pyc = packages / "lark_oapi" / "__pycache__" / "client.cpython-312.pyc"
    stale_pyc.parent.mkdir(parents=True, exist_ok=True)
    stale_pyc.write_bytes(b"stale")
    keep_py = packages / "lark_oapi" / "client.py"
    keep_py.write_text("VALUE = 1\n", encoding="utf-8")

    monkeypatch.setattr(compile_boot_path, "_bootstrap", lambda _pkg: None)
    monkeypatch.setattr(compile_boot_path, "_run_boot", lambda: None)
    monkeypatch.setattr(sys, "modules", {})

    assert compile_boot_path.main([str(packages), "--no-clean"]) == 0
    assert stale_pyc.is_file()

    assert compile_boot_path.main([str(packages)]) == 0
    assert not stale_pyc.exists()
    assert not stale_pyc.parent.exists()
    assert keep_py.is_file()


def test_compile_boot_path_main_missing_dir_returns_2(tmp_path: Path) -> None:
    assert compile_boot_path.main([str(tmp_path / "missing")]) == 2


def test_archive_packages_packs_lark_oapi_and_supports_isolated_import(tmp_path: Path) -> None:
    packages = tmp_path / "packages"
    _write_fake_lark_oapi(packages)

    assert archive_packages.main([str(packages)]) == 0

    archive = packages / "lark_oapi.zip"
    pth = packages / "lark_oapi.pth"
    assert archive.is_file()
    assert pth.read_text(encoding="utf-8") == "lark_oapi.zip\n"
    assert not (packages / "lark_oapi").exists()
    assert (packages / "lark_oapi-1.7.3.dist-info" / "METADATA").is_file()

    with zipfile.ZipFile(archive) as zf:
        assert zf.testzip() is None
        names = set(zf.namelist())
        assert "lark_oapi/__init__.pyc" in names
        assert "lark_oapi/ws/client.pyc" in names
        assert "lark_oapi/ws/pb/__init__.pyc" in names
        assert "lark_oapi/ws/pb/pbbp2_pb2.pyc" in names

    probe = (
        "import importlib, importlib.metadata, json, site, sys\n"
        "sys.path[:] = [p for p in sys.path if 'site-packages' not in p and 'dist-packages' not in p]\n"
        "importlib.invalidate_caches()\n"
        f"site.addsitedir({str(packages)!r})\n"
        "import lark_oapi\n"
        "import lark_oapi.ws.client as ws_client\n"
        "import lark_oapi.ws.pb.pbbp2_pb2 as pb\n"
        "print(json.dumps({\n"
        "  'version': lark_oapi.VERSION,\n"
        "  'dist': importlib.metadata.version('lark-oapi'),\n"
        "  'frame': pb.FRAME,\n"
        "  'client': ws_client.Client.__name__,\n"
        "  'origin': lark_oapi.__file__,\n"
        "}))\n"
    )
    proc = subprocess.run(
        [sys.executable, "-I", "-c", probe],
        capture_output=True,
        text=True,
        check=True,
    )
    payload = json.loads(proc.stdout)
    assert payload["version"] == "1.7.3"
    assert payload["dist"] == "1.7.3"
    assert payload["frame"] == "ok"
    assert payload["client"] == "Client"
    assert "lark_oapi.zip" in payload["origin"]


def test_archive_packages_idempotent_and_detects_corrupt_archive(tmp_path: Path) -> None:
    packages = tmp_path / "packages"
    _write_fake_lark_oapi(packages)

    assert archive_packages.main([str(packages)]) == 0
    pth = packages / "lark_oapi.pth"
    pth.unlink()

    # Re-running when directory is already removed verifies archive and restores .pth.
    assert archive_packages.main([str(packages)]) == 0
    assert pth.read_text(encoding="utf-8") == "lark_oapi.zip\n"

    # A corrupt archive must fail loudly instead of reporting already_archived.
    (packages / "lark_oapi.zip").write_bytes(b"not a zip")
    assert archive_packages.main([str(packages)]) == 1


@pytest.mark.parametrize(
    ("extra_rel", "extra_bytes"),
    [
        ("lark_oapi/native.pyd", b"mz"),
        ("lark_oapi/reader.py", b"from pathlib import Path\nDATA = Path(__file__).read_text()\n"),
    ],
)
def test_archive_packages_rejects_non_pure_package_without_deleting(
    tmp_path: Path, extra_rel: str, extra_bytes: bytes
) -> None:
    packages = tmp_path / "packages"
    _write_fake_lark_oapi(packages)
    extra = packages / extra_rel
    extra.parent.mkdir(parents=True, exist_ok=True)
    extra.write_bytes(extra_bytes)

    with pytest.raises(SystemExit):
        archive_packages.main([str(packages)])

    assert (packages / "lark_oapi").is_dir()
    assert not (packages / "lark_oapi.zip").exists()


def test_archive_packages_dry_run_makes_no_changes(tmp_path: Path) -> None:
    packages = tmp_path / "packages"
    _write_fake_lark_oapi(packages)

    assert archive_packages.main([str(packages), "--dry-run"]) == 0
    assert (packages / "lark_oapi").is_dir()
    assert not (packages / "lark_oapi.zip").exists()
    assert not (packages / "lark_oapi.pth").exists()


def test_launch_bootstrap_mounts_lark_oapi_zip_without_duplicates(tmp_path: Path) -> None:
    green_root = tmp_path / "green"
    packages = green_root / "packages"
    _write_fake_lark_oapi(packages)
    assert archive_packages.main([str(packages)]) == 0

    launch_copy = green_root / "launch.py"
    launch_copy.write_text(_LAUNCH_PATH.read_text(encoding="utf-8"), encoding="utf-8")

    def _run_bootstrap() -> dict[str, object]:
        probe = (
            "import importlib, importlib.util, json, os, sys\n"
            "sys.path[:] = [p for p in sys.path if 'site-packages' not in p and 'dist-packages' not in p]\n"
            "importlib.invalidate_caches()\n"
            f"spec = importlib.util.spec_from_file_location('green_launch', {str(launch_copy)!r})\n"
            "mod = importlib.util.module_from_spec(spec)\n"
            "spec.loader.exec_module(mod)\n"
            "mod._bootstrap()\n"
            "import lark_oapi\n"
            "lark_zip = os.path.normcase(os.path.abspath("
            f"{str(packages / 'lark_oapi.zip')!r}))\n"
            "hits = sum(1 for p in sys.path if p and os.path.normcase(os.path.abspath(p)) == lark_zip)\n"
            "print(json.dumps({'hits': hits, 'version': lark_oapi.VERSION}))\n"
        )
        proc = subprocess.run(
            [sys.executable, "-I", "-c", probe],
            capture_output=True,
            text=True,
            check=True,
        )
        return json.loads(proc.stdout)

    # Case 1: with .pth present, site.addsitedir adds lark_oapi.zip once; _bootstrap must not duplicate.
    with_pth = _run_bootstrap()
    assert with_pth == {"hits": 1, "version": "1.7.3"}

    # Case 2: without .pth, _bootstrap still mounts lark_oapi.zip once.
    (packages / "lark_oapi.pth").unlink()
    without_pth = _run_bootstrap()
    assert without_pth == {"hits": 1, "version": "1.7.3"}
