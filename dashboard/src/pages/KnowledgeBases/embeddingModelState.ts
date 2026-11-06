/**
 * Presentation state for the knowledge-base embedding model picker.
 *
 * Pure functions only: the drawer renders whatever these return, so the
 * three-state rows and the failure copy are testable without mounting the
 * 3000-line page.
 */

import type { KnowledgeOnnxModel } from "../../api/modules/knowledgeBases";

export type OnnxModelSource = "bundled" | "downloaded" | null;

export type EmbeddingFailureReason =
  | "bundled_missing"
  | "deps_missing"
  | "load_failed"
  | "dir_unreadable";

export interface EmbeddingChecks {
  failure_reason?: EmbeddingFailureReason | null;
}

type ModelLike = Pick<KnowledgeOnnxModel, "downloaded" | "source">;

export interface ModelRowState {
  showDownload: boolean;
  /** i18n key suffix under ``knowledgeBases``. */
  statusKey: "embeddingBundled" | "embeddingDownloaded" | "notDownloaded";
  tone: "bundled" | "downloaded" | "missing";
}

export function modelRowState(model: ModelLike): ModelRowState {
  if (model.source === "bundled") {
    return {
      showDownload: false,
      statusKey: "embeddingBundled",
      tone: "bundled",
    };
  }
  if (model.downloaded) {
    return {
      showDownload: false,
      statusKey: "embeddingDownloaded",
      tone: "downloaded",
    };
  }
  return { showDownload: true, statusKey: "notDownloaded", tone: "missing" };
}

/**
 * Pick the model to preselect when the drawer opens with no saved selection.
 * Shipped weights win, then any downloaded model; nothing to pick otherwise.
 */
export function defaultOnnxModelId(
  models: (ModelLike & { id: string })[],
): string | undefined {
  const bundled = models.find((model) => model.source === "bundled");
  if (bundled) return bundled.id;
  return models.find((model) => model.downloaded)?.id;
}

export type EmbeddingStatusKey =
  | "embeddingReadyBundled"
  | "embeddingReadyDownloaded"
  | "embeddingMissing"
  | "embeddingBundledMissing"
  | "embeddingDepsMissing"
  | "embeddingLoadFailed"
  | "embeddingDirUnreadable";

export interface EmbeddingStatus {
  tone: "ready" | "warning" | "error";
  /** i18n key suffix under ``knowledgeBases``. */
  messageKey: EmbeddingStatusKey;
  action: "none" | "retry" | "remote";
}

export function embeddingStatus(
  model: ModelLike | undefined,
  checks: EmbeddingChecks | undefined,
): EmbeddingStatus {
  switch (checks?.failure_reason) {
    case "bundled_missing":
      return {
        tone: "error",
        messageKey: "embeddingBundledMissing",
        action: "retry",
      };
    case "dir_unreadable":
      return {
        tone: "error",
        messageKey: "embeddingDirUnreadable",
        action: "retry",
      };
    case "deps_missing":
      return {
        tone: "error",
        messageKey: "embeddingDepsMissing",
        action: "remote",
      };
    case "load_failed":
      return {
        tone: "error",
        messageKey: "embeddingLoadFailed",
        action: "retry",
      };
    default:
      break;
  }
  if (model?.source === "bundled") {
    return {
      tone: "ready",
      messageKey: "embeddingReadyBundled",
      action: "none",
    };
  }
  if (model?.downloaded) {
    return {
      tone: "ready",
      messageKey: "embeddingReadyDownloaded",
      action: "none",
    };
  }
  return { tone: "warning", messageKey: "embeddingMissing", action: "retry" };
}
