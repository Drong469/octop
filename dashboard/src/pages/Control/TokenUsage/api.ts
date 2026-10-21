/**
 * Network + window-key helpers for the Token Usage page.
 *
 * Extracted from ``index.tsx`` so the page component stays about rendering and
 * the trend chart can share the same request shapes.
 */

import dayjs, { type Dayjs } from "dayjs";
import { request } from "../../../api/request";

export interface UsageUserOption {
  id: number;
  username: string;
  display_name: string | null;
}

export interface UsageBucket {
  key: string;
  label: string;
  /** Present only for the ``by_day_model`` cross-tab. */
  model?: string;
  input_tokens: number;
  uncached_input_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
  model_calls: number;
  turns: number;
}

export interface UsageSummary {
  window: string;
  granularity: string;
  range_start: number;
  range_end: number;
  input_tokens: number;
  uncached_input_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  output_tokens: number;
  reasoning_tokens: number;
  total_tokens: number;
  model_calls: number;
  cache_hit_percent: number;
  turns: number;
  avg_per_turn: number;
  buckets: UsageBucket[];
}

export type UsageGranularity =
  | "total"
  | "by_day"
  | "by_agent"
  | "by_model"
  | "by_day_model";

export function rangeToWindowKey(range: [Dayjs, Dayjs] | null): string {
  if (range === null) return "all";
  const [start, end] = range;
  return `range:${start.format("YYYY-MM-DD")}:${end.format("YYYY-MM-DD")}`;
}

/**
 * Default window = the whole current month (1st → last day), matching how the
 * product talks about "按月": a calendar month, not a trailing 30-day window.
 */
export function defaultCurrentMonthRange(): [Dayjs, Dayjs] {
  const now = dayjs();
  return [now.startOf("month"), now.endOf("month")];
}

/** Longest selectable window: 31 days (a full calendar month). */
export const MAX_RANGE_DAYS = 31;

/** Inclusive day count — 10-01..10-31 is 31 days, not 30. */
export function rangeDayCount([start, end]: [Dayjs, Dayjs]): number {
  return end.startOf("day").diff(start.startOf("day"), "day") + 1;
}

export function withinMaxRange(range: [Dayjs, Dayjs]): boolean {
  return rangeDayCount(range) <= MAX_RANGE_DAYS;
}

/** Pull the end date back so the window fits the cap, keeping the start. */
export function clampRange([start, end]: [Dayjs, Dayjs]): [Dayjs, Dayjs] {
  if (withinMaxRange([start, end])) return [start, end];
  return [start, start.add(MAX_RANGE_DAYS - 1, "day").endOf("day")];
}

/** Admin sees every user unless a single one is picked; users see themselves. */
export function fetchSummary(
  windowKey: string,
  granularity: UsageGranularity,
  agentFilter: string | "all",
  userFilter: number | "all" | null,
): Promise<UsageSummary> {
  const params = new URLSearchParams({ window: windowKey, granularity });
  if (agentFilter !== "all") {
    params.set("agent_id", agentFilter);
  }
  if (userFilter === "all") {
    return request<UsageSummary>(`/admin/usage/summary?${params}`);
  }
  if (typeof userFilter === "number") {
    params.set("user_id", String(userFilter));
    return request<UsageSummary>(`/admin/usage/summary?${params}`);
  }
  return request<UsageSummary>(`/usage/summary?${params}`);
}

export function usageExportPath(
  windowKey: string,
  agentFilter: string | "all",
  userFilter: number | "all" | null,
): string {
  const params = new URLSearchParams({ window: windowKey });
  if (agentFilter !== "all") {
    params.set("agent_id", agentFilter);
  }
  if (userFilter === "all") {
    return `/admin/usage/export.xlsx?${params}`;
  }
  if (typeof userFilter === "number") {
    params.set("user_id", String(userFilter));
    return `/admin/usage/export.xlsx?${params}`;
  }
  return `/usage/export.xlsx?${params}`;
}

/** ``{title}_{YYYY-MM-DD-YYYY-MM-DD}.xlsx`` — strip ``range:`` / ``day:`` kind tags. */
export function usageExportFilename(prefix: string, windowKey: string): string {
  const rangeMatch = /^range:(\d{4}-\d{2}-\d{2}):(\d{4}-\d{2}-\d{2})$/.exec(
    windowKey,
  );
  if (rangeMatch) {
    return `${prefix}_${rangeMatch[1]}-${rangeMatch[2]}.xlsx`;
  }
  const dayMatch = /^day:(\d{4}-\d{2}-\d{2})$/.exec(windowKey);
  if (dayMatch) {
    return `${prefix}_${dayMatch[1]}.xlsx`;
  }
  const monthMatch = /^month:(\d{4}-\d{2})$/.exec(windowKey);
  if (monthMatch) {
    return `${prefix}_${monthMatch[1]}.xlsx`;
  }
  const period =
    windowKey.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_|_$/g, "") ||
    "usage";
  return `${prefix}_${period}.xlsx`;
}
