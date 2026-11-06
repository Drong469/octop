/**
 * LocalPresetTab — local runtimes (Ollama / ONNX). Configured runtimes render
 * as full cards (same look as cloud providers, service switch in the action
 * row); unconfigured ones stay reachable from the dropdown.
 */
import { useState } from "react";
import { Button, message as staticMessage } from "antd";
import { useTranslation } from "react-i18next";
import type { ProviderPreset, ProviderRow } from "../../useProviders";
import { createLocalProvider } from "../../localProviderSetup";
import { findConfiguredProvider } from "../../presetUtils";
import { PresetProviderSelect } from "./PresetProviderSelect";
import { ProviderCard } from "../cards/ProviderCard";
import styles from "../../index.module.less";

interface LocalPresetTabProps {
  presets: ProviderPreset[];
  providers: ProviderRow[];
  onSaved: () => void | Promise<void>;
  onEditProvider: (provider: ProviderRow) => void;
}

export function LocalPresetTab({
  presets,
  providers,
  onSaved,
  onEditProvider,
}: LocalPresetTabProps) {
  const { t } = useTranslation();
  const [hoveredCard, setHoveredCard] = useState<string | null>(null);

  /** Unconfigured click auto-provisions the row, then opens the inline panel. */
  const handleSelectPreset = async (preset: ProviderPreset) => {
    const configured = findConfiguredProvider(preset, providers);
    if (configured) {
      onEditProvider(configured);
      return;
    }
    try {
      const created = await createLocalProvider(preset);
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
    .filter(
      (item): item is { preset: ProviderPreset; row: ProviderRow } =>
        item.row !== null,
    );

  return (
    <div>
      {/*
        The dropdown only exists to provision a runtime row that has no card
        yet. Every local runtime that already has a row renders as a card, so
        once nothing is missing there is nothing to pick.
      */}
      {configuredRows.length < presets.length && (
        <PresetProviderSelect
          cloudPresets={presets}
          providers={providers}
          onSelectPreset={(preset) => void handleSelectPreset(preset)}
          onEditConfigured={onEditProvider}
        />
      )}
      {configuredRows.length > 0 && (
        <div className={styles.providerCards} style={{ marginTop: 16 }}>
          {configuredRows.map(({ row }) => (
            <ProviderCard
              key={row.id}
              provider={row}
              onSaved={onSaved}
              isHover={hoveredCard === String(row.id)}
              onMouseEnter={() => setHoveredCard(String(row.id))}
              onMouseLeave={() => setHoveredCard(null)}
              onEdit={onEditProvider}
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
