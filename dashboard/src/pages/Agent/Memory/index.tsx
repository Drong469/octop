import { useTranslation } from "react-i18next";
import PageShell, { pageShellStyles } from "../../../layouts/PageShell";
import { useAgent } from "../../../context/AgentContext";
import { useIsMobile } from "../../../hooks/useIsMobile";
import MemoryPanel from "./MemoryPanel";

export default function MemoryPage() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { activeAgentId } = useAgent();

  return (
    <PageShell
      title={t("memory.title")}
      subtitle={t("memory.description")}
      agentScoped
      showTeams
      fill={!isMobile}
    >
      {isMobile ? (
        <MemoryPanel agentId={activeAgentId} fill={false} />
      ) : (
        <div className={pageShellStyles.fillChild}>
          <MemoryPanel agentId={activeAgentId} fill />
        </div>
      )}
    </PageShell>
  );
}
