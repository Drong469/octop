import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Tooltip } from "antd";
import { updateApi } from "../../api/modules/update";
import { useUpdateStatus } from "../../hooks/useUpdateStatus";
import { useCurrentUser } from "../../hooks/useCurrentUser";
import { userCan } from "../../utils/permissions";
import styles from "./index.module.less";

interface CurrentVersionBadgeProps {
  isMobile?: boolean;
}

export default function CurrentVersionBadge({
  isMobile,
}: CurrentVersionBadgeProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const { status } = useUpdateStatus();
  const [version, setVersion] = useState<string | null>(
    status?.current_version ?? null,
  );

  // Prefer the local endpoint: the update status may be cached for an hour and
  // would show the version before an upgrade.
  useEffect(() => {
    let cancelled = false;
    updateApi
      .getLocalVersion()
      .then((next) => {
        // get_local_version() returns 0.0.0 when metadata is unreadable; keep
        // the cached update-status value instead of showing a bogus v0.0.0.
        if (!cancelled && next && next !== "0.0.0") setVersion(next);
      })
      .catch(() => {
        // Keep the cached update-status version as a fallback.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (status?.current_version) {
      setVersion((previous) => previous ?? status.current_version);
    }
  }, [status?.current_version]);

  if (!version) return null;

  const canUpdate = userCan(user, "update");
  const tooltip = canUpdate
    ? t("header.currentVersionAdmin", { version })
    : t("header.currentVersion", { version });
  const label = `v${version}`;

  if (canUpdate) {
    return (
      <Tooltip title={tooltip} mouseEnterDelay={0.35}>
        <button
          type="button"
          className={`${styles.versionBadge} ${
            isMobile ? styles.versionBadgeMobile : ""
          } ${styles.versionBadgeClickable}`}
          onClick={() => navigate("/admin/advanced?tab=updates")}
          aria-label={tooltip}
        >
          {label}
        </button>
      </Tooltip>
    );
  }

  return (
    <Tooltip title={tooltip} mouseEnterDelay={0.35}>
      <span
        className={`${styles.versionBadge} ${
          isMobile ? styles.versionBadgeMobile : ""
        }`}
        aria-label={tooltip}
      >
        {label}
      </span>
    </Tooltip>
  );
}
