/**
 * LocalPresetTab — local runtimes (Ollama / ONNX) in the same shape as the
 * cloud preset tab: mini-card dropdown → inline edit panel. The service
 * on/off switches live in compact rows below the dropdown.
 */
import { Button, message as staticMessage } from "antd";
import { useTranslation } from "react-i18next";
import { request } from "../../../../../api/request";
import type { ProviderModel, ProviderPreset, ProviderRow } from "../../useProviders";
import { findConfiguredProvider } from "../../presetUtils";
import { PresetProviderSelect } from "./PresetProviderSelect";
import { LocalServiceToggle } from "./LocalServiceToggle";
import styles from "../../index.module.less";

interface LocalPresetTabProps {
  presets: ProviderPreset[];
  providers: ProviderRow[];
  onSaved: () => void | Promise<void>;
  onEditProvider: (provider: ProviderRow) => void;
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

export function LocalPresetTab({
  presets,
  providers,
  onSaved,
  onEditProvider,
}: LocalPresetTabProps) {
  const { t } = useTranslation();

  /** Unconfigured click auto-provisions the row, then opens the inline panel. */
  const handleSelectPreset = async (preset: ProviderPreset) => {
    const configured = findConfiguredProvider(preset, providers);
    if (configured) {
      onEditProvider(configured);
      return;
    }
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
      await onSaved();
      onEditProvider(created);
    } catch (err) {
      staticMessage.error(
        err instanceof Error ? err.message : t("models.createFailedSimple"),
      );
    }
  };

  const configuredRows = presets
    .map((preset) => ({
      preset,
      row: findConfiguredProvider(preset, providers) ?? null,
    }))
    .filter((item): item is { preset: ProviderPreset; row: ProviderRow } =>
      item.row !== null,
    );

  return (
    <div>
      <PresetProviderSelect
        cloudPresets={presets}
        providers={providers}
        onSelectPreset={(preset) => void handleSelectPreset(preset)}
        onEditConfigured={onEditProvider}
      />
      {configuredRows.length > 0 && (
        <div className={styles.localToggleList}>
          {configuredRows.map(({ preset, row }) => (
            <LocalServiceToggle
              key={row.id}
              preset={preset}
              provider={row}
              onSaved={onSaved}
              onOpenSettings={() => onEditProvider(row)}
            />
          ))}
        </div>
      )}
      {configuredRows.length === 0 && (
        <div className={styles.localEmptyHint}>
          {t("models.localServiceHint")}
        </div>
      )}
      <div style={{ marginTop: 8 }}>
        <Button type="link" size="small" onClick={() => void onSaved()}>
          {t("common.refresh")}
        </Button>
      </div>
    </div>
  );
}
