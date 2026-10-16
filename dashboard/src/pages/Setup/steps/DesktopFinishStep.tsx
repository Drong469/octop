import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, Space, Spin, Typography } from "antd";
import { useTranslation } from "react-i18next";

import {
  wizardApi,
  wizardSession,
  resolveSetupProbeToken,
} from "../wizardClient";
import type { ProviderDraft } from "../wizardClient";

const { Text } = Typography;

interface Props {
  providerDraft: ProviderDraft | null;
}

/**
 * Desktop-mode finish: the user is already logged in via desktop auto-login,
 * so there is no admin login step — just apply the (optional) provider draft
 * and enter the app. Skipped model config passes ``providerDraft: null``.
 */
export default function DesktopFinishStep({ providerDraft }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [running, setRunning] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const wizardToken = await resolveSetupProbeToken();
        if (!wizardToken) throw new Error(t("wizard.sessionExpired"));
        await wizardApi.finish({ provider_draft: providerDraft }, wizardToken);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
          setRunning(false);
        }
        return;
      }
      wizardSession.clearAll();
      if (!cancelled) {
        setRunning(false);
        setTimeout(() => {
          if (!cancelled) navigate("/chat", { replace: true });
        }, 400);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [providerDraft, navigate, t]);

  if (running && !error) {
    return (
      <Space direction="vertical" align="center" style={{ width: "100%" }}>
        <Spin />
        <Text type="secondary">{t("wizard.finish.running")}</Text>
      </Space>
    );
  }

  return (
    <Space direction="vertical" style={{ width: "100%" }} size="middle">
      {error && <Alert type="warning" showIcon message={error} />}
      <Button
        type="primary"
        block
        onClick={() => {
          wizardSession.clearAll();
          navigate("/login", { replace: true });
        }}
      >
        {t("wizard.finish.fallbackToLogin")}
      </Button>
    </Space>
  );
}
