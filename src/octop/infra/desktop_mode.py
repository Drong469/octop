"""Desktop single-user mode gate (Windows account as identity).

Activated only when the desktop shell injects ``OCTOP_DESKTOP_USER``; server
deployments leave the env vars unset and behave exactly as before.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

DESKTOP_USER_ENV = "OCTOP_DESKTOP_USER"
DESKTOP_SECRET_FILE_ENV = "OCTOP_DESKTOP_SECRET_FILE"

_MAX_DESKTOP_USERNAME = 32
# Superset of the SSO username alphabet: adds CJK ideographs for Chinese
# Windows account names (users.username has no charset constraint at the DB layer).
_ILLEGAL = re.compile(r"[^a-zA-Z0-9_.\-\u4e00-\u9fff]")


def desktop_username() -> str | None:
    """Sanitized desktop username from the environment, or ``None``."""
    raw = os.environ.get(DESKTOP_USER_ENV, "").strip()
    name = _ILLEGAL.sub("", raw)[:_MAX_DESKTOP_USERNAME]
    return name or None


def desktop_mode() -> bool:
    """True when the process runs under the desktop single-user shell."""
    return desktop_username() is not None


def desktop_secret_file() -> Path | None:
    """Path of the shell-written secret file, or ``None`` outside desktop mode."""
    raw = os.environ.get(DESKTOP_SECRET_FILE_ENV, "").strip()
    return Path(raw) if raw else None
