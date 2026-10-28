/**
 * Picks a reasoning protocol from the provider's BASE URL.
 *
 * Every vendor spells "think harder" differently (plan: Settings → Models):
 * OpenAI-compatible gateways read `reasoning_effort`, Anthropic wants
 * `thinking: {type: adaptive}`, DashScope wants `enable_thinking`, OpenRouter
 * wraps it in `reasoning`, and DeepSeek/Zhipu read `thinking`.
 *
 * Getting it wrong usually does not fail the request — the unknown field is
 * ignored — it just silently runs at the model's default effort. So the default
 * is the OpenAI field (works for every /v1 gateway, including mimo, vLLM and
 * Ollama), and the known non-OpenAI endpoints are corrected automatically.
 */

export type ReasoningAdapter =
  | "status_only"
  | "openai_reasoning_effort"
  | "anthropic_adaptive"
  | "anthropic_budget"
  | "thinking"
  | "thinking_nested_effort"
  | "dashscope"
  | "openrouter";

export const DEFAULT_REASONING_ADAPTER: ReasoningAdapter =
  "openai_reasoning_effort";

export function inferReasoningAdapter(baseUrl: string): ReasoningAdapter {
  const url = (baseUrl ?? "").trim().toLowerCase();
  if (!url) {
    return DEFAULT_REASONING_ADAPTER;
  }
  if (url.includes("anthropic.com")) {
    return "anthropic_adaptive";
  }
  if (url.includes("dashscope") || url.includes("aliyuncs")) {
    return "dashscope";
  }
  if (url.includes("openrouter.ai")) {
    return "openrouter";
  }
  if (url.includes("deepseek.com") || url.includes("bigmodel.cn")) {
    return "thinking";
  }
  return DEFAULT_REASONING_ADAPTER;
}
