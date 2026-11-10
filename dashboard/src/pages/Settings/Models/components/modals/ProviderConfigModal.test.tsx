import { render, screen } from "@testing-library/react";
import { App } from "antd";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderConfigModal } from "./ProviderConfigModal";
import type { ProviderRow } from "../../useProviders";

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));

vi.mock("../../../../../api/request", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../../../api/request")
  >();
  return { ...actual, request: (...args: unknown[]) => requestMock(...args) };
});

const DOWNLOADED = {
  name: "qwen2.5:1.5b",
  size: 1117322401,
  digest: "0a335566",
  modified_at: "2026-10-10T15:15:46",
};

/** Serve the Ollama endpoints; `models` is either a list or a rejection. */
function mockOllama(models: unknown[] | Error) {
  requestMock.mockReset();
  requestMock.mockImplementation((url: string) => {
    if (url === "/ollama-models") {
      return models instanceof Error
        ? Promise.reject(models)
        : Promise.resolve(models);
    }
    if (url === "/ollama-models/download-status") return Promise.resolve([]);
    if (url === "/ollama-models/service") {
      return Promise.resolve({
        enabled: true,
        running: true,
        models_dir: "",
        download: null,
      });
    }
    return Promise.resolve(null);
  });
}

function ollamaProvider(): ProviderRow {
  return {
    id: 2,
    name: "Ollama (Local)",
    kind: "openai",
    base_url: "http://localhost:11434/v1",
    api_key: "ollama",
    models: [],
    note: null,
    enabled: true,
  };
}

function renderInline(provider: ProviderRow = ollamaProvider()) {
  return render(
    <App>
      <ProviderConfigModal
        provider={provider}
        inline
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    </App>,
  );
}

describe("ProviderConfigModal · 本地运行时在 inline 模式下", () => {
  beforeEach(() => mockOllama([DOWNLOADED]));

  it("列出本机已下载的 Ollama 模型", async () => {
    renderInline();

    expect(await screen.findByText("qwen2.5:1.5b")).toBeTruthy();
  });

  it("加载失败时给出可见提示，而不是静默清空列表", async () => {
    mockOllama(new Error("403 Forbidden"));

    renderInline();

    expect(await screen.findByText("models.ollamaUnavailable")).toBeTruthy();
  });

  it("llama.cpp 配置页隐藏 API Key，但保留可编辑的 Base URL", () => {
    requestMock.mockReset();
    requestMock.mockResolvedValue(null);

    renderInline({
      id: 5,
      name: "llama.cpp（本地）",
      kind: "openai",
      base_url: "http://127.0.0.1:8080/v1",
      api_key: "llama-cpp",
      models: [],
      note: null,
      enabled: true,
    });

    expect(screen.queryByText("API Key")).toBeNull();
    expect(screen.getByDisplayValue("http://127.0.0.1:8080/v1")).toBeTruthy();
  });
});
