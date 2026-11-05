"""Vendored model parameters for preset providers.

Parameters are looked up by ``base_url`` host plus exact model id. Unknown
hosts or model ids return ``None`` — callers must not infer a value from a
similar name (see ADR 007).
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any, cast
from urllib.parse import urlsplit

_METADATA_PATH = Path(__file__).with_name("data") / "model_metadata.json"


def _host(base_url: str | None) -> str:
    raw = str(base_url or "").strip()
    if not raw:
        return ""
    if "//" not in raw:
        raw = f"//{raw}"
    try:
        return (urlsplit(raw).hostname or "").lower()
    except ValueError:
        return ""


@lru_cache(maxsize=1)
def _providers_by_host() -> dict[str, dict[str, Any]]:
    payload = cast(dict[str, Any], json.loads(_METADATA_PATH.read_text(encoding="utf-8")))
    out: dict[str, dict[str, Any]] = {}
    for provider in payload.get("providers") or []:
        if not isinstance(provider, dict):
            continue
        models = provider.get("models")
        if isinstance(models, dict):
            provider = {
                **provider,
                "models": {str(key).lower(): value for key, value in models.items()},
            }
        for host in provider.get("hosts") or []:
            name = str(host).strip().lower()
            if name:
                out[name] = provider
    return out


def _provider_entry(base_url: str | None) -> dict[str, Any] | None:
    provider = _providers_by_host().get(_host(base_url))
    return provider if isinstance(provider, dict) else None


def canonical_model_id(base_url: str | None, model_id: str) -> str:
    """Return the official model id, following the alias table when present."""
    model = str(model_id or "").strip()
    provider = _provider_entry(base_url)
    if provider is None or not model:
        return model
    aliases = provider.get("aliases")
    if not isinstance(aliases, dict):
        return model
    target = aliases.get(model.lower())
    return str(target) if isinstance(target, str) and target else model


def lookup(base_url: str | None, model_id: str) -> dict[str, Any] | None:
    """Return known parameters for one model, or ``None`` when not covered."""
    provider = _provider_entry(base_url)
    if provider is None:
        return None
    models = provider.get("models")
    if not isinstance(models, dict):
        return None
    entry = models.get(canonical_model_id(base_url, model_id).lower())
    if not isinstance(entry, dict):
        return None

    meta: dict[str, Any] = {}
    for key in ("context_window", "max_tokens", "input"):
        value = entry.get(key)
        if value is not None:
            meta[key] = value
    profile = entry.get("reasoning_config")
    if isinstance(profile, dict):
        meta["reasoning"] = True
        meta["reasoning_config"] = dict(profile)
    return meta


__all__ = ["canonical_model_id", "lookup"]
