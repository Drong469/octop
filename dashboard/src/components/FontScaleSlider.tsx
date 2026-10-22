import { useMemo } from "react";

import styles from "./FontScaleSlider.module.less";

type Props = {
  /** Current stop index. */
  value: number;
  /** Number of stops; the component draws a tick for each one. */
  steps: number;
  /** Labels shown under the track: first, default, last. */
  labels: { small: string; default: string; large: string };
  onChange: (value: number) => void;
};

/**
 * Text-scale slider styled after the reference design: a hairline track with a
 * tick per stop and a solid round handle. Built on a native `input[type=range]`
 * so keyboard and touch behaviour come for free.
 */
export default function FontScaleSlider({
  value,
  steps,
  labels,
  onChange,
}: Props) {
  const last = Math.max(steps - 1, 1);

  const ticks = useMemo(
    () =>
      Array.from({ length: steps }, (_, index) => ({
        index,
        left: `${(index / last) * 100}%`,
      })),
    [steps, last],
  );

  const items = useMemo(
    () => [
      { index: 0, text: labels.small },
      { index: Math.min(1, last), text: labels.default },
      { index: last, text: labels.large },
    ],
    [labels.default, labels.large, labels.small, last],
  );

  return (
    <div className={styles.wrapper}>
      <div className={styles.track}>
        <span className={styles.line} />
        {ticks.map((tick) => (
          <span
            key={tick.index}
            className={styles.tick}
            style={{ left: tick.left }}
          />
        ))}
        <input
          type="range"
          className={styles.range}
          min={0}
          max={last}
          step={1}
          value={value}
          aria-label={labels.default}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </div>
      <div className={styles.labels}>
        {items.map((item) => (
          <span
            key={item.text}
            className={[
              styles.label,
              item.index === 0 ? styles.labelEdgeStart : "",
              item.index === last ? styles.labelEdgeEnd : "",
              item.index === value ? styles.labelActive : "",
            ]
              .filter(Boolean)
              .join(" ")}
            style={{ left: `${(item.index / last) * 100}%` }}
          >
            {item.text}
          </span>
        ))}
      </div>
    </div>
  );
}
