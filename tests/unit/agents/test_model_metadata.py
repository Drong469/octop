from octop.infra.agents.providers.model_metadata import canonical_model_id, lookup


def test_deepseek_flash_metadata_is_known() -> None:
    meta = lookup("https://api.deepseek.com/v1", "deepseek-flash")
    assert meta is not None
    assert meta["context_window"] == 1_000_000
    assert meta["max_tokens"] == 384_000
    assert meta["input"] == ["text", "image"]
    assert meta["reasoning"] is True
    assert meta["reasoning_config"]["efforts"] == ["low", "high", "max"]
    assert meta["reasoning_config"]["default_effort"] == "high"


def test_legacy_model_name_maps_to_official_metadata() -> None:
    assert (
        canonical_model_id("https://api.deepseek.com/v1", "deepseek-v4-flash") == "deepseek-flash"
    )
    legacy = lookup("https://api.deepseek.com/v1", "deepseek-v4-flash")
    current = lookup("https://api.deepseek.com/v1", "deepseek-flash")
    assert legacy == current


def test_pro_model_does_not_claim_image_input() -> None:
    meta = lookup("https://api.deepseek.com/v1", "deepseek-v4-pro")
    assert meta is not None
    assert meta["input"] == ["text"]


def test_unlisted_model_returns_none() -> None:
    assert lookup("https://api.deepseek.com/v1", "deepseek-v5") is None


def test_same_model_name_on_other_host_is_not_matched() -> None:
    assert lookup("https://api.siliconflow.cn/v1", "deepseek-flash") is None


def test_host_without_scheme_still_matches() -> None:
    assert lookup("api.deepseek.com", "deepseek-flash") is not None


def test_model_id_match_is_case_insensitive() -> None:
    assert lookup("https://api.deepseek.com/v1", "DeepSeek-Flash") is not None
