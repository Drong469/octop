import { useTranslation } from "react-i18next";
import { Tooltip } from "antd";
import styles from "./index.module.less";

interface BetaBadgeProps {
  isMobile?: boolean;
  tooltip?: string;
}

export default function BetaBadge({ isMobile, tooltip }: BetaBadgeProps) {
  const { t } = useTranslation();
  const title = tooltip ?? t("header.betaTooltip");

  return (
    <Tooltip title={title} mouseEnterDelay={0.35}>
      <span
        className={`${styles.betaBadge} ${
          isMobile ? styles.betaBadgeMobile : ""
        }`}
        aria-label={title}
      >
        {t("header.betaBadge")}
      </span>
    </Tooltip>
  );
}
