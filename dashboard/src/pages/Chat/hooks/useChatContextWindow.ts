import { useMemo } from "react";
import type { ResolvedModel, TokenUsage } from "../../../api/types";
import { modelOptionValue, modelRef } from "../../../utils/modelOptions";
import type { ChatMessage } from "./useChat";

/** Fallback when a cloud model carries no context window: virtually all current
 * online models exceed 200k, so the old 128k default systematically understated
 * them. Local runtimes keep 128k — Ollama often runs far below that. */
const ONLINE_FALLBACK_MAX = 200_000;
const LOCAL_FALLBACK_MAX = 128_000;

function readPositiveNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

/** Ring label: one decimal, and never round real occupancy down to 0%. */
export function contextUsedPercent(used: number, max: number): number {
  if (max <= 0 || used <= 0) return 0;
  const pct = Math.min(used / max, 1) * 100;
  if (pct >= 100) return 100;
  const rounded = Math.round(pct * 10) / 10;
  return rounded === 0 ? 0.1 : rounded;
}

function usageContextInput(
  usage: TokenUsage | null | undefined,
): number | null {
  if (!usage) return null;
  // Prefer last model-call size (context fullness), not turn-summed billing.
  const last = usage.last_input_tokens;
  if (typeof last === "number" && last > 0) return last;
  const input = readPositiveNumber(usage.input_tokens);
  if (input != null) return input;
  return readPositiveNumber(usage.prompt_tokens);
}

function modelContextWindow(m: ResolvedModel | undefined): number | null {
  if (!m) return null;
  const window =
    m.context_window ?? m.contextWindow ?? m.max_input_tokens ?? null;
  return window && window > 0 ? window : null;
}

function findModelWindow(
  availableModels: ResolvedModel[],
  ref: string | null | undefined,
): number | null {
  const key = (ref || "").trim();
  if (!key) return null;
  const match = availableModels.find((m) => modelOptionValue(m) === key);
  return modelContextWindow(match);
}

function findModel(
  availableModels: ResolvedModel[],
  ref: string | null | undefined,
): ResolvedModel | undefined {
  const key = (ref || "").trim();
  if (!key) return undefined;
  return availableModels.find((m) => modelOptionValue(m) === key);
}

export function useChatContextWindow(
  messages: ChatMessage[],
  contextUsage: TokenUsage | null | undefined,
  selectedModel: string | null,
  availableModels: ResolvedModel[],
  agentDefaultModel?: string | null,
  /** Global preferred model (settings active-model) used when composer is Auto. */
  activeModelRef?: string | null,
  agentConfig?: { max_input_length?: number | null } | null,
) {
  const contextMaxTokens = useMemo(() => {
    const fromAgentConfig = readPositiveNumber(agentConfig?.max_input_length);
    if (fromAgentConfig != null) return fromAgentConfig;

    const fromSelected = findModelWindow(availableModels, selectedModel);
    if (fromSelected != null) return fromSelected;

    const fromAgent = findModelWindow(availableModels, agentDefaultModel);
    if (fromAgent != null) return fromAgent;

    const fromActive = findModelWindow(availableModels, activeModelRef);
    if (fromActive != null) return fromActive;

    // AUTO with no settings row yet — same order as resolve_first_model_ref.
    const first = availableModels[0];
    const fromFirst = modelContextWindow(first);
    if (fromFirst != null) return fromFirst;

    const fallbackModel =
      findModel(availableModels, selectedModel) ??
      findModel(availableModels, agentDefaultModel) ??
      findModel(availableModels, activeModelRef) ??
      first;
    return fallbackModel?.local_runtime === true
      ? LOCAL_FALLBACK_MAX
      : ONLINE_FALLBACK_MAX;
  }, [
    selectedModel,
    availableModels,
    agentDefaultModel,
    activeModelRef,
    agentConfig?.max_input_length,
  ]);

  const contextUsedTokens = useMemo(() => {
    const fromStream = usageContextInput(contextUsage);
    if (fromStream != null) return fromStream;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const fromMsg = usageContextInput(messages[i].usage);
      if (fromMsg != null) return fromMsg;
    }
    return null;
  }, [contextUsage, messages]);

  return { contextMaxTokens, contextUsedTokens };
}

/** Build ``provider/model`` ref from an active-model API payload. */
export function activeModelToRef(
  active: { provider_name?: string; model?: string } | null | undefined,
): string | null {
  const provider = (active?.provider_name || "").trim();
  const model = (active?.model || "").trim();
  if (!provider || !model) return null;
  return modelRef(provider, model);
}
