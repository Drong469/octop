"""llama.cpp engine probing and provider model-list merging.

The engine is reached over its OpenAI-compatible HTTP surface:
- model list: ``{base_url}/models`` (base_url normally ends with ``/v1``)
- health / props: the engine root, i.e. the same URL without ``/v1``
"""

from __future__ import annotations

import re
from typing import Any

import httpx

# Keep the card responsive: a dead engine must not stall the settings page.
_TIMEOUT = httpx.Timeout(3.0, connect=2.0)

# ``-q4_k_m`` / ``-q8_0`` / ``-f16`` style suffix, stripped for display only.
_QUANT_SUFFIX = re.compile(r"-(?:q\d+|[if]16)(?:_[a-z0-9]+)*$", re.IGNORECASE)

_MODEL_ENDPOINT = "/models"


class LlamaCppEngineError(RuntimeError):
    """Raised when the engine is unreachable or returns an unusable payload."""


def engine_root(base_url: str | None) -> str:
    """Return the engine root (``http://host:port``) for ``/health`` and ``/props``."""
    raw = (base_url or "").strip().rstrip("/")
    if raw.endswith("/v1"):
        raw = raw[: -len("/v1")]
    return raw


def models_url(base_url: str | None) -> str:
    """Return the OpenAI-compatible model-list URL for *base_url*."""
    return f"{(base_url or '').strip().rstrip('/')}{_MODEL_ENDPOINT}"


