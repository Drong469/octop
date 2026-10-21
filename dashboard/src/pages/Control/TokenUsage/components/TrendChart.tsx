/**
 * Token usage trend chart (plan/v0.1b 001 §7 / R4-2, R4-3).
 *
 * Two views over the same cross-tab payload:
 *  - total  : stacked bars per model (top 3 + 其他) with a total curve on top
 *  - single : one model, stacked by cache-read / uncached-input / output
 *
 * Visual language follows the reference dashboard: thin stacked bars, a soft
 * total area/curve, a horizontal legend on top and a crosshair tooltip that
 * lists every series for the hovered day.
 *
 * Data shaping lives in ``../trendData`` so it can be tested without recharts.
 */

import { useMemo, useState } from "react";
import { Card, Empty, Segmented, Select } from "antd";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTranslation } from "react-i18next";
import type { UsageBucket } from "../api";
import {
  AXIS_LINE,
  AXIS_TICK,
  CHART_HEIGHT,
  CHART_TOOLTIP_STYLE,
  TREND_PALETTE,
  TREND_TOTAL_STROKE,
  formatCompact,
  formatDayTick,
  formatNumber,
} from "../constants";
import {
  OTHER_SERIES_LABEL,
  buildSingleModelSeries,
  buildTrendSeries,
  listModelOptions,
  type TrendMetric,
} from "../trendData";
import styles from "../index.module.less";

type TrendView = "total" | "single";

// Segment colors come from the same palette, in the same order, as the
// per-model bars in the total view — so the Nth color always means "the Nth
// series" instead of two unrelated palettes on one screen.
const SINGLE_SEGMENTS = [
  {
    key: "cache_read",
    labelKey: "tokenUsage.trendCachedInput",
    index: 0,
  },
  {
    key: "uncached_input",
    labelKey: "tokenUsage.trendUncachedInput",
    index: 1,
  },
  { key: "output", labelKey: "tokenUsage.output", index: 2 },
] as const;

const OTHER_COLOR = "#94a3b8";

interface TrendChartProps {
  buckets: UsageBucket[];
  days: string[];
  height?: number;
  /** What to count: tokens (default) or model calls. */
  metric?: TrendMetric;
  title?: string;
  /** The single-model breakdown only makes sense for tokens. */
  allowSingleView?: boolean;
  /** Stretch to the parent's remaining height instead of a fixed height. */
  fill?: boolean;
}

interface TooltipRow {
  name?: string | number;
  value?: string | number;
  color?: string;
}

/** Day header + one line per series + a total line, mirroring the reference. */
function TrendTooltip({
  active,
  label,
  payload,
  totalLabel,
}: {
  active?: boolean;
  label?: string | number;
  payload?: TooltipRow[];
  totalLabel: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const rows = [...payload]
    .filter((row) => Number(row.value ?? 0) > 0)
    .sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0));
  if (rows.length === 0) return null;
  const total = rows.reduce((sum, row) => sum + Number(row.value ?? 0), 0);

  return (
    <div
      style={{
        ...CHART_TOOLTIP_STYLE,
        padding: "8px 10px",
        minWidth: 180,
        boxShadow: "0 6px 16px rgba(0,0,0,0.12)",
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 6 }}>{label}</div>
      {rows.map((row) => (
        <div
          key={String(row.name)}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            lineHeight: "18px",
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: row.color,
              flex: "0 0 auto",
            }}
          />
          <span style={{ flex: "1 1 auto", color: "var(--fn-text-secondary)" }}>
            {row.name}
          </span>
          <span style={{ fontVariantNumeric: "tabular-nums" }}>
            {formatNumber(Number(row.value ?? 0))}
          </span>
        </div>
      ))}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: 12,
          marginTop: 6,
          paddingTop: 6,
          borderTop: "1px solid var(--fn-border-secondary)",
          fontWeight: 600,
        }}
      >
        <span>{totalLabel}</span>
        <span style={{ fontVariantNumeric: "tabular-nums" }}>
          {formatNumber(total)}
        </span>
      </div>
    </div>
  );
}

