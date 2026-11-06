import { describe, expect, it } from "vitest";
import {
  defaultOnnxModelId,
  embeddingStatus,
  modelRowState,
} from "./embeddingModelState";

describe("modelRowState", () => {
  it("marks shipped weights as ready without a download button", () => {
    expect(modelRowState({ downloaded: true, source: "bundled" })).toEqual({
      showDownload: false,
      statusKey: "embeddingBundled",
      tone: "bundled",
    });
  });

  it("keeps a downloaded model ready", () => {
    expect(modelRowState({ downloaded: true, source: "downloaded" })).toEqual({
      showDownload: false,
      statusKey: "embeddingDownloaded",
      tone: "downloaded",
    });
  });

  it("offers the download button when nothing is on disk", () => {
    expect(modelRowState({ downloaded: false, source: null })).toEqual({
      showDownload: true,
      statusKey: "notDownloaded",
      tone: "missing",
    });
  });
});

describe("defaultOnnxModelId", () => {
  it("prefers the bundled model", () => {
    expect(
      defaultOnnxModelId([
        { id: "jina", downloaded: true, source: "downloaded" },
        { id: "bge", downloaded: true, source: "bundled" },
      ]),
    ).toBe("bge");
  });

  it("falls back to a downloaded model", () => {
    expect(
      defaultOnnxModelId([
        { id: "jina", downloaded: false, source: null },
        { id: "e5", downloaded: true, source: "downloaded" },
      ]),
    ).toBe("e5");
  });

  it("returns undefined when nothing is downloaded", () => {
    expect(
      defaultOnnxModelId([{ id: "bge", downloaded: false, source: null }]),
    ).toBeUndefined();
  });
});

describe("embeddingStatus", () => {
  it("reports a ready bundled model", () => {
    expect(
      embeddingStatus({ downloaded: true, source: "bundled" }, {}),
    ).toEqual({
      tone: "ready",
      messageKey: "embeddingReadyBundled",
      action: "none",
    });
  });

  it("reports a ready downloaded model", () => {
    expect(
      embeddingStatus({ downloaded: true, source: "downloaded" }, {}),
    ).toEqual({
      tone: "ready",
      messageKey: "embeddingReadyDownloaded",
      action: "none",
    });
  });

  it("asks for a download when nothing is on disk", () => {
    expect(embeddingStatus({ downloaded: false, source: null }, {})).toEqual({
      tone: "warning",
      messageKey: "embeddingMissing",
      action: "retry",
    });
  });

  it.each([
    ["bundled_missing", "embeddingBundledMissing", "retry"],
    ["dir_unreadable", "embeddingDirUnreadable", "retry"],
    ["load_failed", "embeddingLoadFailed", "retry"],
    ["deps_missing", "embeddingDepsMissing", "remote"],
  ] as const)("maps %s to its own message", (reason, messageKey, action) => {
    expect(
      embeddingStatus(
        { downloaded: true, source: "bundled" },
        { failure_reason: reason },
      ),
    ).toEqual({ tone: "error", messageKey, action });
  });
});
