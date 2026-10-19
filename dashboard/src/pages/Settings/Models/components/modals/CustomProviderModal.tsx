/**
 * CustomProviderModal — drawer shell around ProviderFormPanel.
 *
 * The form body lives in components/forms/ProviderFormPanel so the same form
 * also renders inline on the page (preset prefill / inline add). This wrapper
 * only exists for callers that still open a drawer.
 */
import { Drawer } from "antd";
import { useTranslation } from "react-i18next";

import { ProviderFormPanel } from "../forms/ProviderFormPanel";

interface CustomProviderModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  /** API path prefix for POST. Defaults to "/providers". */
  apiPrefix?: string;
}

export function CustomProviderModal({
  open,
  onClose,
  onSaved,
  apiPrefix = "/providers",
}: CustomProviderModalProps) {
  const { t } = useTranslation();

  return (
    <Drawer
      title={t("models.addCustomProvider")}
      open={open}
      onClose={onClose}
      destroyOnHidden
      width={560}
      placement="right"
    >
      {open && (
        <ProviderFormPanel
          onCancel={onClose}
          onSaved={onSaved}
          apiPrefix={apiPrefix}
        />
      )}
    </Drawer>
  );
}
