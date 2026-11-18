"""Octop — smarter self-hosted AI assistant (multi-user, multi-agent)."""

from __future__ import annotations

import os
from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as _distribution_version
from pathlib import Path

from octop.infra.utils.httpx_proxy import install_httpx_cidr_no_proxy


def _detect_version() -> str:
    """Resolve the running version without a hand-edited copy in this module.

    ``pyproject.toml`` is the single source. The green portable tree carries a
    ``VERSION.txt`` stamped by ``package.sh`` and may ship a stale ``dist-info``,
    so the file wins there; everything else reads the installed metadata.
    """
    green_root = os.environ.get("OCTOP_GREEN_ROOT", "").strip()
    if green_root:
        try:
            text = (Path(green_root) / "VERSION.txt").read_text(encoding="utf-8")
        except OSError:
            text = ""
        for line in text.splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "octop_version" and value.strip():
                return value.strip()
    try:
        return _distribution_version("octop")
    except PackageNotFoundError:  # source tree without an install
        return "0.0.0"


__version__: str = _detect_version()

# httpx 0.28 treats NO_PROXY CIDR as an exact IP (see issue #1347). Patch once
# at import so CLI, ``octop run``, and in-process harness clients all honor it.
install_httpx_cidr_no_proxy()
