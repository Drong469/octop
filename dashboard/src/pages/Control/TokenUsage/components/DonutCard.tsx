/**
 * Donut card used by the Token Usage summary for distribution breakdowns.
 * Extracted from ``index.tsx`` (plan/v0.1b 001 §7 / S10).
 */

import { Card, Empty } from "antd";
import {
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
} from "recharts";
import { CHART_COLORS, CHART_TOOLTIP_STYLE, formatNumber } from "../constants";
import styles from "../index.module.less";

interface DonutCardProps {
  title: string;
  data: { name: string; value: number }[];
  emptyText: string;
  colors?: string[] | Record<string, string>;
}

export default function DonutCard({
  title,
  data,
  emptyText,
  colors = CHART_COLORS,
}: DonutCardProps) {
  const colorFor = (name: string, index: number) => {
    if (Array.isArray(colors)) return colors[index % colors.length];
    return colors[name] ?? CHART_COLORS[index % CHART_COLORS.length];
  };

  const empty = data.length === 0 || data.every((d) => d.value === 0);

  return (
    <Card
      size="small"
      title={title}
      className={`${styles.chartCard} ${styles.donutCard}`}
    >
      {empty ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} />
      ) : (
        <div className={styles.donutBody}>
          {/* Plot flex-fills the card (same height as sibling charts); legend is fixed below. */}
          <div className={styles.donutPlot}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius="50%"
                  outerRadius="90%"
                  paddingAngle={2}
                  stroke="none"
                >
                  {data.map((entry, i) => (
                    <Cell key={entry.name} fill={colorFor(entry.name, i)} />
                  ))}
                </Pie>
                <RechartsTooltip
                  formatter={(value) => formatNumber(Number(value ?? 0))}
                  contentStyle={CHART_TOOLTIP_STYLE}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className={styles.donutLegend}>
            {data.map((entry, i) => (
              <li key={entry.name} className={styles.donutLegendItem}>
                <span
                  className={styles.donutLegendSwatch}
                  style={{ background: colorFor(entry.name, i) }}
                  aria-hidden
                />
                <span className={styles.donutLegendLabel}>{entry.name}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
