import { beforeEach, describe, expect, it, vi } from "vitest";

const { request, requestUpload } = vi.hoisted(() => ({
  request: vi.fn(),
  requestUpload: vi.fn(),
}));

vi.mock("../request", () => ({
  bridgeAgentHeaders: () => undefined,
  request,
  requestUpload,
}));

import { knowledgeBasesApi } from "./knowledgeBases";

beforeEach(() => {
  request.mockClear();
  requestUpload.mockClear();
});

describe("knowledgeBasesApi", () => {
  it("uses the knowledge-base capability and feature endpoints", () => {
    knowledgeBasesApi.getCapability();
    knowledgeBasesApi.setFeature({ enabled: true, model: "BAAI/bge-small" });
    knowledgeBasesApi.downloadOnnx("BAAI/bge-small-zh-v1.5");
    knowledgeBasesApi.getOnnxDownloadStatus();
    knowledgeBasesApi.activateOnnx("BAAI/bge-small-zh-v1.5");

    expect(request).toHaveBeenNthCalledWith(1, "/knowledge-bases/capability", {
      headers: undefined,
    });
    expect(request).toHaveBeenNthCalledWith(2, "/knowledge-bases/feature", {
      method: "PUT",
      body: JSON.stringify({ enabled: true, model: "BAAI/bge-small" }),
    });
    expect(request).toHaveBeenNthCalledWith(
      3,
      "/knowledge-bases/onnx-download",
      {
        method: "POST",
        body: JSON.stringify({ model: "BAAI/bge-small-zh-v1.5" }),
      },
    );
    expect(request).toHaveBeenNthCalledWith(
      4,
      "/knowledge-bases/onnx-download-status",
    );
    expect(request).toHaveBeenNthCalledWith(
      5,
      "/knowledge-bases/onnx-activate",
      {
        method: "POST",
        body: JSON.stringify({ model: "BAAI/bge-small-zh-v1.5" }),
      },
    );
  });

  it("requests the full ONNX catalog when expanding embedding options", () => {
    knowledgeBasesApi.getEmbeddingOptions();
    knowledgeBasesApi.getEmbeddingOptions({ allOnnx: true });

    expect(request).toHaveBeenNthCalledWith(
      1,
      "/knowledge-bases/embedding-options",
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/knowledge-bases/embedding-options?all_onnx=true",
    );
  });

  it("uses nested document endpoints", () => {
    const file = new File(["document"], "notes.md", { type: "text/markdown" });
    knowledgeBasesApi.uploadDocument("kb-1", file);
    knowledgeBasesApi.deleteDocument("kb-1", "doc-1");
    knowledgeBasesApi.previewDocument("kb-1", "doc-1");

    expect(requestUpload).toHaveBeenCalledWith(
      "/knowledge-bases/kb-1/documents",
      expect.any(FormData),
      { method: "POST" },
      undefined,
    );
    expect(request).toHaveBeenNthCalledWith(
      1,
      "/knowledge-bases/kb-1/documents/doc-1",
      { method: "DELETE" },
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      "/knowledge-bases/kb-1/documents/doc-1/preview",
    );
  });

  it("forwards the upload progress handler", () => {
    const file = new File(["document"], "notes.md", { type: "text/markdown" });
    const onProgress = vi.fn();

    knowledgeBasesApi.uploadDocument("kb-1", file, "docs/notes.md", onProgress);

    expect(requestUpload).toHaveBeenCalledWith(
      "/knowledge-bases/kb-1/documents",
      expect.any(FormData),
      { method: "POST" },
      onProgress,
    );
  });

  it("uses the graph endpoints and encodes ids and names", () => {
    knowledgeBasesApi.getGraphOptions();
    knowledgeBasesApi.getGraph("kb 1");
    knowledgeBasesApi.getGraph("kb 1", { q: "apollo", limit: 20 });
    knowledgeBasesApi.getGraphEntity("kb 1", "阿波罗 项目");
    knowledgeBasesApi.buildGraph("kb 1");
    knowledgeBasesApi.deleteGraph("kb 1");

    expect(request).toHaveBeenNthCalledWith(
      1,
      "/knowledge-bases/graph-options",
    );
    expect(request).toHaveBeenNthCalledWith(2, "/knowledge-bases/kb%201/graph");
    expect(request).toHaveBeenNthCalledWith(
      3,
      "/knowledge-bases/kb%201/graph?q=apollo&limit=20",
    );
    expect(request).toHaveBeenNthCalledWith(
      4,
      "/knowledge-bases/kb%201/graph/entity?name=%E9%98%BF%E6%B3%A2%E7%BD%97%20%E9%A1%B9%E7%9B%AE",
    );
    expect(request).toHaveBeenNthCalledWith(
      5,
      "/knowledge-bases/kb%201/graph/build",
      { method: "POST" },
    );
    expect(request).toHaveBeenNthCalledWith(
      6,
      "/knowledge-bases/kb%201/graph",
      { method: "DELETE" },
    );
  });

  it("posts a document move to the target folder", () => {
    knowledgeBasesApi.moveDocument("kb-1", "doc-1", "archive");

    expect(request).toHaveBeenCalledWith(
      "/knowledge-bases/kb-1/documents/doc-1/move",
      {
        method: "POST",
        body: JSON.stringify({ target_folder: "archive" }),
      },
    );
  });
});
