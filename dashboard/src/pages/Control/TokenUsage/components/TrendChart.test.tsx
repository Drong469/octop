import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { UsageBucket } from "../api";
import TrendChart from "./TrendChart";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

// recharts needs real layout measurements, which jsdom does not provide.
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="chart-frame">{children}</div>
  ),
  ComposedChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="chart">{children}</div>
  ),
  Bar: () => null,
  Area: () => null,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Legend: () => null,
  Cell: () => null,
}));

const getComputedStyle = window.getComputedStyle;

beforeAll(() => {
  vi.spyOn(window, "getComputedStyle").mockImplementation((element) =>
    getComputedStyle(element),
  );
});

function bucket(day: string, model: string, total: number): UsageBucket {
  return {
    key: day,
    label: day,
    model,
    input_tokens: total,
    uncached_input_tokens: total,
    cache_read_tokens: 0,
    cache_write_tokens: 0,
    output_tokens: 0,
    reasoning_tokens: 0,
    total_tokens: total,
    model_calls: 1,
    turns: 1,
  };
}

const DAYS = ["2026-10-01", "2026-10-02"];
const BUCKETS = [
  bucket("2026-10-01", "m-a", 100),
  bucket("2026-10-01", "m-b", 400),
  bucket("2026-10-02", "m-b", 50),
];

describe("TrendChart", () => {
  it("opens on the total view and switches to a single model", async () => {
    render(<TrendChart buckets={BUCKETS} days={DAYS} />);
    const root = screen.getByTestId("usage-trend");
    expect(root.dataset.view).toBe("total");

    await userEvent.click(screen.getByText("tokenUsage.trendSingleModel"));

    expect(screen.getByTestId("usage-trend").dataset.view).toBe("single");
    // Default selection is the model with the most usage.
    expect(screen.getByTestId("usage-trend").dataset.model).toBe("m-b");
  });

  it("renders an empty state when the window has no usage", () => {
    render(<TrendChart buckets={[]} days={DAYS} />);
    expect(screen.getByText("tokenUsage.noRecordsInRange")).toBeTruthy();
  });
});
