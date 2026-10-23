import { useTranslation } from "react-i18next";
import PageShell, { pageShellStyles } from "../../../layouts/PageShell";
import { useAgent } from "../../../context/AgentContext";
import { useIsMobile } from "../../../hooks/useIsMobile";
import ChannelsPanel from "./ChannelsPanel";

export default function ChannelsPage() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { activeAgentId } = useAgent();

  return (
    <PageShell
      title={t("channels.title")}
      subtitle={t("channels.pageSubtitle")}
      agentScoped
      showTeams
      fill={!isMobile}
    >
      <div className={pageShellStyles.fillChild}>
        <ChannelsPanel agentId={activeAgentId} />
      </div>
    </PageShell>
  );
}
