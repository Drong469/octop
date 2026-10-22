/**
 * Keyboard shortcuts page.
 *
 * Owns the persisted config and hands the rendered map to `ShortcutList`.
 * Recording, conflict feedback and the reset confirmation arrive in B3~B5.
 */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import PageShell from "../../../layouts/PageShell";
import type { ShortcutActionId } from "../../../shortcuts/actions";
import {
  createDefaultConfig,
  createLocalStorageStore,
  hasCustomizations,
  loadShortcutConfig,
  notifyShortcutsChanged,
  saveShortcutConfig,
  type ShortcutConfig,
} from "../../../shortcuts/storage";
import ShortcutList from "./ShortcutList";

export default function ShortcutsPage() {
  const { t } = useTranslation();
  const store = useMemo(() => createLocalStorageStore(), []);
  const [config, setConfig] = useState<ShortcutConfig>(() =>
    loadShortcutConfig(store.read),
  );

  const apply = (next: ShortcutConfig) => {
    saveShortcutConfig(store.write, next);
    setConfig(next);
    notifyShortcutsChanged();
  };

  const handleReset = () => {
    apply(createDefaultConfig());
  };

  const handleClear = (id: ShortcutActionId) => {
    apply({ ...config, bindings: { ...config.bindings, [id]: null } });
  };

  const handleCommit = (id: ShortcutActionId, accel: string) => {
    apply({ ...config, bindings: { ...config.bindings, [id]: accel } });
  };

  return (
    <PageShell
      title={t("nav.shortcuts")}
      subtitle={t("shortcutsPage.subtitle")}
    >
      <ShortcutList
        bindings={config.bindings}
        onReset={handleReset}
        onClear={handleClear}
        onCommit={handleCommit}
        resetDisabled={!hasCustomizations(config)}
      />
    </PageShell>
  );
}
