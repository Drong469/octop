import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "antd";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProviderCard } from "./ProviderCard";
import type { ProviderRow } from "../../useProviders";

const { getStatusMock, syncMock, requestMock } = vi.hoisted(() => ({
  getStatusMock: vi.fn(),
  syncMock: vi.fn(),
  requestMock: vi.fn(),
}));

vi.mock("../../../../../api/modules/llamacppModel", () => ({
  llamacppModelApi: { getStatus: getStatusMock, sync: syncMock },
}));

vi.mock("../../../../../api/request", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../../../api/request")
  >();
  return { ...actual, request: (...args: unknown[]) => requestMock(...args) };
});

const provider: ProviderRow = {
  id: 4,
  name: "llama.cpp（本地）",
  kind: "openai",
  base_url: "http://127.0.0.1:8080/v1",
  api_key: "llama-cpp",
  models: [
    {
      id: "qwen2.5-1.5b-instruct-q4_k_m",
      name: "Qwen2.5 1.5B",
      enabled: true,
      context_window: 16384,
    },
  ],
  note: null,
  enabled: true,
};

function renderCard() {
  return render(
    <App>
      <ProviderCard
        provider={provider}
        onSaved={vi.fn()}
        isHover={false}
        onMouseEnter={vi.fn()}
        onMouseLeave={vi.fn()}
      />
    </App>,
  );
}

beforeEach(() => {
  getStatusMock.mockReset();
  syncMock.mockReset();
  requestMock.mockReset();
  syncMock.mockResolvedValue({
    ok: true,
    added: 0,
    removed: 0,
    updated: 0,
    models: [],
  });
});

describe("ProviderCard · llama.cpp", () => {
  it("shows engine state and model names, then syncs once on mount", async () => {
    getStatusMock.mockResolvedValue({
      ok: true,
      running: true,
      base_url: provider.base_url,
      build_info: "b12110",
      engine: "router",
      models: [
        {
          id: "qwen2.5-1.5b-instruct-q4_k_m",
          name: "Qwen2.5 1.5B",
          state: "loaded",
          quantization: "Q4_K - Medium",
          context_window: 16384,
        },
      ],
      error: null,
    });

    renderCard();

    expect(await screen.findByText("models.llamaCppRunning")).toBeTruthy();
    expect(screen.getAllByText("Qwen2.5 1.5B").length).toBeGreaterThan(0);
    expect(screen.getByText("models.llamaCppLoaded")).toBeTruthy();
    await waitFor(() => expect(syncMock).toHaveBeenCalledTimes(1));
    expect(syncMock).toHaveBeenCalledWith(provider.id);
  });

  it("keeps the chat switch independent from the engine state", async () => {
    getStatusMock.mockResolvedValue({
      ok: false,
      running: false,
      base_url: provider.base_url,
      build_info: null,
      engine: "unknown",
      models: [],
      error: "connection refused",
    });

    renderCard();

    expect(await screen.findByText("models.llamaCppNotRunning")).toBeTruthy();
    expect(screen.getByText("connection refused")).toBeTruthy();
    expect(screen.getByText("models.llamaCppChatOn")).toBeTruthy();
    expect(syncMock).not.toHaveBeenCalled();
  });

  it("shows engine facts without a second Base URL editor", async () => {
    getStatusMock.mockResolvedValue({
      ok: true,
      running: true,
      base_url: provider.base_url,
      build_info: "b12110",
      engine: "router",
      models: [
        {
          id: "qwen2.5-1.5b-instruct-q4_k_m",
          name: "Qwen2.5 1.5B",
          state: "loaded",
          quantization: "Q4_K - Medium",
          context_window: 16384,
        },
      ],
      error: null,
    });

    renderCard();

    fireEvent.click(await screen.findByText("models.llamaCppDetails"));

    expect(await screen.findByText("b12110")).toBeTruthy();
    expect(
      screen.getByText("Q4_K - Medium · models.llamaCppContext 16384"),
    ).toBeTruthy();
    // Editing the service address belongs to the config panel, not the card.
    expect(screen.queryByDisplayValue(provider.base_url ?? "")).toBeNull();
  });
});
