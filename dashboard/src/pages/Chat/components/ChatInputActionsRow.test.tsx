import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { ResolvedModel } from "../../../api/types";
import ChatInputActionsRow from "./ChatInputActionsRow";

// `isSttAvailable()` runs at module load, so the browser APIs it probes must
// exist before this module graph is imported.
vi.hoisted(() => {
  vi.stubGlobal("MediaRecorder", class {});
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia: () => Promise.resolve() },
    configurable: true,
  });
  return true;
});

vi.mock("./ContextWindowRing", () => ({
  default: () => null,
}));

const models: ResolvedModel[] = [
  {
    provider_id: 1,
    provider_name: "Provider",
    provider_kind: "openai",
    model: "compact-model",
    name: "Compact Model",
    context_window: 128_000,
  },
];

const baseProps = {
  isMobile: false,
  isStreaming: false,
  canSend: false,
  text: "",
  uploading: false,
  recording: false,
  transcribing: false,
  availableModels: models,
  onModelChange: vi.fn(),
  onConversationModeChange: vi.fn(),
  onHitlPolicyChange: vi.fn(),
  onFileSelect: vi.fn(),
  onFolderSelect: vi.fn(),
  onToggleVoice: vi.fn(),
  onCancel: vi.fn(),
  onSubmit: vi.fn(),
};

describe("ChatInputActionsRow plus menu", () => {
  it("keeps only the plus button and approval on the toolbar", () => {
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("composer-plus")).toBeInTheDocument();
    expect(screen.getByTestId("hitl-policy-picker")).toBeInTheDocument();
    // 快捷指令改由「/」唤出，上传并入「+」菜单，润色入口隐藏。
    expect(screen.queryByLabelText("快捷指令")).toBeNull();
    expect(screen.queryByLabelText("Upload")).toBeNull();
    expect(document.querySelector("svg.lucide-wand-2")).toBeNull();
    // 新建会话只在侧边栏「对话」，工具条不再有重复入口。
    expect(document.querySelector("svg.lucide-message-square-plus")).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Folder" })).toBeNull();
    expect(
      screen.queryByTestId("conversation-mode-picker"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("conversation-mode-hint"),
    ).not.toBeInTheDocument();
  });

  it("starts a folder upload from the plus menu", async () => {
    const onFolderSelect = vi.fn();
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} onFolderSelect={onFolderSelect} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("composer-plus"));
    fireEvent.click(await screen.findByText("Folder"));
    expect(onFolderSelect).toHaveBeenCalledTimes(1);
  });

  it("starts a file upload from the same menu", async () => {
    const onFileSelect = vi.fn();
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} onFileSelect={onFileSelect} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("composer-plus"));
    fireEvent.click(await screen.findByText("Files"));
    expect(onFileSelect).toHaveBeenCalledTimes(1);
  });

  it("shows the selected model short name on the trigger", () => {
    // jsdom 没有布局，量到的行宽是 0 会落进紧凑态；这里固定一个桌面宽度。
    const rect = {
      width: 800,
      height: 40,
      top: 0,
      left: 0,
      bottom: 40,
      right: 800,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue(rect);

    render(
      <MemoryRouter>
        <ChatInputActionsRow
          {...baseProps}
          selectedModel="Provider/compact-model"
        />
      </MemoryRouter>,
    );

    const trigger = screen.getByLabelText("chat.selectModel");
    expect(trigger).toHaveTextContent("Compact Model");
    expect(trigger.querySelector("svg.lucide-chevron-down")).not.toBeNull();
    rectSpy.mockRestore();
  });

  it("shows a non-interactive Ask/Plan reminder in the toolbar gap", () => {
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} conversationMode="plan" />
      </MemoryRouter>,
    );

    const hint = screen.getByTestId("conversation-mode-hint");
    // 只显示模式名，不再带「只写计划」这类解释。
    expect(hint).toHaveTextContent("chat.conversationMode.plan");
    expect(hint).not.toHaveTextContent("chat.conversationMode.planReminder");
    expect(hint.parentElement?.className).not.toMatch(/actionsRowCompact/);
    expect(
      screen.queryByTestId("conversation-mode-picker"),
    ).not.toBeInTheDocument();
  });

  it("keeps the Ask/Plan reminder on mobile without a toolbar button", () => {
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} isMobile conversationMode="ask" />
      </MemoryRouter>,
    );

    const hint = screen.getByTestId("conversation-mode-hint");
    expect(hint).toHaveTextContent("chat.conversationMode.ask");
    expect(hint.parentElement?.className).toMatch(/actionsRowCompact/);
    expect(
      screen.queryByTestId("conversation-mode-picker"),
    ).not.toBeInTheDocument();
  });

  it("hides the approval picker when HITL policy cannot be changed", () => {
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} onHitlPolicyChange={undefined} />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId("hitl-policy-picker")).not.toBeInTheDocument();
    expect(screen.getByTestId("composer-plus")).toBeInTheDocument();
  });

  it("opens the model picker from the toolbar button", async () => {
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} />
      </MemoryRouter>,
    );

    // 007 follow-up: the model picker moved out of the plus menu to its own
    // toolbar button (replacing the mic, which moved into the plus menu).
    fireEvent.click(screen.getByLabelText("chat.selectModel"));

    await waitFor(() => {
      expect(document.querySelector(".ant-popover")).toBeInTheDocument();
    });
    expect(
      await screen.findByPlaceholderText("Search models"),
    ).toBeInTheDocument();
    expect(screen.getByText("Provider / Compact Model")).toBeInTheDocument();
    expect(document.querySelector(".ant-drawer-content")).toBeNull();
  });

  it("filters models from the toolbar picker search box", async () => {
    const extraModels: ResolvedModel[] = [
      ...models,
      {
        provider_id: 2,
        provider_name: "Other",
        provider_kind: "openai",
        model: "other-model",
        name: "Other Model",
        context_window: 128_000,
      },
    ];
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} availableModels={extraModels} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByLabelText("chat.selectModel"));
    expect(
      await screen.findByText("Provider / Compact Model"),
    ).toBeInTheDocument();
    expect(screen.getByText("Other / Other Model")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("Search models"), {
      target: { value: "compact" },
    });
    expect(screen.getByText("Provider / Compact Model")).toBeInTheDocument();
    expect(screen.queryByText("Other / Other Model")).not.toBeInTheDocument();
  });

  it("exposes dictation inside the plus menu flyout", async () => {
    render(
      <MemoryRouter>
        <ChatInputActionsRow {...baseProps} />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("composer-plus"));
    await waitFor(() => {
      expect(document.querySelector(".ant-popover")).toBeInTheDocument();
    });
    expect(screen.getByText("voice.startRecording")).toBeInTheDocument();
    expect(screen.queryByTestId("composer-plus-panel")).not.toBeInTheDocument();
  });

  it("shows a search box in the skill picker", async () => {
    render(
      <MemoryRouter>
        <ChatInputActionsRow
          {...baseProps}
          availableSkills={[
            {
              slug: "demo",
              name: "Demo skill",
              description: "A demo skill",
              enabled: true,
              kind: "builtin",
            },
          ]}
          onInsertSkillCommand={vi.fn()}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("composer-plus"));
    fireEvent.click(await screen.findByText("chat.skillPicker"));
    expect(
      await screen.findByPlaceholderText("Search skills"),
    ).toBeInTheDocument();
  });
});

