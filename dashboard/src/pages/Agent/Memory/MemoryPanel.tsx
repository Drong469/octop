/**
 * Embeddable memory dashboard (tabs + content). Used by the Memory page,
 * Experts MemoryCatalogDrawer, and Personalization.
 */

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Button, Empty, Segmented, Tabs } from "antd";
import type { LucideIcon } from "lucide-react";
import {
  // Bell, 主动关心入口隐藏（功能保留）：恢复时取消本行注释。
  // Heart, 情绪日记入口隐藏（功能保留）：恢复时取消本行注释。
  // Network, 记忆树入口隐藏（功能保留）：恢复 tab 时取消本行注释。
  // Inbox, 记忆沉淀入口隐藏（功能保留）：恢复 tab 时取消本行注释。
  ChevronLeft,
  LayoutDashboard,
  // MessageSquare, 对话记录入口隐藏（功能保留）：恢复 tab 时取消本行注释。
  // ScrollText, 整理记录入口隐藏（功能保留）：恢复 tab 时取消本行注释。
  Settings,
  User,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import TabLabel from "../../../components/TabLabel";

// import ConversationRecords from "./ConversationRecords"; 对话记录入口隐藏（功能保留）：恢复 tab 时取消本行注释。
import Overview from "./Overview";
import ProfileOverview from "./ProfileOverview";
import AtomsList from "./AtomsList";
import RawEventsList from "./RawEventsList";
// import EpisodesList from "./EpisodesList"; 情绪日记入口隐藏（功能保留）：恢复时取消本行注释。
// import JournalList from "./JournalList"; 整理记录入口隐藏（功能保留）：恢复 tab 时取消本行注释。
import CandidatesReview from "./CandidatesReview";
import MemoryTree from "./MemoryTree";
// import ProactiveConfig from "./ProactiveConfig"; 主动关心入口隐藏（功能保留）：恢复时取消本行注释。
import MemorySettings from "./MemorySettings";

import memoryDashboardApi from "../../../api/modules/memoryDashboard";
import styles from "./index.module.less";

type MemoryTab =
  | "overview"
  | "profile"
  | "library"
  | "episodes"
  | "candidates"
  | "journal"
  | "conversations"
  | "proactive"
  | "settings";

type LibraryView = "tree" | "atoms" | "raw";

interface TabDef {
  key: MemoryTab;
  labelKey: string;
  fallback: string;
  icon: LucideIcon;
  showPendingBadge?: boolean;
}

const TABS: TabDef[] = [
  {
    key: "overview",
    labelKey: "memory.tabs.overview",
    fallback: "概览",
    icon: LayoutDashboard,
  },
  {
    key: "profile",
    labelKey: "memory.tabs.profile",
    fallback: "用户画像",
    icon: User,
  },
  // 记忆树入口隐藏（功能保留）：只保留用户画像里的「去记忆库」入口。
  // 恢复时取消本项与 MemoryTab 类型中的 "library"。
  // {
  //   key: "library",
  //   labelKey: "memory.tabs.library",
  //   fallback: "记忆树",
  //   icon: Network,
  // },
  // 情绪日记入口隐藏（功能保留）：只服务主动关心，两者一并隐藏。
  // 恢复时取消本项与下方 case "episodes" 的注释。
  // {
  //   key: "episodes",
  //   labelKey: "memory.tabs.episodes",
  //   fallback: "情绪日记",
  //   icon: Heart,
  // },
  // 记忆沉淀入口隐藏（功能保留）：改由概览的「待处理」卡片与画像的「整理画像」进入。
  // 恢复时取消本项与下方 case "candidates" 的注释。
  // {
  //   key: "candidates",
  //   labelKey: "memory.tabs.candidates",
  //   fallback: "记忆沉淀",
  //   showPendingBadge: true,
  //   icon: Inbox,
  // },
  // 整理记录与对话记录入口隐藏（功能保留）：没有其它入口，恢复时取消两项注释。
  // {
  //   key: "journal",
  //   labelKey: "memory.tabs.journal",
  //   fallback: "整理记录",
  //   icon: ScrollText,
  // },
  // {
  //   key: "conversations",
  //   labelKey: "memory.conversationHistory",
  //   fallback: "对话记录",
  //   icon: MessageSquare,
  // },
  // 主动关心入口隐藏（功能保留，后端默认关闭）：与情绪日记联动，一并隐藏。
  // 恢复时取消本项与下方 case "proactive" 的注释。
  // {
  //   key: "proactive",
  //   labelKey: "memory.tabs.proactive",
  //   fallback: "主动关心",
  //   icon: Bell,
  // },
  {
    key: "settings",
    labelKey: "memory.tabs.settings",
    fallback: "设置",
    icon: Settings,
  },
];

export interface MemoryPanelProps {
  agentId: string | null;
  /** Stretch tabs to fill parent height (desktop PageShell / drawer). */
  fill?: boolean;
}

export default function MemoryPanel({
  agentId,
  fill = true,
}: MemoryPanelProps) {
  const { t } = useTranslation();

  const [activeTab, setActiveTab] = useState<MemoryTab>("overview");
  const [libraryView, setLibraryView] = useState<LibraryView>("tree");
  const [pendingCount, setPendingCount] = useState(0);
  /** 记忆树与记忆沉淀都不在 tab 里，记住来源页，返回时回到原处。 */
  const [returnTab, setReturnTab] = useState<MemoryTab>("overview");
  const [expandEntityId, setExpandEntityId] = useState<string | undefined>(
    undefined,
  );
  const [expandKey, setExpandKey] = useState(0);

  const openHiddenView = useCallback((tab: MemoryTab, from: MemoryTab) => {
    setReturnTab(from);
    setActiveTab(tab);
  }, []);

  const openLibrary = useCallback(
    (view: LibraryView, from: MemoryTab) => {
      setLibraryView(view);
      openHiddenView("library", from);
    },
    [openHiddenView],
  );

  useEffect(() => {
    if (!agentId) {
      setPendingCount(0);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const c = await memoryDashboardApi.statsCounts(agentId);
        if (!cancelled) setPendingCount(c.candidates_pending ?? 0);
      } catch {
        if (!cancelled) setPendingCount(0);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [agentId, activeTab]);

  const libraryContent = useMemo(() => {
    if (!agentId) return null;

    return (
      <div>
        <div className={styles.librarySwitchRow}>
          <Segmented
            value={libraryView}
            onChange={(v) => setLibraryView(v as LibraryView)}
            options={[
              {
                label: t("memory.library.viewTree", "主题视图"),
                value: "tree",
              },
              {
                label: t("memory.library.viewAtoms", "列表视图"),
                value: "atoms",
              },
              {
                label: t("memory.library.viewRaw", "原始素材"),
                value: "raw",
              },
            ]}
          />
          <span className={styles.librarySwitchHint}>
            {libraryView === "tree"
              ? t(
                  "memory.library.hintTree",
                  "按人、项目、工具等主题，分组浏览相关记忆",
                )
              : libraryView === "atoms"
              ? t(
                  "memory.library.hintAtoms",
                  "扁平展示全部记忆，可按重要程度筛选",
                )
              : t(
                  "memory.library.hintRaw",
                  "提炼前捕获的原始对话记忆（条数与「对话记录」不一一对应）",
                )}
          </span>
        </div>
        {libraryView === "tree" ? (
          <MemoryTree
            key={expandKey}
            agentId={agentId}
            initialExpandEntityId={expandEntityId}
          />
        ) : libraryView === "atoms" ? (
          <AtomsList agentId={agentId} />
        ) : (
          <RawEventsList agentId={agentId} />
        )}
      </div>
    );
  }, [agentId, expandEntityId, expandKey, libraryView, t]);

  const tabItems = useMemo(() => {
    if (!agentId) return [];

    return TABS.map((tab) => {
      const showBadge = tab.showPendingBadge && pendingCount > 0;
      const label = (
        <TabLabel icon={tab.icon}>
          {t(tab.labelKey, tab.fallback)}
          {showBadge ? (
            <span className={styles.tabBadge}>{pendingCount}</span>
          ) : null}
        </TabLabel>
      );

      let children: ReactNode = null;
      switch (tab.key) {
        case "overview":
          children = (
            <Overview
              agentId={agentId}
              onReviewCandidates={() =>
                openHiddenView("candidates", "overview")
              }
              onOpenSettings={() => setActiveTab("settings")}
              onOpenLibrary={(view) => openLibrary(view, "overview")}
            />
          );
          break;
        case "profile":
          children = (
            <ProfileOverview
              agentId={agentId}
              onReview={() => openHiddenView("candidates", "profile")}
              onViewAll={(entityId) => {
                setExpandEntityId(entityId);
                setExpandKey((k) => k + 1);
                openLibrary("tree", "profile");
              }}
            />
          );
          break;
        // case "library":
        //   children = libraryContent;
        //   break;
        // case "episodes":
        //   children = <EpisodesList agentId={agentId} />;
        //   break;
        // case "candidates":
        //   children = <CandidatesReview agentId={agentId} />;
        //   break;
        // case "journal":
        //   children = <JournalList agentId={agentId} />;
        //   break;
        // case "conversations":
        //   children = <ConversationRecords agentId={agentId} />;
        //   break;
        // case "proactive":
        //   children = (
        //     <ProactiveConfig
        //       agentId={agentId}
        //       onSwitchToEpisodes={() => setActiveTab("episodes")}
        //     />
        //   );
        //   break;
        case "settings":
          children = <MemorySettings agentId={agentId} />;
          break;
      }

      return { key: tab.key, label, children };
    });
  }, [agentId, pendingCount, t]);

  if (!agentId) {
    return (
      <Empty
        description={t("memory.noAgentSelected")}
        style={{ marginTop: 64 }}
      />
    );
  }

  // 记忆树与记忆沉淀都不在 tab 里：从统计卡片或用户画像进入，顶部给一个返回入口。
  const hiddenViewContent =
    activeTab === "library" ? (
      libraryContent
    ) : activeTab === "candidates" ? (
      <CandidatesReview agentId={agentId} />
    ) : null;

  if (hiddenViewContent) {
    return (
      <div className={styles.memoryTabs}>
        <div style={{ padding: "2px 0 10px" }}>
          <Button
            type="text"
            size="small"
            icon={<ChevronLeft size={14} />}
            onClick={() => setActiveTab(returnTab)}
          >
            {returnTab === "profile"
              ? t("memory.backToProfile", "返回用户画像")
              : t("memory.backToOverview", "返回概览")}
          </Button>
        </div>
        {hiddenViewContent}
      </div>
    );
  }

  return (
    <Tabs
      className={styles.memoryTabs}
      style={fill ? undefined : { height: "auto" }}
      activeKey={activeTab}
      onChange={(k) => setActiveTab(k as MemoryTab)}
      destroyOnHidden
      items={tabItems}
    />
  );
}
