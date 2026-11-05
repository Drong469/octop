/**
 * checkConnectionAndMaybeFetchModels — shared merge of “test connection” and
 * “fetch model list” (007 R3).
 *
 * Contract:
 *   1. Test connectivity first. On failure return immediately — no catalogue
 *      pull (a broken endpoint must not also fire a second doomed request).
 *   2. On success and for openai-compatible providers, pull the catalogue. A
 *      catalogue failure is reported via ``fetchError`` but the connection
 *      itself still counts as successful.
 *   3. Non-openai kinds (anthropic / bedrock) have no /models endpoint, so the
 *      outcome is success with no ``fetchedModels``.
 */

import type { FetchedProviderModel } from "./providerApi";

export interface ProviderTestResult {
  ok: boolean;
  latency_ms?: number;
  error?: string;
}

export interface ProviderModelsResult {
  ok: boolean;
  models?: FetchedProviderModel[];
  error?: string;
}

/** Returned when a draft has no model to probe and no catalogue was requested. */
export const NO_MODEL_TO_PROBE = "no-model-to-probe";

export interface ConnectionCheckInput {
  kind: string;
  /**
   * Omit when there is no model to probe yet (new provider with an empty model
   * list): the catalogue pull doubles as the connectivity check in that case.
   */
  test?: () => Promise<ProviderTestResult>;
  /** Required for openai-compatible providers; omit for others. */
  fetchModels?: () => Promise<ProviderModelsResult>;
}

export type ConnectionCheckOutcome =
  | { ok: false; error: string }
  | {
      ok: true;
      latencyMs?: number;
      fetchedModels?: FetchedProviderModel[];
      fetchError?: string;
    };

export async function checkConnectionAndMaybeFetchModels(
  input: ConnectionCheckInput,
): Promise<ConnectionCheckOutcome> {
  let latencyMs: number | undefined;
  // Without a model to probe the catalogue pull IS the connectivity check, so
  // its failure is a connection failure — not "connected but list failed".
  const catalogueIsTheCheck = !input.test;

  if (input.test) {
    let tested: ProviderTestResult;
    try {
      tested = await input.test();
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "unknown error",
      };
    }
    if (!tested.ok) {
      return { ok: false, error: tested.error ?? "unknown error" };
    }
    latencyMs = tested.latency_ms;
  }

  const base = { ok: true as const, latencyMs };
  if (input.kind !== "openai" || !input.fetchModels) {
    // Sentinel: nothing to probe and no catalogue to pull. Callers localize it.
    return catalogueIsTheCheck ? { ok: false, error: NO_MODEL_TO_PROBE } : base;
  }

  let listed: ProviderModelsResult;
  try {
    listed = await input.fetchModels();
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    return catalogueIsTheCheck
      ? { ok: false, error: message }
      : { ...base, fetchError: message };
  }
  if (!listed.ok) {
    const message = listed.error ?? "unknown error";
    return catalogueIsTheCheck ? { ok: false, error: message } : { ...base, fetchError: message };
  }
  return { ...base, fetchedModels: listed.models ?? [] };
}