export default function TrendChart({
  buckets,
  days,
  height = CHART_HEIGHT.trend,
  metric = "tokens",
  title,
  allowSingleView = true,
  fill = false,
}: TrendChartProps) {
  const { t } = useTranslation();
  const [view, setView] = useState<TrendView>("total");
  const [pickedModel, setPickedModel] = useState<string | null>(null);

  const modelOptions = useMemo(() => listModelOptions(buckets), [buckets]);
  const activeModel =
    pickedModel && modelOptions.includes(pickedModel)
      ? pickedModel
      : (modelOptions[0] ?? "");

  const totalSeries = useMemo(
    () => buildTrendSeries(buckets, days, 3, metric),
    [buckets, days, metric],
  );
  const singleSeries = useMemo(
    () => buildSingleModelSeries(buckets, days, activeModel),
    [buckets, days, activeModel],
  );

  const empty = buckets.length === 0;
  const effectiveView: TrendView = allowSingleView ? view : "total";
  // Both shapes are plain rows; recharts only needs a record per data point.
  const data = (
    effectiveView === "total" ? totalSeries.points : singleSeries.points
  ) as unknown as Array<Record<string, string | number>>;

  // One tick every other day keeps a 31-day month readable without crowding.
  const tickInterval = days.length > 14 ? 1 : 0;

  const colorForSeries = (key: string, index: number) =>
    key === OTHER_SERIES_LABEL
      ? OTHER_COLOR
      : TREND_PALETTE[index % TREND_PALETTE.length];

  const totalLabel = t("tokenUsage.trendTotalLine");

  return (
    <Card
      size="small"
      className={`${styles.chartCard} ${fill ? styles.trendFillCard : ""}`}
    >
      <div className={styles.trendHeader}>
        <span className={styles.trendTitle}>{title ?? ""}</span>
        <div className={styles.trendControls}>
          {allowSingleView ? (
            <Segmented<TrendView>
              value={view}
              onChange={setView}
              options={[
                { label: t("tokenUsage.trendTotal"), value: "total" },
                { label: t("tokenUsage.trendSingleModel"), value: "single" },
              ]}
            />
          ) : null}
          {allowSingleView && view === "single" ? (
            <div className={styles.trendModelPicker}>
              <Select
                size="small"
                value={activeModel}
                onChange={setPickedModel}
                options={modelOptions.map((model) => ({
                  label: model,
                  value: model,
                }))}
                popupMatchSelectWidth={false}
              />
            </div>
          ) : null}
        </div>
      </div>

      <div
        data-testid="usage-trend"
        data-view={effectiveView}
        data-model={effectiveView === "single" ? activeModel : ""}
        style={
          fill
            ? { flex: "1 1 auto", minHeight: 0, marginTop: 4 }
            : { height, marginTop: 4 }
        }
      >
        {empty ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={t("tokenUsage.noRecordsInRange")}
            style={{ padding: "32px 0" }}
          />
        ) : (
          // Keep ~24px per day: below that a single-day spike is only a few
          // pixels wide and any curve that still touches the peak looks like a
          // vertical line through the bar. Narrow windows scroll instead.
          <div style={{ height: "100%", overflowX: "auto", overflowY: "hidden" }}>
            <div style={{ minWidth: days.length * 24, height: "100%" }}>
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <ComposedChart
              data={data}
              margin={{ top: 8, right: 8, bottom: 4, left: 0 }}
            >
              <defs>
                <linearGradient id="octopTotalFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={TREND_TOTAL_STROKE} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={TREND_TOTAL_STROKE} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--fn-border-secondary)"
                vertical={false}
              />
              <XAxis
                dataKey="day"
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={AXIS_LINE}
                tickFormatter={formatDayTick}
                interval={tickInterval}
                minTickGap={8}
              />
              <YAxis
                tick={AXIS_TICK}
                tickLine={false}
                axisLine={false}
                width={44}
                tickFormatter={(value: number) => formatCompact(value)}
              />
              <RechartsTooltip
                cursor={{ stroke: "var(--fn-border-primary)", strokeDasharray: "4 4" }}
                content={
                  <TrendTooltip totalLabel={totalLabel} />
                }
              />
              <Legend
                verticalAlign="top"
                align="center"
                height={26}
                iconType="circle"
                iconSize={7}
                wrapperStyle={{ fontSize: 12 }}
              />
              {effectiveView === "total"
                ? totalSeries.models.map((model, index) => (
                    <Bar
                      key={model}
                      dataKey={model}
                      name={model}
                      stackId="models"
                      fill={colorForSeries(model, index)}
                      fillOpacity={0.9}
                      maxBarSize={14}
                      isAnimationActive={false}
                      radius={
                        index === totalSeries.models.length - 1
                          ? [3, 3, 0, 0]
                          : undefined
                      }
                    />
                  ))
                : SINGLE_SEGMENTS.map((segment, index) => (
                    <Bar
                      key={segment.key}
                      dataKey={segment.key}
                      name={t(segment.labelKey)}
                      stackId="usage"
                      fill={TREND_PALETTE[segment.index % TREND_PALETTE.length]}
                      fillOpacity={0.9}
                      maxBarSize={14}
                      isAnimationActive={false}
                      radius={
                        index === SINGLE_SEGMENTS.length - 1
                          ? [3, 3, 0, 0]
                          : undefined
                      }
                    />
                  ))}
              {/* Envelope curve: deliberately not in the legend — it is the sum
                  of the stacks, so it would read as "yet another series".
                  ``monotone`` passes through every point (peak == bar top) and
                  cannot overshoot, unlike ``basis`` which flattens peaks.
                  Animation is off: on container resize Bar and Area tween at
                  different rates and visibly drift apart for a frame or two. */}
              <Area
                type="monotone"
                dataKey="total"
                name={totalLabel}
                legendType="none"
                stroke={TREND_TOTAL_STROKE}
                strokeWidth={1.8}
                fill="url(#octopTotalFill)"
                dot={false}
                activeDot={{ r: 3 }}
                isAnimationActive={false}
              />
              </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
