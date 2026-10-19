/**
 * LocalServiceToggle — compact "service on/off" row for a local runtime
 * (007 follow-up: local tab now mirrors the cloud preset dropdown, so the
 * heavyweight LocalServiceCard is replaced by this row + the inline panel).
 *
 * Auto-provisions the provider row on first toggle, same as LocalServiceCard.
 */
import { useEffect, useState } from "react";
import { Button, Switch, Tooltip } from "antd";
import { message } from "@/utils/antdMessage";
import { Pencil } from "lucide-react";
import { useTranslation } from "react-i18next";
import { request } from "../../../../../api/request";
import { ollamaModelApi } from "../../../../../api/modules/ollamaModel";
import { onnxModelApi } from "../../../../../api/modules/onnxModel";
import {
  getProviderLogo,
  customProviderLogo,
} from "../../../../../assets/providers";
import type { ProviderModel, ProviderPreset, ProviderRow } from "../../useProviders";
import { presetLogoId } from "../../presetUtils";
import styles from "../../index.module.less";

interface LocalServiceToggleProps {
  preset: ProviderPreset;
  provider: ProviderRow | null;
  onSaved: () => void | Promise<void>;
  onOpenSettings: () => void;
}

function presetModelsToRows(preset: ProviderPreset): ProviderModel[] {
  return preset.models.map((m) => ({
    id: m.id,
    name: m.name,
    enabled: false,
    embedding: preset.id === "onnx" ? true : undefined,
    task: preset.id === "onnx" ? "embedding" : undefined,
    input: m.input?.length ? m.input : ["text"],
    thinking: null,
  }));
}

export function LocalServiceToggle({
  preset,
  provider,
  onSaved,
  onOpenSettings,
}: LocalServiceToggleProps) {
  const { t } = useTranslation();
  const isOnnx = preset.id === "onnx";
  const [serviceEnabled, setServiceEnabled] = useState(false);
  const [serviceRunning, setServiceRunning] = useState(false);
  const [serviceBusy, setServiceBusy] = useState(false);
  const [depsAvailable, setDepsAvailable] = useState(true);
  const [depsInstallFailed, setDepsInstallFailed] = useState(false);
  const [ensuring, setEnsuring] = useState(false);
  const [row, setRow] = useState<ProviderRow | null>(provider);

  useEffect(() => {
    setRow(provider);
  }, [provider]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        if (isOnnx) {
          const st = await onnxModelApi.getStatus();
          if (!cancelled) {
            setServiceEnabled(st.enabled);
            setServiceRunning(st.ready || st.enabled);
            setDepsAvailable(st.deps_available !== false);
            setDepsInstallFailed(false);
          }
        } else {
          const st = await ollamaModelApi.getService();
          if (!cancelled) {
            setServiceEnabled(st.enabled);
            setServiceRunning(st.running);
            setDepsAvailable(true);
            setDepsInstallFailed(false);
          }
        }
      } catch {
        if (!cancelled) {
          setServiceEnabled(false);
          setServiceRunning(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOnnx, provider?.id]);

  const ensureProvider = async (): Promise<ProviderRow> => {
    if (row) return row;
    setEnsuring(true);
    try {
      const created = await request<ProviderRow>("/admin/providers", {
        method: "POST",
        body: JSON.stringify({
          name: preset.name,
          kind: preset.protocol,
          base_url: preset.base_url || null,
          api_key: preset.id,
          models: presetModelsToRows(preset),
          enabled: false,
        }),
      });
      setRow(created);
      await onSaved();
      return created;
    } finally {
      setEnsuring(false);
    }
  };

  const handleToggle = async (next: boolean) => {
    setServiceBusy(true);
    try {
      const ensured = await ensureProvider();
      if (isOnnx) {
        const st = await onnxModelApi.setService(next);
        setServiceEnabled(st.enabled);
        setServiceRunning(st.ready || st.enabled);
        setDepsAvailable(st.deps_available !== false);
        setDepsInstallFailed(false);
      } else {
        const st = await ollamaModelApi.setService(next);
        setServiceEnabled(st.enabled);
        setServiceRunning(st.running);
      }
      await request(`/admin/providers/${ensured.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: next }),
      });
      await onSaved();
      message.success(
        next ? t("models.localServiceStarted") : t("models.localServiceStopped"),
      );
    } catch (err) {
      if (isOnnx && next) {
        setDepsInstallFailed(true);
        setDepsAvailable(false);
      }
      message.error(
        err instanceof Error
          ? err.message
          : t("models.localServiceToggleFailed"),
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const logo = getProviderLogo(presetLogoId(preset)) ?? customProviderLogo;
  const statusText = serviceEnabled
    ? serviceRunning
      ? t("models.localServiceRunning")
      : t("models.localServiceOn")
    : t("models.localServiceOff");

  return (
    <div className={styles.localToggleRow}>
      {logo && <img src={logo} alt="" className={styles.localToggleLogo} />}
      <span className={styles.localToggleName}>{preset.name}</span>
      <span className={styles.localToggleStatus}>{statusText}</span>
      {isOnnx && !depsAvailable && (
        <span className={styles.localToggleHint}>
          {depsInstallFailed
            ? t("models.onnxDepsInstallFailed")
            : t("models.onnxDepsPending")}
        </span>
      )}
      <span className={styles.localToggleSpacer} />
      <Tooltip title={t("models.localServiceHint")}>
        <Switch
          size="small"
          checked={serviceEnabled}
          loading={serviceBusy || ensuring}
          onChange={(c) => void handleToggle(c)}
        />
      </Tooltip>
      <Tooltip title={t("models.settings")}>
        <Button
          type="text"
          size="small"
          icon={<Pencil size={14} />}
          className={styles.cardActionBtn}
          onClick={onOpenSettings}
        />
      </Tooltip>
    </div>
  );
}