def _positive_int(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if number > 0 else None


def _derived_name(model_id: str) -> str:
    bare = model_id[: -len(".gguf")] if model_id.lower().endswith(".gguf") else model_id
    return _QUANT_SUFFIX.sub("", bare) or bare


def _display_name(entry: dict[str, Any], model_id: str) -> str:
    aliases = entry.get("aliases")
    if isinstance(aliases, list):
        for alias in aliases:
            text = str(alias).strip()
            if text:
                return text
    return _derived_name(model_id)


def _arg_value(args: list[Any], *names: str) -> int | None:
    for index, arg in enumerate(args):
        if str(arg) not in names or index + 1 >= len(args):
            continue
        return _positive_int(args[index + 1])
    return None


def _per_slot_context(entry: dict[str, Any]) -> int | None:
    """Per-slot context: ``meta.n_ctx`` when loaded, else derive from launch args.

    ``context_length`` is deliberately ignored — it reports the model/config
    limit (e.g. 32768) while the actual slot may only hold 16384.
    """
    meta = entry.get("meta")
    if isinstance(meta, dict):
        value = _positive_int(meta.get("n_ctx"))
        if value is not None:
            return value

    status = entry.get("status")
    if not isinstance(status, dict):
        return None
    args = status.get("args")
    if not isinstance(args, list):
        return None
    ctx = _arg_value(args, "--ctx-size", "-c")
    parallel = _arg_value(args, "--parallel", "-np")
    if ctx is None:
        return None
    if parallel is None:
        return ctx
    return ctx // parallel


def parse_engine_model(entry: dict[str, Any]) -> dict[str, Any] | None:
    """Normalise one ``/v1/models`` item; return ``None`` when it has no id."""
    model_id = str(entry.get("id") or "").strip()
    if not model_id:
        return None

    size = _positive_int(entry.get("size"))
    if size is None:
        meta = entry.get("meta")
        if isinstance(meta, dict):
            size = _positive_int(meta.get("size"))

    quantization = None
    meta = entry.get("meta")
    if isinstance(meta, dict):
        raw_quant = meta.get("ftype")
        quantization = str(raw_quant).strip() if raw_quant else None

    status = entry.get("status")
    state = "unknown"
    if isinstance(status, dict):
        raw_state = str(status.get("value") or "").strip()
        state = raw_state or "unknown"

    return {
        "id": model_id,
        "name": _display_name(entry, model_id),
        "state": state,
        "size": size,
        "quantization": quantization,
        "context_window": _per_slot_context(entry),
    }


async def _get_json(url: str) -> Any:
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            response = await client.get(url)
            response.raise_for_status()
            return response.json()
    except Exception as exc:  # surfaced to the caller as one engine error
        raise LlamaCppEngineError(f"{url}: {exc}") from exc


async def fetch_engine_models(base_url: str | None) -> list[dict[str, Any]]:
    """Fetch and normalise the engine's model list.

    Raises ``LlamaCppEngineError`` when the engine is unreachable or the payload
    is not a list — the caller must not treat that as "no models".
    """
    base = (base_url or "").strip()
    if not base:
        raise LlamaCppEngineError("base_url is not set")
    url = models_url(base)
    payload = await _get_json(url)
    items = payload.get("data") if isinstance(payload, dict) else None
    if not isinstance(items, list):
        raise LlamaCppEngineError(f"{url}: unexpected payload")
    models: list[dict[str, Any]] = []
    for item in items:
        if isinstance(item, dict):
            parsed = parse_engine_model(item)
            if parsed is not None:
                models.append(parsed)
    return models


async def fetch_engine_props(base_url: str | None) -> dict[str, Any]:
    """Return ``/props`` when available; {} when the engine is not a llama.cpp router."""
    root = engine_root(base_url)
    if not root:
        return {}
    try:
        payload = await _get_json(f"{root}/props")
    except LlamaCppEngineError:
        return {}
    return payload if isinstance(payload, dict) else {}


async def fetch_engine_status(base_url: str | None) -> dict[str, Any]:
    """Probe health + model list (+ optional props) for the card."""
    base = (base_url or "").strip()
    if not base:
        return {
            "ok": False,
            "running": False,
            "models": [],
            "build_info": None,
            "engine": "unknown",
            "error": "base_url is not set",
        }

    root = engine_root(base)
    try:
        await _get_json(f"{root}/health")
    except LlamaCppEngineError as exc:
        return {
            "ok": False,
            "running": False,
            "models": [],
            "build_info": None,
            "engine": "unknown",
            "error": str(exc),
        }

    try:
        models = await fetch_engine_models(base)
    except LlamaCppEngineError as exc:
        return {
            "ok": False,
            "running": True,
            "models": [],
            "build_info": None,
            "engine": "unknown",
            "error": str(exc),
        }

    props = await fetch_engine_props(base)
    return {
        "ok": True,
        "running": True,
        "models": models,
        "build_info": props.get("build_info"),
        "engine": str(props.get("role") or "unknown"),
        "error": None,
    }


def merge_models(
    existing: list[dict[str, Any]],
    engine: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], int, int, int]:
    """Merge engine models into a provider model list.

    Returns ``(merged, added, removed, updated)``. New items join enabled;
    items absent from the engine are dropped; the intersection keeps the
    user's ``enabled`` switch and only overwrites engine-owned fields when the
    engine supplied a usable value.
    """
    by_id: dict[str, dict[str, Any]] = {}
    for item in existing:
        model_id = str(item.get("id") or "").strip()
        if model_id and model_id not in by_id:
            by_id[model_id] = item

    merged: list[dict[str, Any]] = []
    seen: set[str] = set()
    added = 0
    updated = 0

    for item in engine:
        model_id = str(item.get("id") or "").strip()
        if not model_id or model_id in seen:
            continue
        seen.add(model_id)
        old = by_id.get(model_id)
        if old is None:
            entry: dict[str, Any] = {"id": model_id, "name": item.get("name") or model_id}
            if item.get("size") is not None:
                entry["size"] = item["size"]
            if item.get("quantization"):
                entry["quantization"] = item["quantization"]
            if item.get("context_window") is not None:
                entry["context_window"] = item["context_window"]
            entry["enabled"] = True
            merged.append(entry)
            added += 1
            continue

        entry = dict(old)
        changed = False
        for key in ("name", "size", "quantization", "context_window"):
            value = item.get(key)
            if value is None or value == "":
                continue
            if entry.get(key) != value:
                entry[key] = value
                changed = True
        merged.append(entry)
        if changed:
            updated += 1

    removed = len(set(by_id) - seen)
    return merged, added, removed, updated