async function renderRow(overrides: Record<string, unknown> = {}) {
  const handlers = {
    onVoiceStart: vi.fn(),
    onVoiceStop: vi.fn(),
    onToggleVoice: vi.fn(),
  };
  const view = render(
    <MemoryRouter>
      <ChatInputActionsRow
        isMobile={false}
        isStreaming={false}
        canSend={false}
        text=""
        uploading={false}
        recording={false}
        transcribing={false}
        onFileSelect={vi.fn()}
        onCancel={vi.fn()}
        onSubmit={vi.fn()}
        {...handlers}
        {...overrides}
      />
    </MemoryRouter>,
  );
  // 007 follow-up: dictation lives inside the plus menu now.
  fireEvent.click(view.getByTestId("composer-plus"));
  const mic = (await waitFor(() => {
    const el = document
      .querySelector("svg.lucide-mic")
      ?.closest("button") as HTMLButtonElement | null;
    if (!el) throw new Error("mic not found");
    return el;
  })) as HTMLButtonElement;
  return { ...view, ...handlers, mic };
}

describe("ChatInputActionsRow voice entry (plus menu)", () => {
  it("toggles the recorder with click-to-toggle when realtime STT is off", async () => {
    const { mic, onToggleVoice, onVoiceStart } = await renderRow();

    fireEvent.click(mic);
    expect(onToggleVoice).toHaveBeenCalledTimes(1);
    expect(onVoiceStart).not.toHaveBeenCalled();
  });

  it("starts and stops dictation from the menu in hold-to-talk mode", async () => {
    const { onVoiceStart, onVoiceStop, onToggleVoice } = await renderRow({
      voiceHoldToTalk: true,
    });

    const micBtn = document
      .querySelector("svg.lucide-mic")
      ?.closest("button") as HTMLButtonElement;
    fireEvent.click(micBtn);
    expect(onVoiceStart).toHaveBeenCalledTimes(1);
    expect(onVoiceStop).not.toHaveBeenCalled();
    expect(onToggleVoice).not.toHaveBeenCalled();
  });

  it("stays available while a reply is still streaming", async () => {
    const { mic } = await renderRow({
      voiceHoldToTalk: true,
      isStreaming: true,
    });

    expect(mic).not.toBeDisabled();
  });
});
