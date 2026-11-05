/**
 * Draft entry for a freshly pulled remote model.
 *
 * Parameters come from the vendored metadata table when the backend knows the
 * model; unknown models stay at the historical defaults (text-only, no
 * reasoning) and are simply left blank for the user to fill in.
 */
import type { FetchedProviderModel } from "./providerApi";
import type { ProviderModel } from "./useProviders";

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
