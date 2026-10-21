import { describe, expect, it } from "vitest";
import type { UsageBucket } from "./api";
import {
  OTHER_SERIES_LABEL,
  buildSingleModelSeries,
  buildTrendSeries,
  daysFromWindow,
  listModelOptions,
} from "./trendData";

function bucket(
  key: string,
  model: string,
  total: number,
  extra: Partial<UsageBucket> = {},
): UsageBucket {
  return {
    key,
    label: key,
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
    ...extra,
  };
}

describe("buildTrendSeries", () => {
  it("keeps a continuous date axis and zero-fills days without usage", () => {
    const days = ["2026-10-01", "2026-10-02", "2026-10-03"];
    const series = buildTrendSeries(
      [bucket("2026-10-01", "m-a", 100), bucket("2026-10-03", "m-a", 40)],
      days,
    );

    expect(series.points.map((p) => p.day)).toEqual(days);
    expect(series.points.map((p) => p.total)).toEqual([100, 0, 40]);
  });

  it("keeps the top three models and folds the rest into one bucket", () => {
    const series = buildTrendSeries(
      [
        bucket("2026-10-01", "m-a", 500),
        bucket("2026-10-01", "m-b", 300),
        bucket("2026-10-01", "m-c", 100),
        bucket("2026-10-01", "m-d", 60),
        bucket("2026-10-01", "m-e", 40),
      ],
      ["2026-10-01"],
    );

    expect(series.models).toEqual(["m-a", "m-b", "m-c", OTHER_SERIES_LABEL]);
    expect(series.points[0]["m-a"]).toBe(500);
    expect(series.points[0][OTHER_SERIES_LABEL]).toBe(100);
    expect(series.points[0].total).toBe(1000);
  });
});

describe("daysFromWindow", () => {
  it("expands an explicit range into every day", () => {
    expect(daysFromWindow("range:2026-10-01:2026-10-04", [])).toEqual([
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
    ]);
  });

  it("expands a month window and a single day", () => {
    expect(daysFromWindow("month:2026-02", [])).toHaveLength(28);
    expect(daysFromWindow("day:2026-10-05", [])).toEqual(["2026-10-05"]);
  });

  it("falls back to the days present in the payload", () => {
    expect(
      daysFromWindow("last_30d", ["2026-10-03", "2026-10-01", "2026-10-03"]),
    ).toEqual(["2026-10-01", "2026-10-03"]);
  });
});

describe("buildTrendSeries (calls metric)", () => {
  it("counts model calls instead of tokens when asked", () => {
    const series = buildTrendSeries(
      [
        { ...bucket("2026-10-01", "m-a", 100), model_calls: 3 },
        { ...bucket("2026-10-01", "m-b", 900), model_calls: 1 },
      ],
      ["2026-10-01"],
      3,
      "calls",
    );

    expect(series.points[0]["m-b"]).toBe(1);
    expect(series.points[0]["m-a"]).toBe(3);
    expect(series.points[0].total).toBe(4);
  });
});

describe("buildSingleModelSeries", () => {
  it("splits one model into cached, uncached and output segments", () => {
    const series = buildSingleModelSeries(
      [
        bucket("2026-10-01", "m-a", 100, {
          cache_read_tokens: 60,
          uncached_input_tokens: 30,
          output_tokens: 10,
        }),
        bucket("2026-10-02", "m-a", 50, {
          cache_read_tokens: 50,
          uncached_input_tokens: 0,
          output_tokens: 0,
        }),
        bucket("2026-10-02", "m-b", 999),
      ],
      ["2026-10-01", "2026-10-02", "2026-10-03"],
      "m-a",
    );

    expect(series.points.map((p) => p.day)).toEqual([
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
    ]);
    expect(
      series.points.map((p) => [p.cache_read, p.uncached_input, p.output]),
    ).toEqual([
      [60, 30, 10],
      [50, 0, 0],
      [0, 0, 0],
    ]);
    expect(series.points.map((p) => p.total)).toEqual([100, 50, 0]);
  });

  it("lists models that actually have usage, most expensive first", () => {
    const models = listModelOptions([
      bucket("2026-10-01", "m-a", 100),
      bucket("2026-10-01", "m-b", 400),
      bucket("2026-10-02", "m-a", 150),
    ]);

    expect(models).toEqual(["m-b", "m-a"]);
  });
});
