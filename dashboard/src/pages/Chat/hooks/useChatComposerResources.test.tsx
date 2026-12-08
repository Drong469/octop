/**
 * useChatComposerResources.test.tsx — per-expert knowledge base selection.
 *
 * Regression for the "remember KB selection" bug: one global selection array
 * + a touched flag reset on expert switch meant Expert B's selection leaked
 * into (or replaced) Expert A's remembered selection when switching back.
 * Selection is now persisted per expert (chatStorage) and restored on switch.
 */

import { renderHook, waitFor, act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { agentState } = vi.hoisted(() => ({
  agentState: {
    agents: [
      { agent_id: "expertA", knowledge_base_ids: ["k1"] },
      { agent_id: "expertB", knowledge_base_ids: ["k3"] },
    ] as {
      agent_id: string;
      knowledge_base_ids?: string[];
      mcp_servers?: string[];
    }[],
  },
}));

vi.mock("../../../api/modules/connectors", () => ({
  connectorsApi: {
    listInstances: vi.fn().mockResolvedValue([
      {
        status: "active",
        has_credentials: true,
        mcp_server_name: "c1",
        display_name: "C1",
        owner_user_id: 7,
        kind: "mcp",
      },
      {
        status: "active",
        has_credentials: true,
        mcp_server_name: "c2",
        display_name: "C2",
        owner_user_id: 7,
        kind: "mcp",
      },
    ]),
  },
}));
vi.mock("../../../api/modules/provider", () => ({
  providerApi: {
    listResolvedModels: vi.fn().mockResolvedValue([]),
    getActiveModel: vi.fn().mockResolvedValue(null),
  },
}));
vi.mock("../../../api/modules/preferences", () => ({
  preferencesApi: {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
  },
}));
vi.mock("../../../api/modules/octopThreads", () => ({
  octopThreadsApi: { patch: vi.fn().mockResolvedValue({}) },
}));
vi.mock("../../../api/request", () => ({
  request: vi.fn().mockResolvedValue(null),
}));
vi.mock("../../../api/modules/knowledgeBases", () => ({
  knowledgeBasesApi: {
    getCapability: vi.fn().mockResolvedValue({ usable: true }),
    list: vi.fn().mockResolvedValue([
      { id: "k1", default_open: false, owner_user_id: 7 },
      { id: "k2", default_open: false, owner_user_id: 7 },
      { id: "k3", default_open: false, owner_user_id: 7 },
      { id: "k4", default_open: false, owner_user_id: 7 },
    ]),
  },
}));
vi.mock("../../../hooks/useCurrentUser", () => ({
  useCurrentUser: () => ({ id: 7 }),
}));
vi.mock("../../../context/AgentContext", () => ({
  useAgent: () => ({
    agents: agentState.agents,
    loading: false,
  }),
}));

import { useChatComposerResources } from "./useChatComposerResources";
import { connectorsApi } from "../../../api/modules/connectors";
import { providerApi } from "../../../api/modules/provider";
import { preferencesApi } from "../../../api/modules/preferences";

const modelFixture = (provider: string, model: string) => ({
  provider_id: 1,
  provider_name: provider,
  model,
  provider_kind: "openai",
});

beforeEach(() => {
  localStorage.clear();
  vi.mocked(providerApi.listResolvedModels).mockResolvedValue([]);
  vi.mocked(preferencesApi.get).mockResolvedValue({
    preferred_model: null,
    model_reasoning: {},
  } as never);
});

describe("useChatComposerResources — per-expert KB selection", () => {
  it("restores expert A's manual selection after switching A -> B -> A", async () => {
    const threadId = "thread-existing"; // existing session → saved prefs apply
    const { result, rerender } = renderHook(
      ({ agentId }: { agentId: string }) =>
        useChatComposerResources(agentId, threadId),
      { initialProps: { agentId: "expertA" } },
    );

    // A starts with its expert default (k1)
    await waitFor(() =>
      expect(result.current.selectedKnowledgeBaseIds).toEqual(["k1"]),
    );

    // user manually adds k2 in expert A
    act(() => result.current.handleKnowledgeBaseIdsChange(["k1", "k2"]));
    expect(result.current.selectedKnowledgeBaseIds).toEqual(["k1", "k2"]);

    // switch to expert B: B's own default, nothing leaked from A
    rerender({ agentId: "expertB" });
    await waitFor(() =>
      expect(result.current.selectedKnowledgeBaseIds).toEqual(["k3"]),
    );

    // user selects k3+k4 in expert B
    act(() => result.current.handleKnowledgeBaseIdsChange(["k3", "k4"]));

    // switch back to expert A: remembered k1+k2 (was: k3/k4 leak or reset)
    rerender({ agentId: "expertA" });
    await waitFor(() =>
      expect(result.current.selectedKnowledgeBaseIds).toEqual(["k1", "k2"]),
    );

    // and back to B: remembered k3+k4
    rerender({ agentId: "expertB" });
    await waitFor(() =>
      expect(result.current.selectedKnowledgeBaseIds).toEqual(["k3", "k4"]),
    );
  });

  it("does not leak a cleared selection across experts", async () => {
    const threadId = "thread-existing";
    const { result, rerender } = renderHook(
      ({ agentId }: { agentId: string }) =>
        useChatComposerResources(agentId, threadId),
      { initialProps: { agentId: "expertA" } },
    );
    await waitFor(() =>
      expect(result.current.selectedKnowledgeBaseIds).toEqual(["k1"]),
    );

    // user clears A's selection entirely (explicit empty is a choice)
    act(() => result.current.handleKnowledgeBaseIdsChange([]));

    rerender({ agentId: "expertB" });
    await waitFor(() =>
      expect(result.current.selectedKnowledgeBaseIds).toEqual(["k3"]),
    );
    act(() => result.current.handleKnowledgeBaseIdsChange(["k4"]));

    rerender({ agentId: "expertA" });
    await waitFor(() =>
      expect(result.current.selectedKnowledgeBaseIds).toEqual([]),
    );
  });

  it("connectors get the same per-expert isolation (aligned with KB fix)", async () => {
    const threadId = "thread-existing";
    const { result, rerender } = renderHook(
      ({ agentId }: { agentId: string }) =>
        useChatComposerResources(agentId, threadId),
      { initialProps: { agentId: "expertA" } },
    );
    await waitFor(() => expect(result.current.chatConnectors.length).toBe(2));

    // manual connector selection in A (saved per agent)
    act(() => result.current.handleConnectorsChange(["c1"]));
    expect(result.current.selectedConnectors).toEqual(["c1"]);

    // switch to B: A's c1 must NOT leak; B has no saved prefs / defaults
    rerender({ agentId: "expertB" });
    await waitFor(() => expect(result.current.selectedConnectors).toEqual([]));

    // manual selection in B, then back to A: each expert remembers its own
    act(() => result.current.handleConnectorsChange(["c2"]));
    rerender({ agentId: "expertA" });
    await waitFor(() =>
      expect(result.current.selectedConnectors).toEqual(["c1"]),
    );
    rerender({ agentId: "expertB" });
    await waitFor(() =>
      expect(result.current.selectedConnectors).toEqual(["c2"]),
    );
  });
});

describe("useChatComposerResources — default model", () => {
  it("selects the preferred model when the session has no selection", async () => {
    vi.mocked(providerApi.listResolvedModels).mockResolvedValue([
      modelFixture("DeepSeek", "deepseek-flash"),
      modelFixture("DeepSeek", "deepseek-v4-pro"),
    ] as never);
    vi.mocked(preferencesApi.get).mockResolvedValue({
      preferred_model: "DeepSeek/deepseek-v4-pro",
      model_reasoning: {},
    } as never);

    const { result } = renderHook(() =>
      useChatComposerResources("expertA", null),
    );
    await waitFor(() =>
      expect(result.current.selectedModel).toBe("DeepSeek/deepseek-v4-pro"),
    );
  });

  it("falls back to the first usable model when the preferred one is gone", async () => {
    vi.mocked(providerApi.listResolvedModels).mockResolvedValue([
      modelFixture("DeepSeek", "deepseek-flash"),
    ] as never);
    vi.mocked(preferencesApi.get).mockResolvedValue({
      preferred_model: "DeepSeek/deepseek-removed",
      model_reasoning: {},
    } as never);

    const { result } = renderHook(() =>
      useChatComposerResources("expertA", null),
    );
    await waitFor(() =>
      expect(result.current.selectedModel).toBe("DeepSeek/deepseek-flash"),
    );
  });
});

describe("useChatComposerResources — connectorsReady & new-chat promotion (#3209)", () => {
  beforeEach(() => {
    localStorage.clear();
    agentState.agents = [
      { agent_id: "expertA", knowledge_base_ids: ["k1"] },
      { agent_id: "expertB", knowledge_base_ids: ["k3"] },
    ];
    vi.mocked(connectorsApi.listInstances).mockResolvedValue([
      {
        status: "active",
        has_credentials: true,
        mcp_server_name: "c1",
        display_name: "C1",
        owner_user_id: 7,
        kind: "mcp",
      },
      {
        status: "active",
        has_credentials: true,
        mcp_server_name: "c2",
        display_name: "C2",
        owner_user_id: 7,
        kind: "mcp",
      },
    ] as never);
  });

  it("reports connectorsReady false until the expert's connector catalog resolves", async () => {
    let releaseConnectors!: (instances: unknown) => void;
    vi.mocked(connectorsApi.listInstances).mockReturnValue(
      new Promise((resolve) => {
        releaseConnectors = resolve;
      }) as never,
    );
    agentState.agents = [
      { agent_id: "expertA", mcp_servers: ["c1"] },
      { agent_id: "expertB", mcp_servers: ["c2"] },
    ];

    const { result, rerender } = renderHook(
      ({ agentId }: { agentId: string }) =>
        useChatComposerResources(agentId, null),
      { initialProps: { agentId: "expertA" } },
    );

    expect(result.current.connectorsReady).toBe(false);
    expect(result.current.selectedConnectors).toEqual([]);

    await act(async () => {
      releaseConnectors([
        {
          status: "active",
          has_credentials: true,
          mcp_server_name: "c1",
          display_name: "C1",
          owner_user_id: 7,
          kind: "mcp",
        },
        {
          status: "active",
          has_credentials: true,
          mcp_server_name: "c2",
          display_name: "C2",
          owner_user_id: 7,
          kind: "mcp",
        },
      ]);
    });

    await waitFor(() => {
      expect(result.current.connectorsReady).toBe(true);
      expect(result.current.selectedConnectors).toEqual(["c1"]);
    });

    vi.mocked(connectorsApi.listInstances).mockReturnValue(
      new Promise(() => undefined) as never,
    );
    rerender({ agentId: "expertB" });
    expect(result.current.connectorsReady).toBe(false);
  });

  it("keeps connectorsReady false when connector loading fails", async () => {
    vi.mocked(connectorsApi.listInstances).mockRejectedValue(
      new Error("offline"),
    );
    agentState.agents = [{ agent_id: "expertA", mcp_servers: ["c1"] }];

    const { result } = renderHook(() =>
      useChatComposerResources("expertA", null),
    );

    await waitFor(() => expect(connectorsApi.listInstances).toHaveBeenCalled());
    expect(result.current.connectorsReady).toBe(false);
  });

  it("keeps newly applied expert MCP defaults when a new chat promotes to a real thread", async () => {
    localStorage.setItem("octop:chat-connectors:expertA", JSON.stringify([]));
    agentState.agents = [{ agent_id: "expertA", mcp_servers: ["c1"] }];

    const { result, rerender } = renderHook(
      ({ threadId }: { threadId: string | null }) =>
        useChatComposerResources("expertA", threadId),
      { initialProps: { threadId: null as string | null } },
    );

    await waitFor(() => {
      expect(result.current.connectorsReady).toBe(true);
      expect(result.current.selectedConnectors).toEqual(["c1"]);
    });

    // First turn creates __pending__, then resolves to thr_new.
    rerender({ threadId: "__pending__" });
    rerender({ threadId: "thr_new" });

    await waitFor(() =>
      expect(result.current.selectedConnectors).toEqual(["c1"]),
    );

    // Navigating to an older thread still respects saved preference.
    rerender({ threadId: "thr_old" });
    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(result.current.selectedConnectors).toEqual([]));
  });
});
