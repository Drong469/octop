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


def test_mimo_token_plan_host_shares_the_pay_as_you_go_entry() -> None:
    paid = lookup("https://api.xiaomimimo.com/v1", "mimo-v2.6-pro")
    plan = lookup("https://token-plan-cn.xiaomimimo.com/v1", "mimo-v2.6-pro")
    assert plan is not None
    assert plan == paid
    assert plan["context_window"] == 1_000_000
    assert plan["max_tokens"] == 131_072
    assert plan["input"] == ["text", "image", "audio"]


def test_mimo_thinking_is_a_switch_without_levels() -> None:
    meta = lookup("https://api.xiaomimimo.com/v1", "mimo-v2.6-flash")
    assert meta is not None
    profile = meta["reasoning_config"]
    assert profile["adapter"] == "thinking"
    assert profile["default_mode"] == "enabled"
    assert profile["efforts"] == []
    assert profile["default_effort"] is None


def test_mimo_batch_and_foreign_hosts_are_not_matched() -> None:
    assert lookup("https://batch-api-cn.xiaomimimo.com/v1", "mimo-v2.6-pro") is None
    assert lookup("https://token-plan-sg.xiaomimimo.com/v1", "mimo-v2.6-pro") is None


def test_mimo_retired_models_are_not_listed() -> None:
    assert lookup("https://api.xiaomimimo.com/v1", "mimo-v2.5-pro") is None
    assert lookup("https://api.xiaomimimo.com/v1", "mimo-v2.5") is None


def test_glm_53_forces_thinking_with_three_levels() -> None:
    meta = lookup("https://open.bigmodel.cn/api/paas/v4", "glm-5.3")
    assert meta is not None
    assert meta["context_window"] == 1_000_000
    assert meta["max_tokens"] == 131_072
    assert meta["input"] == ["text"]
    profile = meta["reasoning_config"]
    assert profile["toggle"] is False
    assert profile["default_mode"] == "enabled"
    assert profile["efforts"] == ["low", "high", "max"]
    assert profile["default_effort"] == "max"


def test_glm_coding_plan_shares_the_same_host_entry() -> None:
    official = lookup("https://open.bigmodel.cn/api/paas/v4", "glm-5.3-flash")
    coding = lookup("https://open.bigmodel.cn/api/coding/paas/v4", "glm-5.3-flash")
    assert coding is not None
    assert coding == official
    assert coding["input"] == ["text", "image"]


def test_zhipu_intl_host_matches() -> None:
    assert lookup("https://api.z.ai/api/paas/v4", "glm-5.3-flashx") is not None


def test_glm_5v_turbo_can_toggle_thinking_without_levels() -> None:
    meta = lookup("https://open.bigmodel.cn/api/paas/v4", "glm-5v-turbo")
    assert meta is not None
    assert meta["context_window"] == 200_000
    assert meta["max_tokens"] == 131_072
    assert meta["input"] == ["text", "image"]
    profile = meta["reasoning_config"]
    assert profile["toggle"] is True
    assert profile["default_mode"] == "auto"
    assert profile["efforts"] == []


def test_glm_models_outside_the_covered_range_are_not_listed() -> None:
    for model in ("glm-5.2", "glm-5.1", "glm-5", "glm-4.7", "glm-4.6v"):
        assert lookup("https://open.bigmodel.cn/api/paas/v4", model) is None


def test_kimi_k3_family_uses_top_level_reasoning_effort_only() -> None:
    meta = lookup("https://api.moonshot.cn/v1", "kimi-k3.1-pro")
    assert meta is not None
    assert meta["context_window"] == 1_000_000
    assert meta["max_tokens"] == 131_072
    assert meta["input"] == ["text", "image"]
    profile = meta["reasoning_config"]
    # K3 系列不接受 thinking 参数，只能发顶层 reasoning_effort。
    assert profile["adapter"] == "openai_reasoning_effort"
    assert profile["toggle"] is False
    assert profile["default_mode"] == "enabled"
    assert profile["efforts"] == ["low", "high", "max"]
    assert profile["default_effort"] == "max"


def test_kimi_models_share_one_entry_across_hosts() -> None:
    official = lookup("https://api.moonshot.cn/v1", "kimi-k3")
    coding = lookup("https://api.kimi.com/coding/v1", "kimi-k3")
    highspeed = lookup("https://api.moonshot.cn/v1", "kimi-k3.1-pro-highspeed")
    assert coding is not None and highspeed is not None
    assert coding == official
    assert highspeed == official


def test_kimi_retired_and_out_of_scope_models_are_not_listed() -> None:
    for model in ("kimi-k2.5", "kimi-k2.7-code", "kimi-k2.6", "moonshot-v1-8k"):
        assert lookup("https://api.moonshot.cn/v1", model) is None


def test_minimax_flash_offers_five_effort_levels() -> None:
    meta = lookup("https://api.minimaxi.com/v1", "MiniMax-M3.1-Flash")
    assert meta is not None
    assert meta["context_window"] == 1_000_000
    assert meta["input"] == ["text", "image"]
    # 官方未公布输出上限，不预填而不是猜一个数。
    assert "max_tokens" not in meta
    profile = meta["reasoning_config"]
    assert profile["adapter"] == "openai_reasoning_effort"
    assert profile["toggle"] is False
    assert profile["efforts"] == ["low", "medium", "high", "xhigh", "max"]
    assert profile["default_effort"] == "max"


def test_minimax_m3_stays_silent_about_thinking() -> None:
    meta = lookup("https://api.minimax.cn/v1", "minimax-m3")
    assert meta is not None
    assert meta["reasoning"] is True
    profile = meta["reasoning_config"]
    # MiniMax 只认 adaptive / disabled，我们的 thinking adapter 会发 enabled，
    # 所以这里不传任何参数，交给模型默认开启思考。
    assert profile["adapter"] == "status_only"
    assert profile["toggle"] is False
    assert profile["efforts"] == []


def test_minimax_hosts_share_one_entry() -> None:
    legacy = lookup("https://api.minimaxi.com/v1", "MiniMax-M3.1-Flash")
    current = lookup("https://api.minimax.cn/v1", "MiniMax-M3.1-Flash")
    assert legacy is not None
    assert legacy == current


def test_minimax_retired_models_are_not_listed() -> None:
    for model in ("MiniMax-M2.5", "MiniMax-M2.7", "abab6.5s-chat"):
        assert lookup("https://api.minimaxi.com/v1", model) is None
