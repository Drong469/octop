import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { defaultBindings } from "../../../shortcuts/actions";
import { isShortcutRecording } from "../../../shortcuts/recording";
import ShortcutList from "./ShortcutList";

function renderList(
  overrides: Partial<Parameters<typeof ShortcutList>[0]> = {},
) {
  return render(
    <ShortcutList
      bindings={defaultBindings()}
      onReset={() => {}}
      onClear={() => {}}
      onCommit={() => {}}
      resetDisabled
      {...overrides}
    />,
  );
}

function rowFor(actionId: string): HTMLElement {
  const row = screen
    .getAllByTestId("shortcut-row")
    .find((item) => item.getAttribute("data-action") === actionId);
  if (!row) throw new Error(`row not found: ${actionId}`);
  return row;
}

describe("ShortcutList", () => {
  it("renders one row per action and marks the read-only ones", () => {
    renderList();

    const rows = screen.getAllByTestId("shortcut-row");
    expect(rows).toHaveLength(9);
    expect(
      rows.filter((row) => row.getAttribute("data-readonly") === "true"),
    ).toHaveLength(2);
  });

  it("keeps reset disabled until the parent reports a change", () => {
    const onReset = vi.fn();
    const { rerender } = renderList({ onReset });

    expect(
      screen.getByRole("button", { name: "shortcutsPage.reset" }),
    ).toBeDisabled();

    rerender(
      <ShortcutList
        bindings={defaultBindings()}
        onReset={onReset}
        onClear={() => {}}
        onCommit={() => {}}
        resetDisabled={false}
      />,
    );
    expect(
      screen.getByRole("button", { name: "shortcutsPage.reset" }),
    ).toBeEnabled();
  });

  it("shows the column headers and a row counter", () => {
    renderList();

    expect(screen.getAllByTestId("shortcut-column")).toHaveLength(3);
    // The literal count lives in the translation template, which the test i18n
    // mock does not interpolate; row count is asserted above instead.
    expect(screen.getByTestId("shortcut-count")).toBeInTheDocument();
  });

  it("offers a clear action only on bound, editable rows", () => {
    const onClear = vi.fn();
    renderList({ onClear });

    const clearButtons = screen.getAllByRole("button", {
      name: "shortcutsPage.clear",
    });
    // Seven editable actions are bound by default; the two read-only rows have
    // no clear action at all.
    expect(clearButtons).toHaveLength(7);

    fireEvent.click(clearButtons[0]);
    expect(onClear).toHaveBeenCalledWith("open-settings");
  });

  it("shows a dash instead of controls on read-only rows", () => {
    renderList();

    const readOnly = rowFor("send-message");
    expect(readOnly).toHaveTextContent("—");
    expect(readOnly.querySelector("button")).toBeNull();
  });
});

describe("recording session hygiene", () => {
  it("disables the other rows while a capture is running", () => {
    renderList();

    fireEvent.click(rowFor("new-chat").querySelector("button[data-recorder]")!);

    const other = rowFor("toggle-sidebar").querySelector(
      "button[data-recorder]",
    );
    expect(other).toBeDisabled();
  });

  it("marks the capture field when the combination is rejected", () => {
    const onCommit = vi.fn();
    renderList({ onCommit });

    fireEvent.click(rowFor("new-chat").querySelector("button[data-recorder]")!);
    const input = screen.getByTestId("shortcut-recorder");
    fireEvent.keyDown(input, { key: "n" });

    expect(input.className).toMatch(/invalid/i);
  });

  it("clears a stale error on the next key press", () => {
    renderList();

    fireEvent.click(
      rowFor("toggle-sidebar").querySelector("button[data-recorder]")!,
    );
    const input = screen.getByTestId("shortcut-recorder");
    fireEvent.keyDown(input, { key: "n", ctrlKey: true });
    expect(screen.getByTestId("shortcut-error")).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "Control", ctrlKey: true });
    expect(screen.queryByTestId("shortcut-error")).toBeNull();
  });

  it("releases the global capture flag when the page unmounts mid-capture", () => {
    const { unmount } = renderList();

    fireEvent.click(rowFor("new-chat").querySelector("button[data-recorder]")!);
    expect(isShortcutRecording()).toBe(true);

    unmount();
    expect(isShortcutRecording()).toBe(false);
  });
});

describe("reset confirmation", () => {
  it("asks first and only resets after confirming", () => {
    const onReset = vi.fn();
    renderList({ onReset, resetDisabled: false });

    fireEvent.click(
      screen.getByRole("button", { name: "shortcutsPage.reset" }),
    );
    expect(onReset).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: "shortcutsPage.resetConfirmOk" }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "shortcutsPage.resetConfirmOk" }),
    );
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it("leaves the map alone when the dialog is dismissed", () => {
    const onReset = vi.fn();
    renderList({ onReset, resetDisabled: false });

    fireEvent.click(
      screen.getByRole("button", { name: "shortcutsPage.reset" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "shortcutsPage.resetConfirmCancel" }),
    );

    expect(onReset).not.toHaveBeenCalled();
  });
});

describe("recording", () => {
  it("captures a valid combination and commits it", () => {
    const onCommit = vi.fn();
    renderList({ onCommit });

    fireEvent.click(rowFor("new-chat").querySelector("button[data-recorder]")!);
    const input = screen.getByTestId("shortcut-recorder");

    fireEvent.keyDown(input, { key: "n", ctrlKey: true, shiftKey: true });

    expect(onCommit).toHaveBeenCalledWith("new-chat", "Ctrl+Shift+N");
    expect(screen.queryByTestId("shortcut-recorder")).toBeNull();
  });

  it("cancels on Escape without writing", () => {
    const onCommit = vi.fn();
    renderList({ onCommit });

    fireEvent.click(rowFor("new-chat").querySelector("button[data-recorder]")!);
    const input = screen.getByTestId("shortcut-recorder");
    fireEvent.keyDown(input, { key: "Escape" });

    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.queryByTestId("shortcut-recorder")).toBeNull();
  });

  it("clears the binding on Ctrl+Backspace", () => {
    const onClear = vi.fn();
    renderList({ onClear });

    fireEvent.click(rowFor("new-chat").querySelector("button[data-recorder]")!);
    const input = screen.getByTestId("shortcut-recorder");
    fireEvent.keyDown(input, { key: "Backspace", ctrlKey: true });

    expect(onClear).toHaveBeenCalledWith("new-chat");
    expect(onClear).not.toHaveBeenCalledWith("open-settings");
  });

  it("rejects a combination without a modifier", () => {
    const onCommit = vi.fn();
    renderList({ onCommit });

    fireEvent.click(rowFor("new-chat").querySelector("button[data-recorder]")!);
    const input = screen.getByTestId("shortcut-recorder");
    fireEvent.keyDown(input, { key: "n" });

    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByTestId("shortcut-error")).toBeInTheDocument();
  });

  it("reports the action that already owns the combination", () => {
    const onCommit = vi.fn();
    renderList({ onCommit });

    fireEvent.click(
      rowFor("toggle-sidebar").querySelector("button[data-recorder]")!,
    );
    const input = screen.getByTestId("shortcut-recorder");
    fireEvent.keyDown(input, { key: "n", ctrlKey: true });

    expect(onCommit).not.toHaveBeenCalled();
    expect(screen.getByTestId("shortcut-error")).toBeInTheDocument();
  });
});
