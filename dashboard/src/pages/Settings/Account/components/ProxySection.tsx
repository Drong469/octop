import { useCallback, useEffect, useState } from "react";
import { Button, Select } from "antd";
import { useTranslation } from "react-i18next";
import { message } from "@/utils/antdMessage";
import {
  appSettingsApi,
  type NetworkSettings,
  type ProxyMode,
} from "../../../../api/modules/appSettings";
import sectionStyles from "../../../../components/AvatarDropdown.module.less";
import styles from "../appSettings.module.less";

const MODES: ProxyMode[] = ["direct", "system", "manual"];

/** Accept only absolute http(s) URLs with a host. */
function normalizeProxyUrl(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
      return null;
    if (!parsed.hostname) return null;
    return text;
  } catch {
    return null;
  }
}

export default function ProxySection() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<NetworkSettings | null>(null);
  const [mode, setMode] = useState<ProxyMode>("direct");
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);

  const apply = useCallback((next: NetworkSettings) => {
    setSettings(next);
    setMode(next.mode);
    setUrl(next.url);
  }, []);

  useEffect(() => {
    void appSettingsApi
      .getNetwork()
      .then(apply)
      .catch(() => undefined);
  }, [apply]);

  // Compare against the stored address only: switching to "manual" is a local
  // UI state (nothing is persisted yet), so gating on settings.mode would keep
  // the button disabled forever.
  const manualDirty = Boolean(settings && settings.url !== url.trim());

  /** Direct / follow-system take effect on selection — no save button. */
  const persist = async (next: ProxyMode, nextUrl: string, notify: boolean) => {
    setSaving(true);
    try {
      apply(await appSettingsApi.putNetwork(next, nextUrl));
      if (notify) message.success(t("settingsCenter.proxySaved"));
    } catch {
      message.error(t("settingsCenter.proxySaveFailed"));
      // Roll the control back to the stored value.
      if (settings) apply(settings);
    } finally {
      setSaving(false);
    }
  };

  const handleModeChange = (next: ProxyMode) => {
    setMode(next);
    if (next === "manual") return;
    void persist(next, "", false);
  };

  const handleSave = () => {
    const nextUrl = normalizeProxyUrl(url);
    if (!nextUrl) {
      message.error(t("settingsCenter.proxyInvalidUrl"));
      return;
    }
    void persist("manual", nextUrl, true);
  };

  return (
    <section className={sectionStyles.settingsSection}>
      <div className={sectionStyles.settingsSectionHead}>
        <h3 className={sectionStyles.settingsSectionTitle}>
          {t("settingsCenter.networkProxy")}
        </h3>
        <p className={sectionStyles.settingsSectionDesc}>
          {t("settingsCenter.networkProxyHint")}
        </p>
      </div>

      <div className={styles.proxyRow}>
        <span className={styles.proxyLabel}>
          {t("settingsCenter.proxyMode")}
        </span>
        <Select<ProxyMode>
          className={styles.proxySelect}
          value={mode}
          size="small"
          variant="outlined"
          onChange={handleModeChange}
          options={MODES.map((value) => ({
            value,
            label: t(`settingsCenter.proxyMode_${value}`),
          }))}
        />
      </div>

      {mode === "manual" ? (
        <div className={styles.proxyBox}>
          <span className={styles.proxyLabel}>
            {t("settingsCenter.proxyAddress")}
          </span>
          <input
            className={styles.proxyInput}
            value={url}
            placeholder={t("settingsCenter.proxyAddressPlaceholder")}
            onChange={(event) => setUrl(event.target.value)}
          />
        </div>
      ) : null}

      {mode === "manual" ? (
        <Button
          className={styles.proxySave}
          size="small"
          loading={saving}
          disabled={!manualDirty}
          onClick={handleSave}
        >
          {t("settingsCenter.proxySave")}
        </Button>
      ) : null}
    </section>
  );
}
