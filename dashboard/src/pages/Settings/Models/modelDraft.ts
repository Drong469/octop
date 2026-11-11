/**
 * Draft entry for a freshly pulled remote model.
 *
 * Parameters come from the vendored metadata table when the backend knows the
 * model; unknown models stay at the historical defaults (text-only, no
 * reasoning) and are simply left blank for the user to fill in.
 */
import type { FetchedProviderModel } from "./providerApi";
import type { ProviderModel } from "./useProviders";

function hasRichInput(input: string[] | undefined): boolean {
  return Array.isArray(input) && input.some((item) => item !== "text");
}

function isBlankNumber(value: number | undefined): boolean {
  return value == null || value <= 0;
}

/**
 * Fill engine metadata into an entry that was already pulled before the
 * metadata table knew about it. User edits win: only blank/default fields are
 * filled, so a manually narrowed model is not widened back to multimodal.
 */
export function mergeFetchedModel(
  existing: ProviderModel,
  fetched: FetchedProviderModel,
): ProviderModel {
  const metadata = fetched.metadata;
  if (!metadata) return existing;

  const next: ProviderModel = { ...existing };
  if (!hasRichInput(next.input) && hasRichInput(metadata.input)) {
    next.input = [...(metadata.input ?? [])];
  }
  if (isBlankNumber(next.context_window) && metadata.context_window != null) {
    next.context_window = metadata.context_window;
  }
  if (isBlankNumber(next.max_tokens) && metadata.max_tokens != null) {
    next.max_tokens = metadata.max_tokens;
  }
  if (next.reasoning == null && metadata.reasoning === true) {
    next.reasoning = true;
  }
  if (next.reasoning_config == null && metadata.reasoning_config) {
    next.reasoning_config = metadata.reasoning_config;
  }
  return next;
}

export interface MergedFetchedModels {
  models: ProviderModel[];
  added: number;
  updated: number;
}

/** Merge a remote pull into the draft without duplicating or clobbering edits. */
export function mergeFetchedModels(
  current: ProviderModel[],
  fetched: FetchedProviderModel[],
): MergedFetchedModels {
  const fetchedById = new Map(fetched.map((model) => [model.id, model]));
  let updated = 0;

  const models = current.map((existing) => {
    const remote = fetchedById.get(existing.id);
    if (!remote) return existing;
    const merged = mergeFetchedModel(existing, remote);
    if (JSON.stringify(merged) !== JSON.stringify(existing)) updated += 1;
    return merged;
  });

  const existingIds = new Set(current.map((model) => model.id));
  const added = fetched
    .filter((model) => !existingIds.has(model.id))
    .map(buildDraftModel);

  return { models: [...models, ...added], added: added.length, updated };
}

export function buildDraftModel(fetched: FetchedProviderModel): ProviderModel {
  const metadata = fetched.metadata;
  const draft: ProviderModel = {
    id: fetched.id,
    name: fetched.name || fetched.id,
    // Pulled models start disabled; enabling stays an explicit user action.
    enabled: false,
    input: metadata?.input?.length ? [...metadata.input] : ["text"],
  };
  if (!metadata) {
    draft.thinking = null;
    return draft;
  }
  if (metadata.context_window != null) {
    draft.context_window = metadata.context_window;
  }
  if (metadata.max_tokens != null) {
    draft.max_tokens = metadata.max_tokens;
  }
  if (metadata.reasoning === true) {
    draft.reasoning = true;
  }
  if (metadata.reasoning_config) {
    draft.reasoning_config = metadata.reasoning_config;
  }
  return draft;
}
