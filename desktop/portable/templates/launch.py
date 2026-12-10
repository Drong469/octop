"""Green portable entry: wire packages/ onto sys.path then run ``octop``.

Using plain ``PYTHONPATH=packages`` skips ``.pth`` processing (pywin32 etc.).
``site.addsitedir`` loads those hooks. On Windows we also expose
``pywin32_system32`` DLLs so ``import pywintypes`` works.
"""

from __future__ import annotations

import contextlib
import os
import runpy
import site
import sys
import zipfile
from pathlib import Path


def _zip_usable(path: Path) -> bool:
    if not path.is_file():
        return False
    try:
        with zipfile.ZipFile(path) as archive:
            return bool(archive.namelist())
    except (OSError, zipfile.BadZipFile):
        return False


def _mount_zip_before_packages(packages: Path, archive: Path) -> None:
    if not _zip_usable(archive):
        return
    archive_norm = os.path.normcase(os.path.abspath(str(archive)))
    if any(p and os.path.normcase(os.path.abspath(p)) == archive_norm for p in sys.path):
        return
    try:
        at = sys.path.index(str(packages))
    except ValueError:
        sys.path.insert(0, str(archive))
    else:
        sys.path.insert(at, str(archive))


def _bootstrap() -> Path:
    root = Path(__file__).resolve().parent
    # ``octop.infra.agents.providers.onnx_service`` looks here for the bundled
    # embedding models. Set it once so a start.bat launch (no desktop shell,
    # hence no OCTOP_GREEN_PACKAGES) still finds them.
    os.environ["OCTOP_GREEN_ROOT"] = str(root)
    # The bundled interpreter is launched by absolute path, so its bin dir is
    # rarely on PATH. Prepend it so inherited envs (agent shells, subprocesses)
    # resolve ``python3`` to the same interpreter Octop runs with.
    interpreter_dir = os.path.dirname(sys.executable)
    if interpreter_dir:
        _path = os.environ.get("PATH", "")
        if interpreter_dir not in _path.split(os.pathsep):
            os.environ["PATH"] = (
                f"{interpreter_dir}{os.pathsep}{_path}" if _path else interpreter_dir
            )
    packages = root / "packages"
    if not packages.is_dir():
        sys.stderr.write(f"launch.py: packages/ missing next to {root}\n")
        raise SystemExit(1)

    # Process .pth files (required for pywin32 layout).
    site.addsitedir(str(packages))

    # Boot-path modules are packed into modules.zip (plan 007): reading one file
    # instead of ~4k is what per-file antivirus scans charge for. The archive is
    # an accelerator only — sources stay on disk, so subprocesses and
    # agent-written scripts keep importing normally. Missing or corrupt archive
    # falls back to the disk tree.
    #
    # Order matters: the archive must win over packages/ but lose to the
    # interpreter's own site-packages. The portable runtime ships its own copy
    # of a few libraries (anyio, httpx, certifi, typing_extensions…), and on
    # disk those already shadow packages/. Putting the zip first would flip that
    # and mix versions (observed: typing_extensions downgraded under anyio).
    _mount_zip_before_packages(packages, packages / "modules.zip")

    # Optional single-package archives (e.g. lark_oapi.zip) also ship a .pth
    # file for site.addsitedir(); mount explicitly here as a deduplicated
    # safeguard without altering ordering ahead of site-packages.
    _mount_zip_before_packages(packages, packages / "lark_oapi.zip")

    if sys.platform == "win32":
        dll_dir = packages / "pywin32_system32"
        if dll_dir.is_dir():
            dll_s = str(dll_dir)
            path = os.environ.get("PATH", "")
            if dll_s.lower() not in path.lower():
                os.environ["PATH"] = dll_s + os.pathsep + path
            # Python 3.8+: prefer explicit DLL search path.
            add_dll = getattr(os, "add_dll_directory", None)
            if add_dll is not None:
                with contextlib.suppress(OSError):
                    add_dll(dll_s)
    return root


def main() -> None:
    _bootstrap()
    # ``python launch.py …`` → same as ``python -m octop …``
    sys.argv = [sys.argv[0], *sys.argv[1:]]
    runpy.run_module("octop", run_name="__main__", alter_sys=True)


if __name__ == "__main__":
    main()
