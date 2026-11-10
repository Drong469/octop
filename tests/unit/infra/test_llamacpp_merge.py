"""llama.cpp engine parsing and model-list merge rules."""

from __future__ import annotations

import pytest

from octop.infra.agents.providers.llamacpp import (
    LlamaCppEngineError,
    engine_root,
    fetch_engine_models,
    merge_models,
    models_url,
    parse_engine_model,
)


def test_engine_root_strips_openai_suffix() -> None:
    assert engine_root("http://127.0.0.1:8080/v1") == "http://127.0.0.1:8080"
    assert engine_root("http://127.0.0.1:8080/v1/") == "http://127.0.0.1:8080"
    assert engine_root("http://gpu-box:9000") == "http://gpu-box:9000"
    assert engine_root("") == ""
    assert models_url("http://127.0.0.1:8080/v1") == "http://127.0.0.1:8080/v1/models"


@pytest.mark.asyncio
async def test_fetch_models_requires_base_url() -> None:
    with pytest.raises(LlamaCppEngineError, match="base_url"):
        await fetch_engine_models("")


def test_parse_loaded_model_uses_per_slot_context() -> None:
    model = parse_engine_model(
        {
            "id": "qwen2.5-1.5b-instruct-q4_k_m",
            "aliases": ["Qwen2.5 1.5B"],
            "status": {"value": "loaded"},
            "size": 1111370240,
            "meta": {"n_ctx": 16384, "n_ctx_train": 32768, "ftype": "Q4_K - Medium"},
        }
    )

    assert model["id"] == "qwen2.5-1.5b-instruct-q4_k_m"
    assert model["name"] == "Qwen2.5 1.5B"
    assert model["state"] == "loaded"
    assert model["size"] == 1111370240
    assert model["quantization"] == "Q4_K - Medium"
    assert model["context_window"] == 16384


def test_parse_unloaded_model_derives_context_from_args() -> None:
    model = parse_engine_model(
        {
            "id": "m",
            "aliases": [],
            "status": {
                "value": "unloaded",
                "args": [
                    "--ctx-size",
                    "32768",
                    "--parallel",
                    "2",
                    "--model",
                    "x.gguf",
                ],
            },
            # context_length is the model/config limit, never the per-slot value.
            "context_length": 32768,
        }
    )

    assert model["context_window"] == 16384


def test_parse_unknown_model_leaves_context_empty() -> None:
    model = parse_engine_model({"id": "m-q4_k_m", "aliases": [], "status": {"value": "sleeping"}})

    assert model["state"] == "sleeping"
    assert model["context_window"] is None
    assert model["name"] == "m"


def test_merge_keeps_manual_switch_and_engine_order() -> None:
    existing = [
        {"id": "a", "name": "Old A", "enabled": False, "context_window": 4096},
        {"id": "gone", "name": "Gone", "enabled": True},
    ]
    engine = [
        {
            "id": "a",
            "name": "A",
            "state": "loaded",
            "size": 10,
            "quantization": "Q4_K - Medium",
            "context_window": 16384,
        },
        {"id": "c", "name": "C", "state": "unloaded", "context_window": 8192},
    ]

    merged, added, removed, updated = merge_models(existing, engine)

    assert [m["id"] for m in merged] == ["a", "c"]
    assert merged[0]["enabled"] is False  # user switch preserved
    assert merged[0]["name"] == "A"
    assert merged[0]["context_window"] == 16384
    assert merged[1]["enabled"] is True  # new models join enabled
    assert (added, removed, updated) == (1, 1, 1)


def test_merge_never_overwrites_with_missing_metadata() -> None:
    existing = [
        {
            "id": "a",
            "name": "A",
            "enabled": True,
            "context_window": 16384,
            "quantization": "Q4_K - Medium",
        }
    ]
    engine = [
        {
            "id": "a",
            "name": "A",
            "state": "unloaded",
            "context_window": None,
            "quantization": None,
            "size": None,
        }
    ]

    merged, added, removed, updated = merge_models(existing, engine)

    assert merged[0]["context_window"] == 16384
    assert merged[0]["quantization"] == "Q4_K - Medium"
    assert (added, removed, updated) == (0, 0, 0)


def test_merge_empty_engine_clears_list() -> None:
    existing = [{"id": "a", "name": "A", "enabled": True}]

    merged, added, removed, updated = merge_models(existing, [])

    assert merged == []
    assert (added, removed, updated) == (0, 1, 0)
