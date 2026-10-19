/**
 * VariantPickerDrawer — site/variant picker for a multi-site preset brand.
 *
 * Configured variants are not dead ends any more: clicking one opens the edit
 * drawer (008 review fix — previously every row could be disabled, leaving no
 * way to edit an already configured site).
 */
import { Drawer, Tag } from "antd";
import { useTranslation } from "react-i18next";
import type { ProviderPreset, ProviderRow } from "../../useProviders";
import {
  findConfiguredProvider,
  presetVariantLabel,
  type PresetGroup,
} from "../../presetUtils";
import styles from "../../index.module.less";

interface VariantPickerDrawerProps {
  group: PresetGroup;
  providers: ProviderRow[];
  open: boolean;
  onClose: () => void;
  onSelect: (preset: ProviderPreset) => void;
  /** Opens the edit panel for an already configured variant. */
  onEditConfigured?: (provider: ProviderRow) => void;
}

export function VariantPickerDrawer({
  group,
  providers,
  open,
  onClose,
  onSelect,
  onEditConfigured,
}: VariantPickerDrawerProps) {
  const { t } = useTranslation();

  return (
    <Drawer
      title={t("models.selectVariant", { name: group.groupName })}
      open={open}
      footer={null}
      onClose={onClose}
      destroyOnHidden
      width={480}
      placement="right"
    >
      <div className={styles.variantList}>
        {group.presets.map((preset) => {
          const configured = findConfiguredProvider(preset, providers);
          return (
            <div
              key={preset.id}
              className={`${styles.variantItem}${
                configured ? ` ${styles.variantItemConfigured}` : ""
              }`}
              onClick={() => {
                onClose();
                if (configured) {
                  onEditConfigured?.(configured);
                  return;
                }
                onSelect(preset);
              }}
            >
              <span className={styles.variantItemName}>
                {presetVariantLabel(preset)}
              </span>
              <span className={styles.variantItemMeta}>{preset.base_url}</span>
              {configured && (
                <Tag color="success" style={{ marginLeft: 8 }}>
                  {t("models.configured")}
                </Tag>
              )}
            </div>
          );
        })}
      </div>
    </Drawer>
  );
}
