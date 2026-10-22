import { afterEach, describe, expect, it, vi } from "vitest";

import { shouldYield } from "./guards";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function rect(width: number, height: number): DOMRect {
  return {
    width,
    height,
    top: 0,
    left: 0,
    right: width,
    bottom: height,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect;
}

function createField(tag: "textarea" | "input"): HTMLElement {
  const element = document.createElement(tag);
  document.body.appendChild(element);
  return element;
}

describe("shouldYield", () => {
  it("hands Enter and Escape back to a focused text field, but not other keys", () => {
    const input = createField("textarea");

    expect(shouldYield({ key: "Enter", target: input })).toBe(true);
    expect(shouldYield({ key: "Escape", target: input })).toBe(true);
    expect(shouldYield({ key: "n", target: input })).toBe(false);
  });

  it("yields every key inside an embedded pane", () => {
    const pane = document.createElement("div");
    pane.setAttribute("data-shortcut-block", "");
    const button = document.createElement("button");
    pane.appendChild(button);
    document.body.appendChild(pane);

    expect(shouldYield({ key: "n", target: button })).toBe(true);
  });

  it("yields while a modal or drawer is on screen", () => {
    const wrap = document.createElement("div");
    wrap.className = "ant-modal-wrap";
    vi.spyOn(wrap, "getBoundingClientRect").mockReturnValue(rect(800, 600));
    document.body.appendChild(wrap);

    expect(shouldYield({ key: "n", target: document.body })).toBe(true);
  });

  it("stops yielding once the overlay is gone from the layout", () => {
    const wrap = document.createElement("div");
    wrap.className = "ant-modal-wrap";
    vi.spyOn(wrap, "getBoundingClientRect").mockReturnValue(rect(0, 0));
    document.body.appendChild(wrap);

    expect(shouldYield({ key: "n", target: document.body })).toBe(false);
  });

  it("only hands over the bare Escape, so Ctrl+Escape can still reach an action", () => {
    const input = createField("textarea");

    expect(shouldYield({ key: "Escape", target: input })).toBe(true);
    expect(shouldYield({ key: "Escape", ctrlKey: true, target: input })).toBe(
      false,
    );
  });

  it("treats a contenteditable region the same as a text field", () => {
    const editor = document.createElement("div");
    editor.setAttribute("contenteditable", "true");
    document.body.appendChild(editor);

    expect(shouldYield({ key: "Enter", target: editor })).toBe(true);
  });

  it("survives an event that has no target", () => {
    expect(shouldYield({ key: "n", target: null })).toBe(false);
  });

  it("yields while a popover or dropdown is open", () => {
    const popover = document.createElement("div");
    popover.className = "ant-popover";
    vi.spyOn(popover, "getBoundingClientRect").mockReturnValue(rect(200, 80));
    document.body.appendChild(popover);

    expect(shouldYield({ key: "n", target: document.body })).toBe(true);
  });

  it("ignores a tooltip, which follows the pointer and must not mute keys", () => {
    const tooltip = document.createElement("div");
    tooltip.className = "ant-tooltip";
    vi.spyOn(tooltip, "getBoundingClientRect").mockReturnValue(rect(120, 30));
    document.body.appendChild(tooltip);

    expect(shouldYield({ key: "n", target: document.body })).toBe(false);
  });
});
