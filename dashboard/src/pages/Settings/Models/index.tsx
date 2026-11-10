/**
 * Models — admin-only provider management page.
 *
 * Admins can create, edit, enable/disable, test, and delete providers.
 * All providers are globally available to every agent.
 *
 * Layout:
 *  1. Preset providers (from /providers/presets) — shows configured ones via
 *     ProviderCard, unconfigured ones as "click to set up" cards.
 *  2. Custom providers — any configured provider whose name doesn't match a preset.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Divider, Empty, Space, Tabs, Typography } from "antd";
import {
  // Images,  生成模型入口隐藏（功能保留）：恢复时取消本行注释。
  MessageSquareText,
  Mic2,
  Plus,
  RefreshCw,
  // Search,  搜索引擎入口隐藏（功能保留）：恢复时取消本行注释。
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import PageShell from "../../../layouts/PageShell";
import { useCurrentUser } from "../../../hooks/useCurrentUser";
import { userCan } from "../../../utils/permissions";
import { useProviders, type ProviderRow } from "./useProviders";
import {
  groupPresets,
  isLocalPreset,
  isLocalProviderRow,
  isPresetProvider,
} from "./presetUtils";
import type { ProviderPreset } from "./useProviders";
import {
  ActiveModelPool,
  LoadingState,
  ProviderCard,
  ProviderConfigModal,
} from "./components";
import { PresetProviderSelect } from "./components/preset/PresetProviderSelect";
import { LocalPresetTab } from "./components/preset/LocalPresetTab";
import { ProviderFormPanel } from "./components/forms/ProviderFormPanel";
import styles from "./index.module.less";
import { MediaGenerationSettingsPanel } from "../MediaGeneration";
import { VoiceSettingsPanel } from "../Voice";
import { SearchSettingsPanel } from "../SearchConfig";

type ModelCategory = "chat" | "generation" | "voice" | "search";

function resolveModelCategory(
  requestedTab: string | null,
  canChat: boolean,
  canProviders: boolean,
  canVoice: boolean,
  canSearch: boolean,
): ModelCategory {
  // 生成模型 / 搜索引擎入口隐藏（功能保留）：旧链接带回的 ?tab= 一律回落。
  // 恢复入口时删除本段。
  if (requestedTab === "generation" || requestedTab === "search") {
    return canChat ? "chat" : "voice";
  }
  if (requestedTab === "generation" && canProviders) return "generation";
  if (requestedTab === "voice" && canVoice) return "voice";
  if (requestedTab === "search" && canSearch) return "search";
  if ((requestedTab === "chat" || requestedTab === null) && canChat) {
    return "chat";
  }
  if (canChat) return "chat";
  if (canVoice) return "voice";
  if (canSearch) return "search";
  if (canProviders) return "generation";
  return "chat";
}

const { Title } = Typography;

export default function ModelsPage() {
  const { t } = useTranslation();
  const user = useCurrentUser();
  const canProviders = userCan(user, "providers");
  const canOllama = userCan(user, "ollama_models");
  const canOnnx = userCan(user, "onnx_models");
  const canVoice = userCan(user, "voice");
  const canSearch = userCan(user, "search");
  const canChat = canProviders || canOllama || canOnnx;
  const {
    providers,
    presets,
    resolvedModels,
    activeModel,
    modelReasoning,
    loading,
    error,
    fetchAll,
  } = useProviders();
  const [hoveredCard, setHoveredCard] = useState<string | null>(null);
  const [inlineForm, setInlineForm] = useState<
    { mode: "preset"; preset: ProviderPreset } | { mode: "custom" } | null
  >(null);
  const [editProvider, setEditProvider] = useState<ProviderRow | null>(null);
  /** 从可用模型池点「编辑」时指定的模型；为 null 表示只打开供应商配置。 */
  const [editModelId, setEditModelId] = useState<string | null>(null);
  /** 每次点「编辑」都 +1，保证同一个模型重复点也能重新展开。 */
  const [editNonce, setEditNonce] = useState(0);
  const inlinePanelRef = useRef<HTMLDivElement | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // 007 follow-up: no "unsaved changes" prompt anywhere — the panel has its
  // own cancel button, and switching a preset/provider is an explicit gesture
  // too (user decision 2026-10-19).
  const closeInline = () => setInlineForm(null);
  const openInline = (
    next: { mode: "preset"; preset: ProviderPreset } | { mode: "custom" },
  ) => {
    setEditProvider(null);
    setInlineForm(next);
  };
  const openEditProvider = (provider: ProviderRow) => {
    setInlineForm(null);
    setEditProvider(provider);
    setEditModelId(null);
  };
  /** 模型池的「编辑」：打开同一块面板，并直接落到该模型的编辑表单。 */
  const openEditModel = (providerId: number, modelId: string) => {
    const provider = providers.find((p) => p.id === providerId);
    if (!provider) return;
    setInlineForm(null);
    setEditProvider(provider);
    setEditModelId(modelId);
    setEditNonce((n) => n + 1);
  };

  // Bring the inline config/edit panel into view as soon as it opens — the
  // panel renders below the preset section, so without this the user has to
  // scroll down to notice anything happened.
  // 从模型池点「编辑」时不走这里：面板内的编辑器会一次性把表单定位到终点，
  // 两段动画叠在一起才会出现「先闪一下再滑一下」。
  useEffect(() => {
    if (!inlineForm && !editProvider) return;
    if (editModelId) return;
    const raf = requestAnimationFrame(() => {
      inlinePanelRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [inlineForm, editProvider, editModelId]);
  const modelCategory = resolveModelCategory(
    searchParams.get("tab"),
    canChat,
    canProviders,
    canVoice,
    canSearch,
  );
  const setModelCategory = (next: string) => {
    const updated = new URLSearchParams(searchParams);
    if (next === "generation" || next === "voice" || next === "search") {
      updated.set("tab", next);
    } else updated.delete("tab");
    setSearchParams(updated, { replace: true });
  };

  const cloudPresets = useMemo(
    () => presets.filter((p) => !isLocalPreset(p)),
    [presets],
  );
  const localPresets = useMemo(
    () =>
      groupPresets(
        presets.filter((p) => {
          if (!isLocalPreset(p)) return false;
          if (p.id === "onnx") return canOnnx;
          if (p.id === "ollama") return canOllama;
          if (p.id === "llama-cpp") return canProviders;
          return canOllama || canOnnx || canProviders;
        }),
      ),
    [presets, canOllama, canOnnx, canProviders],
  );
  const showCloudTab = canProviders;
  const showLocalTab =
    (canOllama || canOnnx || canProviders) &&
    (localPresets.grouped.length > 0 || localPresets.ungrouped.length > 0);
  const showPresetSection = showCloudTab || showLocalTab;

  /** Flattened local preset list for the local runtime dropdown. */
  const localPresetList = useMemo<ProviderPreset[]>(
    () => [
      ...localPresets.grouped.flatMap((g) => g.presets),
      ...localPresets.ungrouped,
    ],
    [localPresets],
  );

  // Configured cloud presets stay visible as full cards (enable switch,
  // test/edit/delete entry points); only the unconfigured 19-card grid is
  // replaced by the dropdown. Local runtimes render via LocalPresetTab.
  const configuredCloudRows = useMemo(
    () =>
      providers.filter(
        (p) => isPresetProvider(p, presets) && !isLocalProviderRow(p),
      ),
    [providers, presets],
  );

  // Custom providers: configured rows not already shown under a preset card
  const customProviders = useMemo<ProviderRow[]>(() => {
    return providers
      .filter((p) => !isPresetProvider(p, presets))
      .sort((a, b) => {
        if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
        return a.id - b.id;
      });
  }, [providers, presets]);

  const hasContent = presets.length > 0 || providers.length > 0;

  return (
    <PageShell
      title={t("pageShell.models.title")}
      subtitle={t("pageShell.models.subtitle")}
      actions={
        modelCategory === "chat" ? (
          <Space>
            <Button
              icon={<RefreshCw size={14} />}
              onClick={() => void fetchAll()}
            >
              {t("common.refresh")}
            </Button>
          </Space>
        ) : null
      }
    >
      <Tabs
        activeKey={modelCategory}
        onChange={setModelCategory}
        items={[
          ...(canChat
            ? [
                {
                  key: "chat",
                  label: (
                    <Space className={styles.modelTabLabel} size={6}>
                      <MessageSquareText size={15} />
                      {t("models.chatModelsTab")}
                    </Space>
                  ),
                },
              ]
            : []),
          // 生成模型入口隐藏（功能保留）：`MediaGenerationSettingsPanel` 渲染分支、
          // `?tab=generation` 处理与设置页 `/settings/media-generation` 均未删除。
          // 恢复时取消本段注释，并恢复顶部 `Images` import。
          // ...(canProviders
          //   ? [
          //       {
          //         key: "generation",
          //         label: (
          //           <Space className={styles.modelTabLabel} size={6}>
          //             <Images size={15} />
          //             {t("models.generationModelsTab")}
          //           </Space>
          //         ),
          //       },
          //     ]
          //   : []),
          ...(canVoice
            ? [
                {
                  key: "voice",
                  label: (
                    <Space className={styles.modelTabLabel} size={6}>
                      <Mic2 size={15} />
                      {t("models.voiceModelsTab")}
                    </Space>
                  ),
                },
              ]
            : []),
          // 搜索引擎入口隐藏（功能保留）：`SearchSettingsPanel` 渲染分支、
          // `?tab=search` 处理与设置页 `/settings/search` 均未删除。
          // 恢复时取消本段注释，并恢复顶部 `Search` import。
          // ...(canSearch
          //   ? [
          //       {
          //         key: "search",
          //         label: (
          //           <Space className={styles.modelTabLabel} size={6}>
          //             <Search size={15} />
          //             {t("models.searchModelsTab")}
          //           </Space>
          //         ),
          //       },
          //     ]
          //   : []),
        ]}
      />
      {modelCategory === "generation" ? (
        <MediaGenerationSettingsPanel />
      ) : modelCategory === "voice" ? (
        <VoiceSettingsPanel />
      ) : modelCategory === "search" ? (
        <SearchSettingsPanel />
      ) : loading ? (
        <LoadingState message={t("models.loadingProviders")} />
      ) : error ? (
        <LoadingState message={error} error onRetry={() => void fetchAll()} />
      ) : !hasContent ? (
        <Empty description={t("models.noProvidersHint")} />
      ) : (
        <>
          <ActiveModelPool
            resolvedModels={resolvedModels}
            activeModel={activeModel}
            modelReasoning={modelReasoning}
            providers={providers}
            onSaved={fetchAll}
            onEditModel={canProviders ? openEditModel : undefined}
          />

          <Divider style={{ margin: "24px 0" }} />

          {showPresetSection && (
            <>
              <Title level={5} style={{ marginBottom: 12 }}>
                {t("models.presetProviders")}
              </Title>
              <Tabs
                items={[
                  showCloudTab
                    ? {
                        key: "cloud",
                        label: t("models.presetCloud"),
                        children: (
                          <>
                            <PresetProviderSelect
                              cloudPresets={cloudPresets}
                              providers={providers}
                              onSelectPreset={(preset) =>
                                openInline({ mode: "preset", preset })
                              }
                              onEditConfigured={openEditProvider}
                            />
                            {configuredCloudRows.length > 0 && (
                              <div
                                className={styles.providerCards}
                                style={{ marginTop: 16 }}
                              >
                                {configuredCloudRows.map((provider) => (
                                  <ProviderCard
                                    key={provider.id}
                                    provider={provider}
                                    onSaved={fetchAll}
                                    isHover={
                                      hoveredCard === String(provider.id)
                                    }
                                    onMouseEnter={() =>
                                      setHoveredCard(String(provider.id))
                                    }
                                    onMouseLeave={() => setHoveredCard(null)}
                                    apiPrefix="/admin/providers"
                                    onEdit={openEditProvider}
                                  />
                                ))}
                              </div>
                            )}
                          </>
                        ),
                      }
                    : null,
                  showLocalTab
                    ? {
                        key: "local",
                        label: t("models.presetLocal"),
                        children: (
                          <LocalPresetTab
                            presets={localPresetList}
                            providers={providers}
                            onSaved={fetchAll}
                            onEditProvider={openEditProvider}
                          />
                        ),
                      }
                    : null,
                ].filter((item) => item !== null)}
              />
            </>
          )}

          {/* Inline edit panel sits between the preset section and custom
              providers so both tabs (cloud and local) can open it — local
              users may not hold the providers permission block below. */}
          {editProvider && (
            <div ref={inlinePanelRef} style={{ marginTop: 16 }}>
              <ProviderConfigModal
                key={`${editProvider.id}:${editModelId ?? ""}`}
                provider={editProvider}
                inline
                focusModelId={editModelId}
                focusNonce={editNonce}
                onClose={() => {
                  setEditProvider(null);
                  setEditModelId(null);
                }}
                onSaved={fetchAll}
                apiPrefix="/admin/providers"
              />
            </div>
          )}

          {canProviders && (
            <>
              {(presets.length > 0 || customProviders.length > 0) && (
                <Divider style={{ margin: "20px 0" }} />
              )}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 12,
                }}
              >
                <Title level={5} style={{ margin: 0 }}>
                  {t("models.customProviders")}
                </Title>
                <Button
                  type="primary"
                  size="small"
                  icon={<Plus size={13} />}
                  onClick={() => openInline({ mode: "custom" })}
                >
                  {t("models.addCustomProvider")}
                </Button>
              </div>
              {inlineForm && (
                <div ref={inlinePanelRef} style={{ marginBottom: 16 }}>
                  <ProviderFormPanel
                    key={
                      inlineForm.mode === "preset"
                        ? inlineForm.preset.id
                        : "custom"
                    }
                    title={
                      inlineForm.mode === "preset"
                        ? t("models.configurePresetTitle", {
                            name: inlineForm.preset.name,
                          })
                        : t("models.addCustomProvider")
                    }
                    initialValues={
                      inlineForm.mode === "preset"
                        ? {
                            name: inlineForm.preset.name,
                            kind:
                              inlineForm.preset.protocol === "anthropic"
                                ? "anthropic"
                                : "openai",
                            base_url: inlineForm.preset.base_url,
                          }
                        : undefined
                    }
                    apiPrefix="/admin/providers"
                    setActiveOnSave
                    onCancel={closeInline}
                    onSaved={fetchAll}
                  />
                </div>
              )}

              {customProviders.length > 0 ? (
                <div className={styles.providerCards}>
                  {customProviders.map((p) => (
                    <ProviderCard
                      key={p.id}
                      provider={p}
                      onSaved={fetchAll}
                      isHover={hoveredCard === String(p.id)}
                      onMouseEnter={() => setHoveredCard(String(p.id))}
                      onMouseLeave={() => setHoveredCard(null)}
                      apiPrefix="/admin/providers"
                      onEdit={openEditProvider}
                    />
                  ))}
                </div>
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={t("models.noCustomProvidersHint")}
                />
              )}
            </>
          )}
        </>
      )}
    </PageShell>
  );
}
