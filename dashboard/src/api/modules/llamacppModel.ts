import { request } from "../request";
import type { LlamaCppStatus, LlamaCppSyncResult } from "../types";

/** llama.cpp engine endpoints — the engine itself is managed outside Octop. */
export const llamacppModelApi = {
  getStatus: (providerId: number) =>
    request<LlamaCppStatus>(`/llama-cpp/providers/${providerId}/status`),

  sync: (providerId: number) =>
    request<LlamaCppSyncResult>(`/llama-cpp/providers/${providerId}/sync`, {
      method: "POST",
    }),
};
