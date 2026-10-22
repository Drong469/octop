import { useCallback, useEffect, useState } from "react";
import { Button } from "antd";
import { FolderOpenOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import { message } from "@/utils/antdMessage";
import {
  appSettingsApi,
  type StorageSettings,
} from "../../../../api/modules/appSettings";
import { isDesktopShell } from "../../../../utils/desktopChrome";
import { pickDirectory } from "../../../../utils/desktopPickDir";
import sectionStyles from "../../../../components/AvatarDropdown.module.less";
import styles from "../appSettings.module.less";

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];

function formatBytes(bytes: number): string {
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(unit === 0 ? 0 : 2)} ${BYTE_UNITS[unit]}`;
}

function percent(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0;
}

/** Map backend error codes to user-facing text. */
const ERROR_KEYS: Record<string, string> = {
  path_empty: "settingsCenter.pathErrorEmpty",
  path_not_absolute: "settingsCenter.pathErrorNotAbsolute",
  path_not_found: "settingsCenter.pathErrorNotFound",
  path_not_writable: "settingsCenter.pathErrorNotWritable",
  desktop_only: "settingsCenter.storageDesktopOnly",
};

function friendlyError(raw: string, t: (key: string) => string): string {
  const code = Object.keys(ERROR_KEYS).find((item) => raw.includes(item));
  return code ? t(ERROR_KEYS[code]) : t("settingsCenter.storageSaveFailed");
}

export default function StorageSection() {
  const { t } = useTranslation();
  const desktop = isDesktopShell();
  const [storage, setStorage] = useState<StorageSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStorage(await appSettingsApi.getStorage());
    } catch (e) {
      setError(friendlyError(e instanceof Error ? e.message : String(e), t));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleChangeRoot = async () => {
    setPicking(true);
    try {
      const picked = await pickDirectory();
      if (!picked) return;
      setStorage(await appSettingsApi.putStorage(picked));
      message.success(t("settingsCenter.storageRootSaved"));
    } catch (e) {
      message.error(
        friendlyError(e instanceof Error ? e.message : String(e), t),
      );
    } finally {
      setPicking(false);
    }
  };

  const handleOpenFolder = async () => {
    try {
      await appSettingsApi.openStorage("app");
    } catch (e) {
      message.error(
        friendlyError(e instanceof Error ? e.message : String(e), t),
      );
    }
  };

  const diskTotal = storage?.disk_total_bytes ?? 0;
  const appBytes = storage?.total_bytes ?? 0;
  const otherUsed = Math.max(0, (storage?.disk_used_bytes ?? 0) - appBytes);
  const summary = error
    ? error
    : loading || !storage
    ? t("settingsCenter.storageCalculating")
    : t("settingsCenter.storageSummary", {
        size: formatBytes(appBytes),
        pct: percent(appBytes, diskTotal).toFixed(2),
      });

  return (
    <section className={sectionStyles.settingsSection}>
      <div className={sectionStyles.settingsSectionHead}>
        <h3 className={sectionStyles.settingsSectionTitle}>
          {t("settingsCenter.cardStorage")}
        </h3>
        <p className={sectionStyles.settingsSectionDesc}>
          {t("settingsCenter.storageSectionDesc")}
        </p>
      </div>

      <div className={styles.card}>
        <div className={styles.cardHead}>
          <span className={styles.cardTitle}>
            {t("settingsCenter.storageUsage")}
          </span>
          <span className={styles.cardValue}>{summary}</span>
        </div>

        {storage && diskTotal > 0 ? (
          <div className={styles.bar}>
            <span
              className={styles.barApp}
              style={{ width: `${percent(appBytes, diskTotal)}%` }}
            />
            <span
              className={styles.barUsed}
              style={{ width: `${percent(otherUsed, diskTotal)}%` }}
            />
          </div>
        ) : null}

        <div className={styles.legendRow}>
          <div className={styles.legend}>
            <span className={styles.legendItem}>
              <i className={`${styles.dot} ${styles.dotApp}`} />
              {t("settingsCenter.storageAppUsage")} {formatBytes(appBytes)}
            </span>
            <span className={styles.legendItem}>
              <i className={`${styles.dot} ${styles.dotUsed}`} />
              {t("settingsCenter.storageDiskUsed")} {formatBytes(otherUsed)}
            </span>
            <span className={styles.legendItem}>
              <i className={`${styles.dot} ${styles.dotFree}`} />
              {t("settingsCenter.storageDiskFree")}{" "}
              {formatBytes(storage?.disk_free_bytes ?? 0)}
            </span>
          </div>
          <Button
            type="text"
            size="small"
            icon={<FolderOpenOutlined />}
            disabled={!desktop}
            onClick={() => void handleOpenFolder()}
          >
            {t("settingsCenter.storageOpenFolder")}
          </Button>
        </div>
      </div>

      <p className={styles.groupLabel}>
        {t("settingsCenter.storageWorkspaceGroup")}
      </p>

      <div className={styles.card}>
        <div className={styles.cardTitle}>
          {t("settingsCenter.storageDefaultRoot")}
        </div>
        <p className={styles.cardDesc}>
          {t("settingsCenter.storageDefaultRootHint")}
        </p>
        <div className={styles.pathRow}>
          <input
            className={styles.pathInput}
            value={storage?.effective_default_root ?? ""}
            readOnly
          />
          <Button
            type="text"
            size="small"
            loading={picking}
            disabled={!desktop}
            title={desktop ? undefined : t("settingsCenter.storageDesktopOnly")}
            onClick={() => void handleChangeRoot()}
          >
            {t("settingsCenter.storageChange")}
          </Button>
        </div>
      </div>
    </section>
  );
}
