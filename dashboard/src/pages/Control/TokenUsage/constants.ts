/**
 * Shared chart constants and formatters for the Token Usage page.
 *
 * Kept in its own module so the page and its extracted chart components agree
 * on palette, tick formatting and plot insets.
 */

export const CHART_COLORS = [
  "#4f6ef7",
  "#a06ef7",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#64748b",
  "#8b5cf6",
];

export const IO_COLORS = {
  input: "#4f6ef7",
  output: "#a06ef7",
};

/**
 * Soft palette for stacked trend bars. Saturated brand colors read as "alarm"
 * at 9–14px widths; pastel tints keep the chart calm and let the shape carry
 * the message (reference dashboard uses the same trick).
 */
export const TREND_PALETTE = [
  "#a5b4fc",
  "#c4b5fd",
  "#86efac",
  "#fdba74",
  "#fca5a5",
  "#a5f3fc",
];

/** Neutral envelope color for the total curve: visible, never a series color. */
export const TREND_TOTAL_STROKE = "#94a3b8";

export const CHART_TOOLTIP_STYLE = {
  background: "var(--fn-bg-elevated)",
  border: "1px solid var(--fn-border-secondary)",
  borderRadius: 6,
  fontSize: 12,
};

/** Shared axis / legend styling so ticks + legend never collide or clip. */
export const AXIS_TICK = { fontSize: 11, fill: "var(--fn-text-tertiary)" } as const;
export const AXIS_LINE = { stroke: "var(--fn-border-primary)" } as const;

/** Plot insets: leave room for X ticks (bottom) and optional top legend. */
export const BAR_MARGIN = { top: 12, right: 16, bottom: 8, left: 4 } as const;
export const BAR_MARGIN_WITH_LEGEND = {
  top: 32,
  right: 16,
  bottom: 8,
  left: 4,
} as const;

export const CHART_HEIGHT = {
  bar: 280,
  trend: 340,
} as const;

export function formatNumber(n: number): string {
  return n.toLocaleString();
}

/** Axis-friendly short form: 1.4万 / 12.3k / 980. */
export function formatCompact(n: number): string {
  if (!Number.isFinite(n)) return "";
  const abs = Math.abs(n);
  if (abs >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}亿`;
  if (abs >= 10_000) {
    const digits = abs >= 100_000 ? 0 : 1;
    return `${(n / 10_000).toFixed(digits)}万`;
  }
  if (abs >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function formatDayTick(label: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) return label.slice(5);
  return label;
}
