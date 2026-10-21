import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import {
  clampRange,
  defaultCurrentMonthRange,
  rangeToWindowKey,
  withinMaxRange,
} from "./api";

describe("defaultCurrentMonthRange", () => {
  it("covers the whole current month, not a trailing 30-day window", () => {
    const [start, end] = defaultCurrentMonthRange();
    expect(start.format("YYYY-MM-DD")).toBe(start.startOf("month").format("YYYY-MM-DD"));
    expect(Number(start.format("D"))).toBe(1);
    expect(end.format("YYYY-MM-DD")).toBe(end.endOf("month").format("YYYY-MM-DD"));

    // Same month, and the window key spans 1st → last day.
    expect(start.format("YYYY-MM")).toBe(end.format("YYYY-MM"));
    const key = rangeToWindowKey([start, end]);
    expect(key).toBe(
      `range:${start.format("YYYY-MM")}-01:${end.format("YYYY-MM")}-${end.format("DD")}`,
    );
  });
});

describe("range cap", () => {
  it("accepts a full calendar month and rejects one day more", () => {
    expect(
      withinMaxRange([dayjs("2026-10-01"), dayjs("2026-10-31")]),
    ).toBe(true);
    expect(
      withinMaxRange([dayjs("2026-10-01"), dayjs("2026-11-01")]),
    ).toBe(false);
  });

  it("clamps an over-long range to 31 days from the start", () => {
    const [start, end] = clampRange([
      dayjs("2026-09-15"),
      dayjs("2026-11-20"),
    ]);
    expect(start.format("YYYY-MM-DD")).toBe("2026-09-15");
    expect(end.format("YYYY-MM-DD")).toBe("2026-10-15");
    expect(withinMaxRange([start, end])).toBe(true);
  });
});
