from __future__ import annotations

from octop.infra.agents.providers.model_metadata import lookup


def test_ark_open_platform_parameters_are_covered() -> None:
    meta = lookup(
        "https://ark.cn-beijing.volces.com/api/v3",
        "doubao-seed-2-1-pro-260915",
    )

    assert meta is not None
    assert meta["context_window"] == 1_048_576
    assert meta["max_tokens"] == 262_144
    assert meta["input"] == ["text", "image", "video"]
    assert meta["reasoning_config"]["adapter"] == "thinking"


def test_ark_character_legacy_has_no_thinking() -> None:
    meta = lookup(
        "https://ark.cn-beijing.volces.com/api/v3",
        "doubao-seed-character-251128",
    )

    assert meta is not None
    assert meta["context_window"] == 131_072
    assert meta["input"] == ["text"]
    assert "reasoning_config" not in meta


def test_ark_unknown_model_stays_uncovered() -> None:
    assert (
        lookup(
            "https://ark.cn-beijing.volces.com/api/v3",
            "doubao-seed-code-preview-251028",
        )
        is None
    )
