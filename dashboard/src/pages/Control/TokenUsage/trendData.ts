/**
 * Pure data shaping for the Token Usage trend chart.
 *
 * The backend returns a cross-tab (day × model); the chart needs a continuous
 * date axis plus one column per displayed series, so all of that happens here
 * and is unit-tested independently of recharts.
 */

import dayjs from "dayjs";
import type { UsageBucket } from "./api";

export const OTHER_SERIES_LABEL = "其他";
const UNKNOWN_MODEL = "(unknown)";

/**
 * Complete, ascending day list for the selected window.
 *
 * ``range:`` / ``month:`` / ``day:`` are expanded locally so days without usage
 * still get a slot on the axis; the relative windows ("last_30d" …) cannot be
 * expanded without the server timezone, so they fall back to the days present.
 */
export function daysFromWindow(
  windowKey: string,
  bucketDays: string[],
): string[] {
  const range = /^range:(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2})$/.exec(windowKey);
  if (range) {
    const start = dayjs(range[1]);
    const end = dayjs(range[2]);
    const days: string[] = [];
    for (
      let cursor = start;
      !cursor.isAfter(end, "day");
      cursor = cursor.add(1, "day")
    ) {
      days.push(cursor.format("YYYY-MM-DD"));
    }
    return days;
  }

  const month = /^month:(\d{4}-\d{2})$/.exec(windowKey);
  if (month) {
    const start = dayjs(`${month[1]}-01`);
    const total = start.daysInMonth();
    return Array.from({ length: total }, (_, index) =>
      start.add(index, "day").format("YYYY-MM-DD"),
    );
  }

  const day = /^day:(\d{4}-\d{2}-\d{2})$/.exec(windowKey);
  if (day) {
    return [day[1]];
  }

  return [...new Set(bucketDays)].sort();
}

export interface TrendPoint {
  day: string;
  total: number;
  [series: string]: string | number;
}

export interface TrendSeries {
  /** Series keys in draw order (models first, then the aggregated bucket). */
  models: string[];
  points: TrendPoint[];
}

export interface ModelTrendPoint {
  day: string;
  total: number;
  cache_read: number;
  uncached_input: number;
  output: number;
}

export interface SingleModelSeries {
  points: ModelTrendPoint[];
}

/** Models that actually have usage in the window, most expensive first. */
export function listModelOptions(buckets: UsageBucket[]): string[] {
  const totals = new Map<string, number>();
  for (const bucket of buckets) {
    const model = bucket.model || UNKNOWN_MODEL;
    totals.set(model, (totals.get(model) ?? 0) + bucket.total_tokens);
  }
  return [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([model]) => model);
}

export function buildSingleModelSeries(
  buckets: UsageBucket[],
  days: string[],
  model: string,
): SingleModelSeries {
  const byDay = new Map<string, Omit<ModelTrendPoint, "day">>();
  for (const bucket of buckets) {
    if ((bucket.model || UNKNOWN_MODEL) !== model) continue;
    const cell = byDay.get(bucket.key) ?? {
      total: 0,
      cache_read: 0,
      uncached_input: 0,
      output: 0,
    };
    cell.total += bucket.total_tokens;
    cell.cache_read += bucket.cache_read_tokens;
    cell.uncached_input += bucket.uncached_input_tokens;
    cell.output += bucket.output_tokens;
    byDay.set(bucket.key, cell);
  }

  return {
    points: days.map((day) => ({
      day,
      ...(byDay.get(day) ?? {
        total: 0,
        cache_read: 0,
        uncached_input: 0,
        output: 0,
      }),
    })),
  };
}

/** What the trend chart counts. Both come from the same cross-tab payload. */
export type TrendMetric = "tokens" | "calls";

function metricOf(bucket: UsageBucket, metric: TrendMetric): number {
  return metric === "calls" ? bucket.model_calls : bucket.total_tokens;
}

export function buildTrendSeries(
  buckets: UsageBucket[],
  days: string[],
  topN = 3,
  metric: TrendMetric = "tokens",
): TrendSeries {
  const totalsByModel = new Map<string, number>();
  const byDayModel = new Map<string, number>();
  const totalsByDay = new Map<string, number>();

  for (const bucket of buckets) {
    const model = bucket.model || UNKNOWN_MODEL;
    const value = metricOf(bucket, metric);
    const cellKey = `${bucket.key}|${model}`;
    byDayModel.set(cellKey, (byDayModel.get(cellKey) ?? 0) + value);
    totalsByModel.set(model, (totalsByModel.get(model) ?? 0) + value);
    totalsByDay.set(bucket.key, (totalsByDay.get(bucket.key) ?? 0) + value);
  }

  const ranked = [...totalsByModel.entries()].sort((a, b) => b[1] - a[1]);
  const topModels = ranked.slice(0, topN).map(([model]) => model);
  const foldedModels = ranked.slice(topN).map(([model]) => model);
  const models =
    foldedModels.length > 0
      ? [...topModels, OTHER_SERIES_LABEL]
      : [...topModels];

  const points = days.map((day) => {
    const point: TrendPoint = {
      day,
      total: totalsByDay.get(day) ?? 0,
    };
    for (const model of topModels) {
      point[model] = byDayModel.get(`${day}|${model}`) ?? 0;
    }
    if (foldedModels.length > 0) {
      point[OTHER_SERIES_LABEL] = foldedModels.reduce(
        (sum, model) => sum + (byDayModel.get(`${day}|${model}`) ?? 0),
        0,
      );
    }
    return point;
  });

  return { models, points };
}
