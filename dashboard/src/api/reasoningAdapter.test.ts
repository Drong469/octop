import { describe, expect, it } from "vitest";

import {
  DEFAULT_REASONING_ADAPTER,
  inferReasoningAdapter,
} from "./reasoningAdapter";

describe("inferReasoningAdapter", () => {
  it("defaults to the OpenAI effort field, the widest common denominator", () => {
    expect(inferReasoningAdapter("")).toBe(DEFAULT_REASONING_ADAPTER);
    expect(DEFAULT_REASONING_ADAPTER).toBe("openai_reasoning_effort");
  });

  it("keeps the default for OpenAI-compatible gateways", () => {
    expect(
      inferReasoningAdapter("https://token-plan-cn.xiaomimimo.com/v1"),
    ).toBe("openai_reasoning_effort");
    expect(inferReasoningAdapter("http://127.0.0.1:11434/v1")).toBe(
      "openai_reasoning_effort",
    );
  });

  it("picks Anthropic's adaptive thinking for its own endpoint", () => {
    expect(inferReasoningAdapter("https://api.anthropic.com/v1")).toBe(
      "anthropic_adaptive",
    );
  });

  it("picks DashScope for Aliyun endpoints", () => {
    expect(
      inferReasoningAdapter("https://dashscope.aliyuncs.com/compatible-mode/v1"),
    ).toBe("dashscope");
  });

  it("picks OpenRouter for its gateway", () => {
    expect(inferReasoningAdapter("https://openrouter.ai/api/v1")).toBe(
      "openrouter",
    );
  });

  it("picks the thinking field for DeepSeek and Zhipu", () => {
    expect(inferReasoningAdapter("https://api.deepseek.com/v1")).toBe(
      "thinking",
    );
    expect(inferReasoningAdapter("https://open.bigmodel.cn/api/paas/v4")).toBe(
      "thinking",
    );
  });

  it("ignores case and surrounding whitespace", () => {
    expect(inferReasoningAdapter("  HTTPS://API.ANTHROPIC.COM/v1 ")).toBe(
      "anthropic_adaptive",
    );
  });
});
