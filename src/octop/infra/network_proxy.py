"""Network proxy setting: stored config → process environment variables.

The dashboard is served by this Python process, and every outbound client
(httpx by default, urllib, aiohttp) reads ``HTTP_PROXY`` / ``HTTPS_PROXY`` /
``NO_PROXY`` when it is constructed. Switching the proxy therefore means
rewriting those variables; already-open clients keep the old value until they
are recreated.

Modes:

* ``direct`` — no proxy at all. Clears the variables and sets ``NO_PROXY=*``,
  because the desktop shell hands down the user's system env.
* ``system`` — keep using whatever the OS provides. On Windows the registry
  value is copied into the env (httpx ignores the registry); elsewhere the
  existing env is left untouched.
* ``manual`` — use the stored ``http(s)://host:port`` URL.

Loopback entries are always kept in ``NO_PROXY`` so the dashboard's own
``127.0.0.1`` calls never go through the proxy.
"""

from __future__ import annotations

import contextlib
import importlib
import json
import os
import sys
from collections.abc import Callable, MutableMapping
from dataclasses import dataclass
from typing import Any, Literal
from urllib.parse import urlsplit

PROXY_SETTING_KEY = "network.proxy"

Mode = Literal["direct", "system", "manual"]
_MODES: frozenset[str] = frozenset({"direct", "system", "manual"})

# Always bypassed: the backend talks to itself over loopback.
LOOPBACK_NO_PROXY = ("localhost", "127.0.0.1", "::1")

_PROXY_VARS = ("HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY")
_NO_PROXY_VARS = ("NO_PROXY",)

Env = MutableMapping[str, str]
SettingsGet = Callable[[str], str | None]
SystemProxyReader = Callable[[], str | None]


@dataclass(frozen=True)
class ProxyConfig:
    mode: Mode = "direct"
    url: str = ""


def validate_url(raw: str) -> str:
    """Return a normalised proxy URL, or raise ``ValueError``.

    Only ``http://`` / ``https://`` are accepted: the urllib-based paths
    (skill market, update check, Codex OAuth) cannot speak SOCKS.
    """
    text = raw.strip()
    if not text:
        raise ValueError("proxy url is empty")
    parts = urlsplit(text)
    if parts.scheme.lower() not in {"http", "https"}:
        raise ValueError("proxy url must start with http:// or https://")
    if not parts.hostname:
        raise ValueError("proxy url has no host")
    try:
        _ = parts.port
    except ValueError as exc:
        raise ValueError("proxy url has an invalid port") from exc
    return text


def read_config(get: SettingsGet) -> ProxyConfig:
    """Parse the stored setting; anything unusable falls back to ``direct``."""
    raw = get(PROXY_SETTING_KEY)
    if not raw:
        return ProxyConfig()
    try:
        parsed = json.loads(raw)
    except (TypeError, ValueError):
        return ProxyConfig()
    if not isinstance(parsed, dict):
        return ProxyConfig()
    mode = parsed.get("mode")
    if not isinstance(mode, str) or mode not in _MODES:
        return ProxyConfig()
    if mode == "manual":
        url = parsed.get("url")
        if not isinstance(url, str):
            return ProxyConfig()
        try:
            return ProxyConfig(mode="manual", url=validate_url(url))
        except ValueError:
            return ProxyConfig()
    return ProxyConfig(mode=mode)  # type: ignore[arg-type]


def dump_config(config: ProxyConfig) -> str:
    """Serialise for storage; the inverse of :func:`read_config`."""
    payload = {"mode": config.mode, "url": config.url if config.mode == "manual" else ""}
    return json.dumps(payload, ensure_ascii=False)


def _windows_system_proxy() -> str | None:
    """Read the Windows system proxy as ``scheme://host:port``."""
    if not _is_windows():
        return None
    winreg: Any = importlib.import_module("winreg")
    try:
        key = winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r"Software\Microsoft\Windows\CurrentVersion\Internet Settings",
        )
    except OSError:
        return None
    try:
        try:
            enabled, _ = winreg.QueryValueEx(key, "ProxyEnable")
        except OSError:
            return None
        if not enabled:
            return None
        try:
            server, _ = winreg.QueryValueEx(key, "ProxyServer")
        except OSError:
            return None
    finally:
        winreg.CloseKey(key)
    if not isinstance(server, str) or not server.strip():
        return None
    text = server.strip()
    # "host:port" or "http=host:port;https=host:port"
    if "=" in text:
        entries = dict(part.split("=", 1) for part in text.split(";") if "=" in part)
        text = (entries.get("https") or entries.get("http") or "").strip()
    if not text:
        return None
    return text if "://" in text else f"http://{text}"


