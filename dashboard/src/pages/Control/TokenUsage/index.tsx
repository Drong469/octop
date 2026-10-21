/**
 * Token Usage — account-level analytics.
 *
 * Views (peer Segmented): summary | by day | by expert | by model.
 * Summary composes totals + donut/pie charts from existing
 * ``GET /api/usage/summary`` granularities (no backend changes).
 * Dimension views: stacked bar + sortable table.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Button,
  Card,
  DatePicker,
  Empty,
  Select,
  Segmented,
  Spin,
  Table,
  Tag,
} from "antd";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import dayjs, { type Dayjs } from "dayjs";
import { Download } from "lucide-react";
import { useTranslation } from "react-i18next";
import PageShell from "../../../layouts/PageShell";
import { useIsMobile } from "../../../hooks/useIsMobile";
import { UsageStats, type UsageStatItem } from "./UsageStats";
import DonutCard from "./components/DonutCard";
import TrendChart from "./components/TrendChart";
import { daysFromWindow } from "./trendData";
import { useUserRole } from "../../../hooks/useUserRole";
import { request, requestBlob } from "../../../api/request";
import { useAgent } from "../../../context/AgentContext";
import { message } from "../../../utils/antdMessage";
import { saveBlobAsFile } from "../../../utils/saveBlobAsFile";
import {
  AXIS_LINE,
  AXIS_TICK,
  BAR_MARGIN,
  BAR_MARGIN_WITH_LEGEND,
  CHART_HEIGHT,
  CHART_TOOLTIP_STYLE,
  IO_COLORS,
  formatNumber,
} from "./constants";
import {
  MAX_RANGE_DAYS,
  clampRange,
  defaultCurrentMonthRange,
  fetchSummary,
  rangeToWindowKey,
  withinMaxRange,
  usageExportFilename,
  usageExportPath,
  type UsageBucket,
  type UsageSummary,
  type UsageUserOption,
} from "./api";
import styles from "./index.module.less";

// "by day" is gone: the summary trend chart already answers it.
type ViewMode = "summary" | "by_agent" | "by_model";
type DimGranularity = Exclude<ViewMode, "summary">;

interface UsageBarSeries {
  dataKey: "input_tokens" | "output_tokens" | "turns" | "total_tokens";
  name: string;
  fill: string;
  stackId?: string;
  radius?: [number, number, number, number];
  maxBarSize?: number;
}

/**
 * Cartesian bar chart with safe margins: axes + legend always fully visible.
 * Parent must give a definite height via CSS class on the frame.
 */
