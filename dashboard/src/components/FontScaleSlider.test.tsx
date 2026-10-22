import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import FontScaleSlider from "./FontScaleSlider";

const labels = { small: "小", default: "默认", large: "大" };

describe("FontScaleSlider", () => {
  it("renders one label per edge plus the default position", () => {
    render(
      <FontScaleSlider
        value={1}
        steps={5}
        labels={labels}
        onChange={() => {}}
      />,
    );

    expect(screen.getByText("小")).toBeInTheDocument();
    expect(screen.getByText("默认")).toBeInTheDocument();
    expect(screen.getByText("大")).toBeInTheDocument();
  });

  it("reports the selected stop as a number", () => {
    const onChange = vi.fn();
    render(
      <FontScaleSlider
        value={1}
        steps={5}
        labels={labels}
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByRole("slider"), { target: { value: "4" } });

    expect(onChange).toHaveBeenCalledWith(4);
  });

  it("caps the range at the last stop", () => {
    render(
      <FontScaleSlider
        value={4}
        steps={5}
        labels={labels}
        onChange={() => {}}
      />,
    );

    expect(screen.getByRole("slider")).toHaveAttribute("max", "4");
  });
});
