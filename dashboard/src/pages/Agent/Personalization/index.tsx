import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Empty } from "antd";
import { Bot, Brain, IdCard, Puzzle, Sparkles, Wrench } from "lucide-react";
import PageShell, { pageShellStyles } from "../../../layouts/PageShell";
import { useAgent } from "../../../context/AgentContext";
import { useIsMobile } from "../../../hooks/useIsMobile";
import { usePathTabs } from "../../../hooks/usePathTabs";
import { isTeamAgent } from "../../../utils/teamAgent";
import SkillsTabs from "../Skills/components/SkillsTabs";
import ToolsTabs from "../Tools/ToolsTabs";
import SubagentManager from "../../Experts/components/SubagentManager";
// MBTI 入口隐藏（功能保留）：恢复时取消本行注释。
// import MBTISelector from "./components/MBTISelector";
import AgentPluginsPanel from "./components/AgentPluginsPanel";
import ProfilePanel from "./components/ProfilePanel";
import styles from "./index.module.less";

export type PersonalizationTab =
  | "profile"
  | "skills"
  | "subagents"
  | "tools"
  | "plugins"
  | "mbti";

const PERSONALIZATION_TABS = [
  "profile",
  "skills",
  "subagents",
  "tools",
  "plugins",
  // MBTI 入口隐藏，相关组件、类型与渲染分支全部保留。
  // 恢复：取消下一行注释即可。
  // "mbti",
  // 记忆已独立为设置中心「个人」分区的条目（/memory），不再作为个性化 tab。
] as const satisfies readonly PersonalizationTab[];

const TAB_ICONS = {
  profile: IdCard,
  skills: Sparkles,
  subagents: Bot,
  tools: Wrench,
  plugins: Puzzle,
  mbti: Brain,
} as const;

export default function PersonalizationPage() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { activeAgentId, agents } = useAgent();
  const activeAgent = agents.find((a) => a.agent_id === activeAgentId);

  const { activeTab, handleTabChange, isMounted } = usePathTabs({
    basePath: "/personalization",
    tabs: PERSONALIZATION_TABS,
    storageKey: "octop:personalization:tab",
    defaultTab: "profile",
  });

  const pathTabs = useMemo(
    () => ({
      value: activeTab,
      onChange: handleTabChange,
      options: PERSONALIZATION_TABS.map((value) => {
        const Icon = TAB_ICONS[value];
        return {
          value,
          label: t(`personalization.tabs.${value}`),
          icon: <Icon size={14} strokeWidth={2} />,
        };
      }),
    }),
    [activeTab, handleTabChange, t],
  );

  const pageTitle = `${t("personalization.title")} / ${t(
    `personalization.tabs.${activeTab}`,
  )}`;
  const expertOnlyBlocked = isTeamAgent(activeAgent);
  const teamNeedsExpert = t("agentSelector.teamNeedsExpert", {
    name: activeAgent?.name ?? "",
    defaultValue: "当前是团队「{{name}}」，此页请选择专家",
  });
  const expertOnly = (node: ReactNode) =>
    expertOnlyBlocked ? (
      <Empty style={{ marginTop: 24 }} description={teamNeedsExpert} />
    ) : (
      node
    );

  return (
    <PageShell
      title={pageTitle}
      subtitle={t("personalization.description")}
      agentScoped={activeTab !== "profile"}
      fill={!isMobile}
      pathTabs={pathTabs}
    >
      {activeAgent?.bridge ? (
        <Alert
          type="info"
          showIcon
          message={t("chat.remoteExpert.editBanner")}
          description={
            activeTab === "skills"
              ? t("chat.remoteExpert.editSkillPackages")
              : activeTab === "tools"
              ? t("chat.remoteExpert.editTools")
              : activeTab === "plugins"
              ? t("chat.remoteExpert.editPlugins")
              : undefined
          }
          style={{ marginBottom: 12 }}
        />
      ) : null}
      <div className={styles.panels}>
        {isMounted("profile") && (
          <div
            className={styles.panel}
            style={{ display: activeTab === "profile" ? "flex" : "none" }}
            aria-hidden={activeTab !== "profile"}
          >
            <ProfilePanel />
          </div>
        )}

        {isMounted("skills") && (
          <div
            className={styles.panel}
            style={{ display: activeTab === "skills" ? "flex" : "none" }}
            aria-hidden={activeTab !== "skills"}
          >
            {expertOnly(
              <div className={pageShellStyles.fillChild}>
                <SkillsTabs agentId={activeAgentId} />
              </div>,
            )}
          </div>
        )}

        {isMounted("tools") && (
          <div
            className={styles.panel}
            style={{ display: activeTab === "tools" ? "flex" : "none" }}
            aria-hidden={activeTab !== "tools"}
          >
            {expertOnly(
              <div className={pageShellStyles.fillChild}>
                <ToolsTabs agentId={activeAgentId} />
              </div>,
            )}
          </div>
        )}

        {isMounted("plugins") && (
          <div
            className={styles.panel}
            style={{ display: activeTab === "plugins" ? "flex" : "none" }}
            aria-hidden={activeTab !== "plugins"}
          >
            {expertOnly(
              <div className={pageShellStyles.fillChild}>
                <AgentPluginsPanel agentId={activeAgentId} />
              </div>,
            )}
          </div>
        )}

        {isMounted("subagents") && (
          <div
            className={styles.panel}
            style={{ display: activeTab === "subagents" ? "flex" : "none" }}
            aria-hidden={activeTab !== "subagents"}
          >
            {!activeAgentId || expertOnlyBlocked ? (
              <Empty
                style={{ marginTop: isMobile ? 48 : 24 }}
                description={
                  expertOnlyBlocked ? teamNeedsExpert : t("subagents.pickAgent")
                }
              />
            ) : (
              <SubagentManager
                key={activeAgentId}
                agentId={activeAgentId}
                agentState={activeAgent?.state ?? "stopped"}
                fillHeight={isMobile}
              />
            )}
          </div>
        )}

        {/* MBTI 入口隐藏。恢复：取消本注释与 PERSONALIZATION_TABS 中 "mbti"
            的注释，并恢复顶部 MBTISelector 的 import。
        {isMounted("mbti") && (
          <div
            className={styles.panel}
            style={{ display: activeTab === "mbti" ? "flex" : "none" }}
            aria-hidden={activeTab !== "mbti"}
          >
            {!activeAgentId || expertOnlyBlocked ? (
              <Empty
                style={{ marginTop: 24 }}
                description={
                  expertOnlyBlocked ? teamNeedsExpert : t("mbtiPage.pickAgent")
                }
              />
            ) : (
              <div className={pageShellStyles.fillChild}>
                <MBTISelector
                  key={activeAgentId}
                  showHeader={false}
                  showTestAction
                />
              </div>
            )}
          </div>
        )}
        */}
      </div>
    </PageShell>
  );
}
