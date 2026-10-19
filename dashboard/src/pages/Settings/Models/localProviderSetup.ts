/**
 * Local runtime provisioning shared by the local preset dropdown and the
 * service toggle row (008 follow-up — the POST body and preset→model mapping
 * were duplicated in both components).
 */
import { request } from "../../../api/request";
import type {
  ProviderModel,
  ProviderPreset,
  ProviderRow,
} from "./useProviders";

/** Placeholder placeholder models for a local runtime preset. */
export function presetModelsToRows(preset: ProviderPreset): ProviderModel[] {
  return preset.models.map((m) => ({
    id: m.id,
    name: m.name,
    enabled: false,
    embedding: preset.id === "onnx" ? true : undefined,
    task: preset.id === "onnx" ? "embedding" : undefined,
    input: m.input?.length ? m.input : ["text"],
    thinking: null,
  }));
}

/**
 * Auto-provisions a local runtime provider row (placeholder api_key = preset id,
 * disabled until the service is switched on).
 */
export async function createLocalProvider(
  preset: ProviderPreset,
): Promise<ProviderRow> {
  return request<ProviderRow>("/admin/providers", {
    method: "POST",
    body: JSON.stringify({
      name: preset.name,
      kind: preset.protocol,
      base_url: preset.base_url || null,
      api_key: preset.id,
      models: presetModelsToRows(preset),
      enabled: false,
    }),
  });
}