function UsageBarChart({
  data,
  series,
  height,
  fillParent = false,
  showLegend = false,
  tickFormatter,
}: {
  data: UsageBucket[];
  series: UsageBarSeries[];
  height?: number;
  /** Stretch to fill flex card body (summary daily trend). */
  fillParent?: boolean;
  showLegend?: boolean;
  tickFormatter?: (label: string) => string;
}) {
  return (
    <div
      className={
        fillParent
          ? `${styles.chartFrame} ${styles.chartFrameFill}`
          : styles.chartFrame
      }
      style={fillParent ? undefined : { height }}
    >
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={data}
          margin={showLegend ? BAR_MARGIN_WITH_LEGEND : BAR_MARGIN}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="var(--fn-border-secondary)"
            vertical={false}
          />
          <XAxis
            dataKey="label"
            tickFormatter={tickFormatter}
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={AXIS_LINE}
            height={30}
            interval="preserveStartEnd"
            minTickGap={14}
            dy={4}
          />
          <YAxis
            tick={AXIS_TICK}
            tickLine={false}
            axisLine={AXIS_LINE}
            width={44}
            allowDecimals={false}
          />
          <RechartsTooltip contentStyle={CHART_TOOLTIP_STYLE} />
          {showLegend ? (
            <Legend
              verticalAlign="top"
              align="right"
              height={24}
              iconSize={10}
              wrapperStyle={{
                fontSize: 12,
                top: 0,
                right: 0,
                lineHeight: "20px",
              }}
            />
          ) : null}
          {series.map((s) => (
            <Bar
              key={s.dataKey}
              dataKey={s.dataKey}
              name={s.name}
              fill={s.fill}
              stackId={s.stackId}
              radius={s.radius}
              maxBarSize={s.maxBarSize}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function usageStatItems(
  totals: UsageSummary,
  t: (key: string) => string,
): UsageStatItem[] {
  return [
    {
      key: "total",
      label: t("tokenUsage.totalTokens"),
      value: formatNumber(totals.total_tokens),
    },
    {
      key: "input",
      label: t("tokenUsage.input"),
      value: formatNumber(totals.input_tokens),
    },
    {
      key: "output",
      label: t("tokenUsage.output"),
      value: formatNumber(totals.output_tokens),
    },
    {
      key: "cacheRead",
      label: t("tokenUsage.cacheRead"),
      value: formatNumber(totals.cache_read_tokens),
    },
    {
      key: "cacheHit",
      label: t("tokenUsage.cacheHit"),
      value: `${totals.cache_hit_percent.toFixed(1)}%`,
    },
    { key: "turns", label: t("tokenUsage.turns"), value: totals.turns },
    {
      key: "avg",
      label: t("tokenUsage.avgPerTurn"),
      value: formatNumber(totals.avg_per_turn),
    },
  ];
}

function bucketColumnTitle(
  granularity: DimGranularity,
  t: (key: string) => string,
): string {
  if (granularity === "by_agent") return t("tokenUsage.expert");
  return t("tokenUsage.model");
}

function resolveAgentLabels(
  buckets: UsageBucket[],
  agentNameById: Map<string, string>,
): UsageBucket[] {
  return buckets.map((b) => ({
    ...b,
    label: agentNameById.get(b.key) ?? b.label ?? b.key,
  }));
}

function toPieData(buckets: UsageBucket[], limit = 8) {
  const sorted = [...buckets].sort((a, b) => b.total_tokens - a.total_tokens);
  if (sorted.length <= limit) {
    return sorted.map((b) => ({
      name: b.label,
      value: b.total_tokens,
      turns: b.turns,
    }));
  }
  const head = sorted.slice(0, limit - 1);
  const rest = sorted.slice(limit - 1);
  const otherValue = rest.reduce((s, b) => s + b.total_tokens, 0);
  const otherTurns = rest.reduce((s, b) => s + b.turns, 0);
  return [
    ...head.map((b) => ({
      name: b.label,
      value: b.total_tokens,
      turns: b.turns,
    })),
    { name: "…", value: otherValue, turns: otherTurns },
  ];
}

const { RangePicker } = DatePicker;

function SummaryView({
  totals,
  crossBuckets,
  windowKey,
  isMobile,
}: {
  totals: UsageSummary;
  crossBuckets: UsageBucket[];
  windowKey: string;
  isMobile: boolean;
}) {
  const { t } = useTranslation();

  const trendDays = useMemo(
    () => daysFromWindow(windowKey, crossBuckets.map((bucket) => bucket.key)),
    [windowKey, crossBuckets],
  );

  return (
    <div className={styles.summaryBody}>
      <UsageStats
        items={usageStatItems(totals, t)}
        overflowEnabled={!isMobile}
      />

      {/* Two stacked panels, like the reference dashboard: tokens on top,
          request count below. Heights are fixed on purpose — flexing them to
          the leftover space squashes the charts into unreadable strips when the
          window is not maximised; the page scrolls instead. */}
      <div className={styles.summaryCharts}>
        <TrendChart
          buckets={crossBuckets}
          days={trendDays}
          height={300}
          title={t("tokenUsage.trendTokensPanel")}
        />
        <TrendChart
          buckets={crossBuckets}
          days={trendDays}
          height={300}
          metric="calls"
          allowSingleView={false}
          title={t("tokenUsage.trendCallsPanel")}
        />
      </div>
    </div>
  );
}

function DimensionView({
  granularity,
  buckets,
  totals,
  isMobile,
}: {
  granularity: DimGranularity;
  buckets: UsageBucket[];
  totals: UsageSummary;
  isMobile: boolean;
}) {
  const { t } = useTranslation();

  const chartBuckets = useMemo(() => buckets.slice(0, 20), [buckets]);

  const pieData = useMemo(
    () => toPieData(buckets, isMobile ? 6 : 10),
    [buckets, isMobile],
  );

  return (
    <div className={styles.summaryBody}>
      <UsageStats
        items={usageStatItems(totals, t)}
        overflowEnabled={!isMobile}
      />

      {pieData.length > 0 && (
        <div
          className={styles.dimChartRow}
          style={{
            gridTemplateColumns: isMobile ? "1fr" : "1fr 1.4fr",
          }}
        >
          <DonutCard
            title={
              granularity === "by_agent"
                ? t("tokenUsage.expertBreakdown")
                : t("tokenUsage.modelBreakdown")
            }
            data={pieData}
            emptyText={t("tokenUsage.noRecordsInRange")}
          />
          <Card
            size="small"
            title={t("tokenUsage.ioBarChart")}
            className={`${styles.chartCard} ${styles.dimBarCard}`}
          >
            <UsageBarChart
              data={chartBuckets}
              height={CHART_HEIGHT.bar}
              showLegend
              series={[
                {
                  dataKey: "input_tokens",
                  name: t("tokenUsage.input"),
                  fill: IO_COLORS.input,
                  stackId: "a",
                },
                {
                  dataKey: "output_tokens",
                  name: t("tokenUsage.output"),
                  fill: IO_COLORS.output,
                  stackId: "a",
                  radius: [3, 3, 0, 0],
                },
              ]}
            />
          </Card>
        </div>
      )}

      <Card
        size="small"
        title={t("tokenUsage.detail")}
        className={`${styles.chartCard} ${styles.dimTableCard}`}
        styles={{ body: { padding: isMobile ? 0 : 16 } }}
      >
        {buckets.length === 0 ? (
          <Empty
            description={t("tokenUsage.noRecordsInRange")}
            style={{ padding: isMobile ? "20px 0" : undefined }}
          />
        ) : isMobile ? (
          <div>
            {buckets.map((b) => (
              <div key={b.key} className={styles.mobileRow}>
                <div className={styles.mobileRowTop}>
                  <Tag style={{ margin: 0 }}>{b.label}</Tag>
                  <span className={styles.mobileTotal}>
                    {formatNumber(b.total_tokens)}
                  </span>
                </div>
                <div className={styles.mobileMeta}>
                  <span>
                    {t("tokenUsage.input")} {formatNumber(b.input_tokens)}
                  </span>
                  <span>
                    {t("tokenUsage.output")} {formatNumber(b.output_tokens)}
                  </span>
                  <span>{t("tokenUsage.turnsCount", { count: b.turns })}</span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Table<UsageBucket>
            rowKey="key"
            size="small"
            pagination={false}
            dataSource={buckets}
            scroll={{ x: "max-content" }}
            columns={[
              {
                title: bucketColumnTitle(granularity, t),
                dataIndex: "label",
                fixed: "left",
                width: 160,
                render: (v) => <Tag>{v}</Tag>,
              },
              {
                title: t("tokenUsage.input"),
                dataIndex: "input_tokens",
                render: formatNumber,
                sorter: (a, b) => a.input_tokens - b.input_tokens,
                align: "right",
              },
              {
                title: t("tokenUsage.output"),
                dataIndex: "output_tokens",
                render: formatNumber,
                sorter: (a, b) => a.output_tokens - b.output_tokens,
                align: "right",
              },
              {
                title: t("tokenUsage.total"),
                dataIndex: "total_tokens",
                render: formatNumber,
                sorter: (a, b) => a.total_tokens - b.total_tokens,
                defaultSortOrder: "descend",
                align: "right",
              },
              {
                title: t("tokenUsage.turns"),
                dataIndex: "turns",
                sorter: (a, b) => a.turns - b.turns,
                align: "right",
              },
            ]}
          />
        )}
      </Card>
    </div>
  );
}

export default function TokenUsagePage() {
  const { t } = useTranslation();
  const { agents } = useAgent();
  const role = useUserRole();
  const isAdmin = role === "admin";
  const isMobile = useIsMobile();
  const [dateRange, setDateRange] = useState<[Dayjs, Dayjs] | null>(() =>
    defaultCurrentMonthRange(),
  );
  const [view, setView] = useState<ViewMode>("summary");
  const [agentFilter, setAgentFilter] = useState<string | "all">("all");
  const [userFilter, setUserFilter] = useState<number | "all">("all");
  const [users, setUsers] = useState<UsageUserOption[]>([]);
  const [exporting, setExporting] = useState(false);

  const [totals, setTotals] = useState<UsageSummary | null>(null);
  const [dimBuckets, setDimBuckets] = useState<UsageBucket[]>([]);
  const [summaryCross, setSummaryCross] = useState<UsageBucket[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const agentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of agents) {
      map.set(a.agent_id, a.name);
    }
    return map;
  }, [agents]);

  // Admin-only: null while role unknown so we don't hit /admin before ready.
  const adminUserFilter: number | "all" | null = isAdmin ? userFilter : null;

  const windowKey = useMemo(() => rangeToWindowKey(dateRange), [dateRange]);

  const rangePresets = useMemo(
    () => [
      {
        label: t("tokenUsage.today"),
        value: [dayjs().startOf("day"), dayjs().endOf("day")] as [Dayjs, Dayjs],
      },
      {
        label: t("tokenUsage.yesterday"),
        value: [
          dayjs().add(-1, "day").startOf("day"),
          dayjs().add(-1, "day").endOf("day"),
        ] as [Dayjs, Dayjs],
      },
      {
        label: t("tokenUsage.last7d"),
        value: [
          dayjs().add(-6, "day").startOf("day"),
          dayjs().endOf("day"),
        ] as [Dayjs, Dayjs],
      },
      {
        label: t("tokenUsage.last30d"),
        value: [
          dayjs().add(-29, "day").startOf("day"),
          dayjs().endOf("day"),
        ] as [Dayjs, Dayjs],
      },
      {
        // "按月" means the calendar month: 10-01 → 10-31, not month-to-date.
        label: t("tokenUsage.thisMonth"),
        value: defaultCurrentMonthRange(),
      },
      {
        label: t("tokenUsage.lastMonth"),
        value: [
          dayjs().add(-1, "month").startOf("month"),
          dayjs().add(-1, "month").endOf("month"),
        ] as [Dayjs, Dayjs],
      },
    ],
    [t],
  );

  const userOptions = useMemo(
    () => [
      { value: "all" as const, label: t("tokenUsage.allUsers") },
      ...users.map((u) => ({
        value: u.id,
        label: u.display_name?.trim() || u.username,
      })),
    ],
    [users, t],
  );

  const agentOptions = useMemo(
    () => [
      { value: "all", label: t("tokenUsage.allExperts") },
      ...agents.map((a) => ({ value: a.agent_id, label: a.name })),
    ],
    [agents, t],
  );

  const viewOptions = useMemo(
    () => [
      { value: "summary", label: t("tokenUsage.summary") },
      { value: "by_agent", label: t("tokenUsage.byExpert") },
      { value: "by_model", label: t("tokenUsage.byModel") },
    ],
    [t],
  );

  useEffect(() => {
    if (!isAdmin) {
      setUsers([]);
      return;
    }
    let cancelled = false;
    void request<UsageUserOption[]>("/users")
      .then((rows) => {
        if (!cancelled) setUsers(rows);
      })
      .catch(() => {
        if (!cancelled) setUsers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const refresh = useCallback(async () => {
    // Wait for role resolution before the first admin-scoped fetch so we
    // don't briefly show the caller's private totals then jump to global.
    if (role === null) return;
    setLoading(true);
    setError(null);
    try {
      if (view === "summary") {
        const [totalsRes, crossRes] = await Promise.all([
          fetchSummary(windowKey, "total", agentFilter, adminUserFilter),
          // Cross-tab feeds the trend chart (day axis × model stacks).
          fetchSummary(windowKey, "by_day_model", agentFilter, adminUserFilter),
        ]);
        setTotals(totalsRes);
        setSummaryCross(crossRes.buckets);
        setDimBuckets([]);
      } else {
        const res = await fetchSummary(
          windowKey,
          view,
          agentFilter,
          adminUserFilter,
        );
        setTotals(res);
        const buckets =
          view === "by_agent"
            ? resolveAgentLabels(res.buckets, agentNameById)
            : res.buckets;
        setDimBuckets(buckets);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [view, windowKey, agentFilter, adminUserFilter, agentNameById, role]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const onExportExcel = useCallback(async () => {
    if (role === null) return;
    setExporting(true);
    try {
      const blob = await requestBlob(
        usageExportPath(windowKey, agentFilter, adminUserFilter),
      );
      await saveBlobAsFile(
        blob,
        usageExportFilename(t("tokenUsage.exportFilenamePrefix"), windowKey),
      );
    } catch {
      message.error(t("tokenUsage.exportFailed"));
    } finally {
      setExporting(false);
    }
  }, [windowKey, agentFilter, adminUserFilter, role, t]);

  return (
    <PageShell
      title={t("pageShell.tokenUsage.title")}
      subtitle={t("pageShell.tokenUsage.subtitle")}
      fill
    >
      <div className={styles.page}>
        <Alert
          type="info"
          showIcon
          message={t("tokenUsage.dataDisclaimer")}
          className={styles.disclaimer}
        />
        <div className={styles.toolbar}>
          <div className={styles.toolbarViews}>
            <Segmented
              value={view}
              onChange={(v) => setView(v as ViewMode)}
              options={viewOptions}
              size={isMobile ? "small" : "middle"}
            />
          </div>
          <div className={styles.toolbarFilters}>
            {isAdmin && (
              <Select
                value={userFilter}
                onChange={(v) => setUserFilter(v)}
                className={styles.toolbarFilterSelect}
                style={{ width: isMobile ? undefined : 160 }}
                options={userOptions}
                showSearch
                optionFilterProp="label"
              />
            )}
            <RangePicker
              value={dateRange}
              onChange={(values) => {
                if (values?.[0] && values[1]) {
                  const picked: [Dayjs, Dayjs] = [values[0], values[1]];
                  if (!withinMaxRange(picked)) {
                    message.warning(t("tokenUsage.rangeTooLong"));
                    setDateRange(clampRange(picked));
                    return;
                  }
                  setDateRange(picked);
                } else {
                  setDateRange(null);
                }
              }}
              disabledDate={(current, info) => {
                if (current == null) return false;
                // No "future dates" rule: "本月" is the whole calendar month,
                // which necessarily includes days that have not happened yet.
                // Only the 31-day span is enforced, anchored on the date being
                // picked (`info.from`) rather than the committed range — a
                // stale start would grey out every later date and silently
                // swallow preset clicks.
                const from = info?.from;
                if (!from) return false;
                const upper = from.add(MAX_RANGE_DAYS - 1, "day").endOf("day");
                return current.isAfter(upper);
              }}
              presets={rangePresets}
              allowClear
              className={styles.toolbarFilterSelect}
              style={{ width: isMobile ? undefined : 280 }}
              placeholder={[
                t("tokenUsage.rangeStart"),
                t("tokenUsage.rangeEnd"),
              ]}
            />
            <Select
              value={agentFilter}
              onChange={(v) => setAgentFilter(v)}
              className={styles.toolbarFilterSelect}
              style={{ width: isMobile ? undefined : 200 }}
              options={agentOptions}
            />
            <Button
              icon={<Download size={14} />}
              loading={exporting}
              disabled={role === null}
              onClick={() => void onExportExcel()}
              aria-label={t("tokenUsage.exportExcel")}
            >
              {isMobile ? null : t("tokenUsage.exportExcel")}
            </Button>
          </div>
        </div>

        <div className={styles.content}>
          {error && (
            <Card
              size="small"
              style={{ borderColor: "var(--fn-color-error)", marginBottom: 12 }}
            >
              <span style={{ color: "var(--fn-color-error)" }}>{error}</span>
            </Card>
          )}

          {(loading || role === null) && !totals ? (
            <div className={styles.loadingWrap}>
              <Spin />
            </div>
          ) : totals ? (
            view === "summary" ? (
              <SummaryView
                totals={totals}
                crossBuckets={summaryCross}
                windowKey={windowKey}
                isMobile={isMobile}
              />
            ) : (
              <DimensionView
                granularity={view}
                buckets={dimBuckets}
                totals={totals}
                isMobile={isMobile}
              />
            )
          ) : null}
        </div>
      </div>
    </PageShell>
  );
}