def _is_windows() -> bool:
    return sys.platform == "win32"


def _drop(env: Env, names: tuple[str, ...]) -> None:
    for name in names:
        for variant in (name, name.lower()):
            env.pop(variant, None)


def _current_no_proxy(env: Env) -> str:
    for name in _NO_PROXY_VARS:
        for variant in (name, name.lower()):
            value = env.get(variant)
            if value:
                return value
    return ""


def _merged_no_proxy(env: Env) -> str:
    entries: list[str] = []
    for entry in (_current_no_proxy(env) + "," + ",".join(LOOPBACK_NO_PROXY)).split(","):
        item = entry.strip()
        # "*" is the "direct" marker; keeping it would bypass a manual proxy.
        if item and item != "*" and item not in entries:
            entries.append(item)
    return ",".join(entries)


def _apply_manual(env: Env, url: str) -> None:
    no_proxy = _merged_no_proxy(env)
    _drop(env, _PROXY_VARS)
    _drop(env, _NO_PROXY_VARS)
    env["HTTP_PROXY"] = url
    env["HTTPS_PROXY"] = url
    env["NO_PROXY"] = no_proxy


def apply_to_env(
    config: ProxyConfig,
    *,
    env: Env | None = None,
    system_reader: SystemProxyReader | None = None,
) -> None:
    """Project ``config`` onto process env variables (new clients pick it up)."""
    target: Env = os.environ if env is None else env

    if config.mode == "direct":
        _drop(target, _PROXY_VARS)
        _drop(target, _NO_PROXY_VARS)
        target["NO_PROXY"] = "*"
        return

    if config.mode == "manual":
        _apply_manual(target, config.url)
        return

    reader = system_reader or _windows_system_proxy
    detected = reader()
    if detected:
        with contextlib.suppress(ValueError):
            _apply_manual(target, validate_url(detected))
        return

    # No system proxy: on Windows the registry is authoritative, so a leftover
    # manual proxy has to be cleared. Elsewhere the env *is* the system
    # configuration (servers behind a proxy rely on it) — leave it alone.
    if _is_windows():
        no_proxy = _merged_no_proxy(target)
        _drop(target, _PROXY_VARS)
        _drop(target, _NO_PROXY_VARS)
        target["NO_PROXY"] = no_proxy


def apply_from_settings(get: SettingsGet) -> ProxyConfig:
    """Read the stored config and apply it to this process."""
    config = read_config(get)
    apply_to_env(config)
    return config


# LangChain caches the default httpx clients process-wide (`lru_cache`), so a
# client built before the env change keeps routing through the old proxy until
# its cache entry is dropped.
_CACHED_CLIENT_BUILDERS: tuple[tuple[str, str], ...] = (
    ("langchain_openai.chat_models._client_utils", "_cached_sync_httpx_client"),
    ("langchain_openai.chat_models._client_utils", "_cached_async_httpx_client"),
    ("langchain_anthropic._client_utils", "_get_default_httpx_client"),
    ("langchain_anthropic._client_utils", "_get_default_async_httpx_client"),
)


def reset_http_client_caches() -> None:
    """Drop cached default clients so the next request reads the new proxy."""
    for module_name, attr in _CACHED_CLIENT_BUILDERS:
        try:
            module = importlib.import_module(module_name)
        except ImportError:
            continue
        clear = getattr(getattr(module, attr, None), "cache_clear", None)
        if callable(clear):
            clear()


def effective_env(env: Env | None = None) -> dict[str, str]:
    """Snapshot of the proxy-related variables currently in effect."""
    source: Env = os.environ if env is None else env
    names = ("http_proxy", "https_proxy", "all_proxy", "no_proxy")
    out: dict[str, str] = {}
    for name in names:
        for variant in (name, name.upper()):
            value = source.get(variant)
            if value:
                out[name] = value
                break
    return out
