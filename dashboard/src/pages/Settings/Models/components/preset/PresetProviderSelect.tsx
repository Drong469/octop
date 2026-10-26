/**
 * PresetProviderSelect — dropdown entry for cloud preset providers (007 R1).
 *
 * The panel shows compact mini cards (logo + name only) instead of the old
 * full-size card grid. Click routing:
 *   - multi-site brand  → variant drawer, then ``onSelectPreset(variant)``
 *   - unconfigured      → ``onSelectPreset(preset)`` (inline form prefill)
 *   - already configured→ ``onEditConfigured(provider)`` (edit drawer)
 */
import { useMemo, useState } from "react";
import { Button, Popover } from "antd";
import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ProviderPreset, ProviderRow } from "../../useProviders";
import {
  findConfiguredProvider,
  partitionCloudPresets,
  presetLogoId,
  type PresetGroup,
} from "../../presetUtils";
import { PresetMiniCard } from "./PresetMiniCard";
import { VariantPickerDrawer } from "./VariantPickerDrawer";
import styles from "../../index.module.less";

export interface PresetProviderSelectProps {
  cloudPresets: ProviderPreset[];
  providers: ProviderRow[];
  onSelectPreset: (preset: ProviderPreset) => void;
  onEditConfigured: (provider: ProviderRow) => void;
}

export function PresetProviderSelect({
  cloudPresets,
  providers,
  onSelectPreset,
  onEditConfigured,
}: PresetProviderSelectProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [variantGroup, setVariantGroup] = useState<PresetGroup | null>(null);

  const { featured, more, moreCount } = useMemo(
    () => partitionCloudPresets(cloudPresets, providers),
    [cloudPresets, providers],
  );

  const renderList = (list: {
    grouped: PresetGroup[];
    ungrouped: ProviderPreset[];
  }) => (
    <>
      {list.grouped.map((group) => (
        <PresetMiniCard
          key={group.groupKey}
          name={group.groupName}
          logoId={presetLogoId(group.presets[0])}
          configured={group.presets.some((p) =>
            findConfiguredProvider(p, providers),
          )}
          siteCount={group.presets.length}
          onClick={() => setVariantGroup(group)}
        />
      ))}
      {list.ungrouped.map((preset) => {
        const configured = findConfiguredProvider(preset, providers);
        return (
          <PresetMiniCard
            key={preset.id}
            name={preset.name}
            logoId={presetLogoId(preset)}
            configured={Boolean(configured)}
            onClick={() => {
              setOpen(false);
              if (configured) {
                onEditConfigured(configured);
                return;
              }
              onSelectPreset(preset);
            }}
          />
        );
      })}
    </>
  );

  const panel = (
    <div className={styles.presetPanel} data-testid="preset-panel">
      <div className={styles.presetPanelGrid}>{renderList(featured)}</div>
      {moreCount > 0 && (
        <>
          <div className={styles.presetPanelSection}>
            {t("models.moreProvidersTitle")}
          </div>
          <div className={styles.presetPanelGrid}>{renderList(more)}</div>
        </>
      )}
    </div>
  );

  return (
    <>
      <Popover
        open={open}
        onOpenChange={setOpen}
        trigger="click"
        placement="bottomLeft"
        // Always open downward: an upward panel was reported as confusing, and
        // the panel is height-capped with its own scrollbar so it fits anyway.
        autoAdjustOverflow={false}
        // Anchor inside the page flow so the panel scrolls with the page
        // instead of floating over unrelated sections.
        getPopupContainer={(trigger) => trigger.parentElement ?? document.body}
        arrow={false}
        content={panel}
        overlayStyle={{ maxWidth: 1000 }}
      >
        <Button
          data-testid="preset-select-trigger"
          icon={<ChevronDown size={14} />}
          iconPosition="end"
        >
          {t("models.presetSelectPlaceholder")}
        </Button>
      </Popover>

      {variantGroup && (
        <VariantPickerDrawer
          group={variantGroup}
          providers={providers}
          open
          onClose={() => setVariantGroup(null)}
          onSelect={(preset) => {
            setVariantGroup(null);
            setOpen(false);
            onSelectPreset(preset);
          }}
          onEditConfigured={(provider) => {
            setVariantGroup(null);
            setOpen(false);
            onEditConfigured(provider);
          }}
        />
      )}
    </>
  );
}
