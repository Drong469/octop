import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { QueuedChatItem } from "../hooks/useChatMessageQueue";
import ChatQueuedMessages from "./ChatQueuedMessages";

const items: QueuedChatItem[] = [
  { id: "q1", text: "第二条消息", createdAt: 1, modelRef: null },
];

describe("ChatQueuedMessages", () => {
  it("renders no interrupt action without a handler", () => {
    render(
      <ChatQueuedMessages
        items={items}
        onRemove={vi.fn()}
        onReclaim={vi.fn()}
      />,
    );

    expect(screen.queryByLabelText("chat.queue.interrupt")).toBeNull();
    expect(screen.getByLabelText("chat.queue.remove")).toBeTruthy();
  });

  it("interrupts the clicked item", () => {
    const onInterrupt = vi.fn();
    render(
      <ChatQueuedMessages
        items={items}
        onRemove={vi.fn()}
        onReclaim={vi.fn()}
        onInterrupt={onInterrupt}
      />,
    );

    fireEvent.click(screen.getByLabelText("chat.queue.interrupt"));
    expect(onInterrupt).toHaveBeenCalledWith("q1");
  });
});
