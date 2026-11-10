"""llama.cpp local runtime: engine status and model-list sync.

The engine is managed outside Octop (system service). This router only reads
its state and mirrors the engine model list into the provider row.
"""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from octop.api.deps import get_server, require_permission
from octop.infra.agents.providers.llamacpp import (
    LlamaCppEngineError,
    fetch_engine_models,
    fetch_engine_status,
    merge_models,
)
from octop.infra.agents.providers.model_flags import is_llamacpp_local_provider
from octop.infra.agents.providers.store import clear_stale_pins_for_provider

router = APIRouter(prefix="/llama-cpp", tags=["llama-cpp"])


class LlamaCppModelInfo(BaseModel):
    id: str
    name: str
    state: str = "unknown"
    size: int | None = None
    quantization: str | None = None
    context_window: int | None = None


class LlamaCppStatusResponse(BaseModel):
    ok: bool
    running: bool
    base_url: str
    build_info: str | None = None
    engine: str = "unknown"
    models: list[LlamaCppModelInfo] = Field(default_factory=list)
    error: str | None = None


class LlamaCppSyncResponse(BaseModel):
    ok: bool
    added: int = 0
    removed: int = 0
    updated: int = 0
    models: list[LlamaCppModelInfo] = Field(default_factory=list)
    error: str | None = None


def _model_info(item: dict[str, Any]) -> LlamaCppModelInfo:
    model_id = str(item.get("id") or "")
    return LlamaCppModelInfo(
        id=model_id,
        name=str(item.get("name") or model_id),
        state=str(item.get("state") or "unknown"),
        size=item.get("size"),
        quantization=item.get("quantization"),
        context_window=item.get("context_window"),
    )


def _require_row(server: Any, provider_id: int) -> Any:
    row = server.services.provider_repo.get(provider_id)
    if row is None:
        raise HTTPException(status_code=404, detail="provider not found")
    if not is_llamacpp_local_provider(
        row.name,
        provider_api_key=row.api_key,
        provider_base_url=row.base_url,
    ):
        raise HTTPException(status_code=400, detail="provider is not the llama.cpp runtime")
    return row


@router.get(
    "/providers/{provider_id}/status",
    response_model=LlamaCppStatusResponse,
    summary="Get llama.cpp engine status",
)
async def get_llamacpp_status(
    provider_id: int,
    server: Any = Depends(get_server),
    _: Any = Depends(require_permission("providers")),
) -> LlamaCppStatusResponse:
    row = _require_row(server, provider_id)
    base_url = str(row.base_url or "")
    status = await fetch_engine_status(base_url)
    return LlamaCppStatusResponse(
        ok=bool(status.get("ok")),
        running=bool(status.get("running")),
        base_url=base_url,
        build_info=status.get("build_info"),
        engine=str(status.get("engine") or "unknown"),
        models=[_model_info(m) for m in status.get("models") or []],
        error=status.get("error"),
    )


@router.post(
    "/providers/{provider_id}/sync",
    response_model=LlamaCppSyncResponse,
    summary="Sync llama.cpp model list into the provider row",
)
async def sync_llamacpp_models(
    provider_id: int,
    server: Any = Depends(get_server),
    _: Any = Depends(require_permission("providers")),
) -> LlamaCppSyncResponse:
    row = _require_row(server, provider_id)
    base_url = str(row.base_url or "")
    try:
        engine_models = await fetch_engine_models(base_url)
    except LlamaCppEngineError as exc:
        return LlamaCppSyncResponse(ok=False, error=str(exc))

    existing: list[dict[str, Any]] = [dict(m) for m in row.get_models()]
    merged, added, removed, updated = merge_models(existing, engine_models)

    if added + removed + updated > 0:
        server.services.provider_repo.update(
            provider_id,
            models_json=json.dumps(merged, ensure_ascii=False),
        )
        clear_stale_pins_for_provider(
            agent_repo=server.services.agent_repo,
            settings_repo=server.services.settings_repo,
            provider_name=row.name,
            models=merged,
        )
        if server.app_runtime:
            await server.app_runtime.agent_registry.on_provider_changed(provider_name=row.name)

    return LlamaCppSyncResponse(
        ok=True,
        added=added,
        removed=removed,
        updated=updated,
        models=[_model_info(m) for m in engine_models],
    )
