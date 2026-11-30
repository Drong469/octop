/**
 * ToolsTabs — tools surface for Personalization:
 *   1. Built-in tools
 *   2. Plugin tools
 *
 * ACP tools tab is hidden for now; restore the commented entry and branch to
 * bring it back.
 */

import { useState } from "react";
import { Puzzle, Wrench } from "lucide-react";
import TabBar, { type TabBarItem } from "../../../components/TabLabel/TabBar";
// import { ACPPanel } from "../ACP";
import ToolsPanel from "./ToolsPanel";
import styles from "./ToolsTabs.module.less";

type ToolsTab = "builtin" | "plugin";

const TOOL_TABS: TabBarItem<ToolsTab>[] = [
  { key: "builtin", labelKey: "toolSettings.tabs.builtin", icon: Wrench },
  { key: "plugin", labelKey: "toolSettings.tabs.plugin", icon: Puzzle },
  // ACP 协作工具入口隐藏（功能保留）：恢复时取消本行注释。
  // { key: "acp", labelKey: "toolSettings.tabs.acp", icon: Share2 },
];

interface ToolsTabsProps {
  agentId: string | null;
}

export default function ToolsTabs({ agentId }: ToolsTabsProps) {
  const [activeTab, setActiveTab] = useState<ToolsTab>("builtin");

  return (
    <div className={styles.toolsTabs}>
      <TabBar tabs={TOOL_TABS} activeKey={activeTab} onChange={setActiveTab} />

      <div className={styles.toolsTabsContent}>
        {activeTab === "builtin" ? (
          <ToolsPanel agentId={agentId} source="builtin" />
        ) : (
          <ToolsPanel agentId={agentId} source="plugin" />
        )}
      </div>
    </div>
  );
}
