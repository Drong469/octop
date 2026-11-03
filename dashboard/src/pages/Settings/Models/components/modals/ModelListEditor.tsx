/**
 * ModelListEditor — edit the draft models list for a provider.
 *
 * Mutations stay local until the parent modal saves (PATCH full models array).
 * Connectivity tests still hit the live provider endpoint.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { App, Button, Form, Input, Radio, Select, Switch, Tooltip } from "antd";

import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { request } from "../../../../../api/request";
import {
  DEFAULT_REASONING_ADAPTER,
  inferReasoningAdapter,
} from "../../../../../api/reasoningAdapter";
import type { ProviderRow, ProviderModel } from "../../useProviders";
import { isEmbeddingModel } from "../../useProviders";
import { isOnnxProviderRow } from "../../presetUtils";
import { ModelMetaTags } from "../../modelMeta";
import { TokenCountInput } from "@/components/TokenCountInput";
import styles from "../../index.module.less";

/** Common context-window sizes (absolute tokens). */
const CONTEXT_WINDOW_PRESETS = [
  8_000, 32_000, 64_000, 128_000, 200_000, 1_000_000,
] as const;

/** Common max-output sizes (absolute tokens). */
const MAX_TOKENS_PRESETS = [
  4_000, 8_000, 16_000, 32_000, 64_000, 128_000,
] as const;

const DEFAULT_CONTEXT_WINDOW = 128_000;

export interface LocalModelDownloadControl {
  /** Model ids already present on disk / in the local runtime. */
  downloadedIds: ReadonlySet<string> | readonly string[];
  /** Model ids currently downloading. */
  downloadingIds?: ReadonlySet<string> | readonly string[];
  onDownload: (modelId: string) => void;
  /** When true, enable switch is locked until the model is downloaded. */
  requireDownloadToEnable?: boolean;
}

interface ModelListEditorProps {
  provider: ProviderRow;
  models: ProviderModel[];
  onModelsChange: (models: ProviderModel[]) => void;
  /** Persist immediately (edit drawer); omitted while creating a provider. */
  onCommitModels?: (models: ProviderModel[]) => void;
  /** API path prefix for test. Defaults to "/providers". */
  apiPrefix?: string;
  canTest?: boolean;
  /** 从模型池直接点「编辑」进来时，列表就绪后自动进入该模型的编辑态。 */
  initialEditingModelId?: string | null;
  /** 每次点击都 +1：同一个模型重复点也要重新展开并滚动。 */
  focusNonce?: number;
  localDownload?: LocalModelDownloadControl;
  onTestModel?: (
    modelId: string,
    modelName: string,
  ) => Promise<{ ok: boolean; latency_ms?: number; error?: string }>;
}

const INPUT_TYPE_OPTIONS = [
  { value: "text", label: "inputTypeText" as const },
  { value: "image", label: "inputTypeImage" as const },
  { value: "audio", label: "inputTypeAudio" as const },
];

export function ModelListEditor({
  provider,
  models,
  onModelsChange,
  onCommitModels,
  apiPrefix = "/providers",
  canTest,
  initialEditingModelId,
  focusNonce = 0,
  localDownload,
  onTestModel,
}: ModelListEditorProps) {
  const { t } = useTranslation();
  const { modal, message } = App.useApp();
  const downloadedSet = (() => {
    if (!localDownload) return null;
    const raw = localDownload.downloadedIds;
    return raw instanceof Set ? raw : new Set(raw);
  })();
  const downloadingSet = (() => {
    if (!localDownload?.downloadingIds) return new Set<string>();
    const raw = localDownload.downloadingIds;
    return raw instanceof Set ? raw : new Set(raw);
  })();
  const requireDownload = !!localDownload?.requireDownloadToEnable;
  const [adding, setAdding] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  // Both sections open by default: the capability fields are the point of this
  // form, and hiding them behind two collapsed headers made every edit a
  // two-click detour. Users can still collapse them.
  const [showAdvanced, setShowAdvanced] = useState(true);
  // The protocol picker stays folded: the default is inferred from BASE URL and
  // almost nobody needs to override it.
  const [showReasoningProtocol, setShowReasoningProtocol] = useState(false);
  const [testingIds, setTestingIds] = useState<Set<string>>(new Set());
  const [testResults, setTestResults] = useState<
    Map<string, "success" | "failure">
  >(new Map());
  const [testingForm, setTestingForm] = useState(false);
  const [form] = Form.useForm();
  const formAnchorRef = useRef<HTMLDivElement>(null);
  // Set once the user picks a protocol by hand, so the BASE URL heuristic stops
  // overwriting their choice.
  const adapterTouchedRef = useRef(false);
  const baseUrlValue = Form.useWatch("base_url", form);
  // New models follow the BASE URL; existing ones keep what they were saved
  // with, and a manual pick wins from then on.
  useEffect(() => {
    if (!adding || adapterTouchedRef.current) {
      return;
    }
    form.setFieldValue(
      "reasoning_adapter",
      inferReasoningAdapter(baseUrlValue ?? ""),
    );
  }, [adding, baseUrlValue, form]);
  const isOnnx = isOnnxProviderRow(provider);
  const purposeValue = Form.useWatch("purpose", form);
  const embeddingOn = isOnnx || purposeValue === "embedding";

  /** Every model mutation goes through here: update the draft, and persist it
   *  right away when the parent supports it (edit drawer only). */
  const applyModels = (next: ProviderModel[]) => {
    onModelsChange(next);
    onCommitModels?.(next);
  };

  const handleToggleEnabled = (
    modelId: string,
    _modelName: string,
    enabled: boolean,
  ) => {
    if (
      enabled &&
      requireDownload &&
      downloadedSet &&
      !downloadedSet.has(modelId)
    ) {
      message.warning(t("models.downloadBeforeEnable"));
      return;
    }
    applyModels(models.map((m) => (m.id === modelId ? { ...m, enabled } : m)));
  };

  const handleRemoveModel = (modelId: string, modelName: string) => {
    modal.confirm({
      title: t("models.removeModel"),
      content: t("models.removeModelConfirm", {
        name: modelName,
        provider: provider.name,
      }),
      okText: t("common.delete"),
      okButtonProps: { danger: true },
      cancelText: t("common.cancel"),
      onOk: () => {
        applyModels(models.filter((m) => m.id !== modelId));
        if (editingModelId === modelId) resetForm();
        message.success(t("models.modelRemoved", { name: modelName }));
      },
    });
  };

  /** Single rule for every test entry point: ONNX is always an embedding
   *  runtime, the form's current purpose wins while editing, otherwise the
   *  saved model flag decides which endpoint the probe should hit. */
  const resolveIsEmbedding = (modelId: string): boolean => {
    if (isOnnx) return true;
    const inForm = adding || editingModelId === modelId;
    const purpose = inForm ? form.getFieldValue("purpose") : undefined;
    if (typeof purpose === "string") return purpose === "embedding";
    return isEmbeddingModel(models.find((m) => m.id === modelId));
  };

  const runTest = async (
    modelId: string,
    modelName: string,
  ): Promise<{ ok: boolean; latency_ms?: number; error?: string }> => {
    if (onTestModel) {
      return onTestModel(modelId, modelName);
    }
    const isEmbedding = resolveIsEmbedding(modelId);
    return request<{
      ok: boolean;
      latency_ms?: number;
      error?: string;
    }>(`${apiPrefix}/${provider.id}/test`, {
      method: "POST",
      body: JSON.stringify({ model_id: modelId, embedding: isEmbedding }),
    });
  };

  const handleTestModel = async (modelId: string, modelName: string) => {
    setTestingIds((prev) => new Set(prev).add(modelId));
    try {
      const result = await runTest(modelId, modelName);
      if (result.ok) {
        message.success(
          t("models.testSuccess", {
            name: modelName,
            time: result.latency_ms ?? 0,
          }),
        );
        setTestResults((prev) => new Map(prev).set(modelId, "success"));
      } else {
        message.error(
          t("models.testFailed", { error: result.error ?? "unknown" }),
        );
        setTestResults((prev) => new Map(prev).set(modelId, "failure"));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      message.error(t("models.testFailed", { error: msg }));
      setTestResults((prev) => new Map(prev).set(modelId, "failure"));
    } finally {
      setTestingIds((prev) => {
        const next = new Set(prev);
        next.delete(modelId);
        return next;
      });
      setTimeout(() => {
        setTestResults((prev) => {
          const next = new Map(prev);
          next.delete(modelId);
          return next;
        });
      }, 2000);
    }
  };

  const handleTestFormModel = async () => {
    const modelId = (form.getFieldValue("id") as string | undefined)?.trim();
    if (!modelId) {
      message.warning(t("models.modelIdLabel"));
      return;
    }
    if (!(canTest ?? !!provider.api_key)) {
      message.warning(t("models.testRequiresAuth"));
      return;
    }
    setTestingForm(true);
    try {
      const result = await runTest(modelId, modelId);
      const modelName =
        (form.getFieldValue("name") as string | undefined)?.trim() || modelId;
      if (result.ok) {
        message.success(
          t("models.testSuccess", {
            name: modelName,
            time: result.latency_ms ?? 0,
          }),
        );
      } else {
        message.error(
          t("models.testFailed", { error: result.error ?? "unknown" }),
        );
      }
    } catch (err) {
      message.error(t("models.testFailed", { error: String(err) }));
    } finally {
      setTestingForm(false);
    }
  };

  const buildModelEntry = (values: Record<string, unknown>): ProviderModel => {
    const id = (values.id as string).trim();
    const name = (values.name as string | undefined)?.trim() || id;
    const isOnnx = isOnnxProviderRow(provider);
    const embedding = isOnnx || values.purpose === "embedding";
    const entry: ProviderModel = {
      id,
      name,
      enabled: true,
      input: ["text"],
      thinking: null,
    };
    if (embedding) {
      entry.embedding = true;
      entry.task = "embedding";
      return entry;
    }
    if (values.input != null) {
      entry.input = (values.input as string[] | undefined) || ["text"];
    }
    if (values.context_window != null)
      entry.context_window = values.context_window as number;
    if (values.max_tokens != null)
      entry.max_tokens = values.max_tokens as number;
    if (values.reasoning != null) entry.reasoning = values.reasoning as boolean;
    if (values.reasoning === true) {
      const efforts = (values.reasoning_efforts as string[] | undefined) || [];
      entry.reasoning_config = {
        supported: true,
        toggle: values.reasoning_toggle !== false,
        default_mode:
          (values.reasoning_default_mode as "auto" | "enabled" | "disabled") ||
          "auto",
        efforts,
        default_effort:
          (values.reasoning_default_effort as string | undefined) || null,
        effort_type:
          (values.reasoning_effort_type as "enum" | "token_budget") || "enum",
        adapter:
          (values.reasoning_adapter as
            | "status_only"
            | "thinking"
            | "thinking_nested_effort"
            | "openai_reasoning_effort"
            | "anthropic_adaptive"
            | "anthropic_budget"
            | "dashscope"
            | "openrouter") || "thinking",
      };
    }
    return entry;
  };

  const handleAddModel = async () => {
    try {
      const values = await form.validateFields();
      const entry = buildModelEntry(values as Record<string, unknown>);
      if (models.some((m) => m.id === entry.id)) {
        message.error(t("models.initialModelDuplicate", { name: entry.id }));
        return;
      }
      if (requireDownload) {
        entry.enabled = false;
      }
      applyModels([...models, entry]);
      message.success(t("models.modelAdded", { name: entry.name }));
      resetForm();
    } catch (err) {
      if (err && typeof err === "object" && "errorFields" in err) return;
    }
  };

  const handleEditModel = async () => {
    if (!editingModelId) return;
    try {
      const values = await form.validateFields();
      const entry = buildModelEntry(values as Record<string, unknown>);
      const existing = models.find((m) => m.id === editingModelId);
      if (existing) {
        entry.enabled = existing.enabled;
      }
      applyModels(models.map((m) => (m.id === editingModelId ? entry : m)));
      message.success(t("models.modelUpdated", { name: entry.name }));
      resetForm();
    } catch (err) {
      if (err && typeof err === "object" && "errorFields" in err) return;
    }
  };

  const startEditing = (model: ProviderModel & Record<string, unknown>) => {
    setAdding(false);
    setEditingModelId(model.id);
    form.setFieldsValue({
      id: model.id,
      name: model.name,
      context_window:
        (model as Record<string, unknown>).context_window ?? undefined,
      max_tokens: (model as Record<string, unknown>).max_tokens ?? undefined,
      reasoning: (model as Record<string, unknown>).reasoning ?? undefined,
      reasoning_toggle: model.reasoning_config?.toggle ?? true,
      reasoning_efforts: model.reasoning_config?.efforts ?? [],
      reasoning_default_mode: model.reasoning_config?.default_mode ?? "auto",
      reasoning_default_effort:
        model.reasoning_config?.default_effort ?? undefined,
      reasoning_effort_type: model.reasoning_config?.effort_type ?? "enum",
      reasoning_adapter:
        model.reasoning_config?.adapter ?? DEFAULT_REASONING_ADAPTER,
      input: model.input ?? ["text"],
      purpose: Boolean(model.embedding || model.task === "embedding")
        ? "embedding"
        : "chat",
    });
    setShowAdvanced(true);
    setShowReasoningProtocol(false);
  };

  const startAdding = () => {
    setEditingModelId(null);
    form.resetFields();
    setAdding(true);
    setShowAdvanced(true);
    setShowReasoningProtocol(false);
    adapterTouchedRef.current = false;
    form.setFieldsValue({
      purpose: "chat",
      context_window: DEFAULT_CONTEXT_WINDOW,
      input: ["text"],
    });
  };

  const resetForm = () => {
    setAdding(false);
    setEditingModelId(null);
    setShowAdvanced(false);
    setShowReasoningProtocol(false);
    form.resetFields();
  };

  const isEditing = editingModelId !== null;
  const isFormVisible = adding || isEditing;
  const hasApiKey = canTest ?? !!provider.api_key;

  // 模型池点进来的「编辑」：等列表就绪后进入该模型的编辑态。
  // `focusNonce` 每次点击都 +1，所以同一个模型再点一次也会重新展开并滚动
  // （面板不重建，用户已改过的字段会被重新填回保存值）。
  // 模型已不存在时静默跳过，面板仍按默认（列表 + 新增）打开。
  const appliedNonceRef = useRef(-1);
  useEffect(() => {
    if (!initialEditingModelId) return;
    if (appliedNonceRef.current === focusNonce) return;
    const target = models.find((m) => m.id === initialEditingModelId);
    // 列表还没就绪时不记账，等 models 到位再应用。
    if (!target) return;
    appliedNonceRef.current = focusNonce;
    startEditing(target as ProviderModel & Record<string, unknown>);
  }, [initialEditingModelId, focusNonce, models]);

  useEffect(() => {
    if (!isFormVisible) return;
    const el = formAnchorRef.current;
    if (!el) return;
    const frame = window.requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isFormVisible, editingModelId, adding, focusNonce]);

  // 进入时按「启用优先」排一次序，之后冻结：切换开关时行不会当场跳位。
  // 需要重排时关闭再打开面板即可（编辑用的是 destroyOnHidden 的 Drawer）。
  const entryOrderRef = useRef<string[] | null>(null);
  if (entryOrderRef.current === null && models.length > 0) {
    entryOrderRef.current = [...models]
      .sort((a, b) => Number(b.enabled !== false) - Number(a.enabled !== false))
      .map((m) => m.id);
  }

  const filteredModels = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const matched = query
      ? models.filter(
          (m) =>
            m.id.toLowerCase().includes(query) ||
            m.name.toLowerCase().includes(query),
        )
      : models;
    const order = entryOrderRef.current;
    if (!order) return matched;
    const rank = new Map(order.map((id, index) => [id, index]));
    return [...matched].sort(
      (a, b) =>
        (rank.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
        (rank.get(b.id) ?? Number.MAX_SAFE_INTEGER),
    );
  }, [models, searchQuery]);

  return (
    <div>
      {models.length > 0 && (
        <Input
          allowClear
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          prefix={<Search size={14} />}
          placeholder={t("models.searchModelsPlaceholder")}
          style={{ marginTop: 12 }}
        />
      )}
      <div className={styles.modelList}>
        {models.length === 0 ? (
          <div className={styles.modelListEmpty}>{t("models.noModels")}</div>
        ) : filteredModels.length === 0 ? (
          <div className={styles.modelListEmpty}>
            {t("models.noMatchingModels")}
          </div>
        ) : (
          filteredModels.map((m) => {
            const isCurrentEditing = editingModelId === m.id;
            const isEnabled = m.enabled !== false;
            const isTesting = testingIds.has(m.id);
            const isDownloaded = downloadedSet ? downloadedSet.has(m.id) : true;
            const isDownloading = downloadingSet.has(m.id);
            const enableLocked = requireDownload && !isDownloaded;
            return (
              <div
                key={m.id}
                className={`${styles.modelListItem}${
                  isCurrentEditing ? ` ${styles.modelListItemEditing}` : ""
                }${!isEnabled ? ` ${styles.modelListItemDisabled}` : ""}`}
              >
                <Tooltip
                  title={
                    enableLocked ? t("models.downloadBeforeEnable") : undefined
                  }
                >
                  <Switch
                    size="small"
                    checked={isEnabled && !enableLocked}
                    disabled={enableLocked}
                    onChange={(checked) =>
                      handleToggleEnabled(m.id, m.name, checked)
                    }
                    className={styles.modelToggle}
                  />
                </Tooltip>
                <div className={styles.modelListItemInfo}>
                  <span className={styles.modelListItemName}>{m.name}</span>
                  {m.name !== m.id && (
                    <span className={styles.modelListItemId}>{m.id}</span>
                  )}
                  {localDownload && (
                    <span className={styles.modelListItemId}>
                      {isDownloaded
                        ? t("models.localModelDownloaded")
                        : t("models.notDownloaded")}
                    </span>
                  )}
                  {(m.embedding || m.task === "embedding") && (
                    <span className={styles.modelListItemId}>
                      {t("models.embeddingOnlyTag")}
                    </span>
                  )}
                  {m.embedding || m.task === "embedding" ? null : (
                    <ModelMetaTags
                      includeText
                      input={m.input}
                      context_window={m.context_window}
                      max_tokens={m.max_tokens}
                      reasoning={m.reasoning}
                    />
                  )}
                </div>
                <div className={styles.modelListItemActions}>
                  {localDownload && !isDownloaded && (
                    <Button
                      type="text"
                      size="small"
                      icon={<Download size={14} />}
                      loading={isDownloading}
                      onClick={() => localDownload.onDownload(m.id)}
                      title={t("models.localDownloadModel")}
                      style={{ marginRight: 4 }}
                    />
                  )}
                  {hasApiKey &&
                    (isTesting ? (
                      <Button
                        type="text"
                        size="small"
                        loading
                        style={{ marginRight: 4 }}
                      />
                    ) : testResults.get(m.id) === "success" ? (
                      <Check
                        size={14}
                        style={{
                          color: "#52c41a",
                          marginRight: 8,
                        }}
                      />
                    ) : testResults.get(m.id) === "failure" ? (
                      <X
                        size={14}
                        style={{
                          color: "#ff4d4f",
                          marginRight: 8,
                        }}
                      />
                    ) : (
                      <Button
                        type="text"
                        size="small"
                        icon={<Zap size={14} />}
                        onClick={() => handleTestModel(m.id, m.name)}
                        title={t("models.testConnection")}
                        style={{ marginRight: 4 }}
                      />
                    ))}
                  <Button
                    type="text"
                    size="small"
                    icon={<Pencil size={14} />}
                    title={t("models.editModel")}
                    aria-label={t("models.editModel")}
                    onClick={() =>
                      startEditing(m as ProviderModel & Record<string, unknown>)
                    }
                    disabled={isCurrentEditing}
                  />
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<Trash2 size={14} />}
                    onClick={() => handleRemoveModel(m.id, m.name)}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {isFormVisible ? (
        <div ref={formAnchorRef} className={styles.modelAddForm}>
          <Form form={form} layout="vertical" style={{ marginBottom: 0 }}>
            <Form.Item
              name="id"
              label={t("models.modelIdLabel")}
              rules={[{ required: true, message: t("models.modelIdLabel") }]}
              style={{ marginBottom: 12 }}
            >
              <Input
                placeholder={t("models.modelIdPlaceholder")}
                disabled={isEditing}
              />
            </Form.Item>
            <Form.Item
              name="name"
              label={t("models.modelNameLabel")}
              style={{ marginBottom: 12 }}
            >
              <Input placeholder={t("models.modelNamePlaceholder")} />
            </Form.Item>

            {isOnnx ? null : (
              <Form.Item
                name="purpose"
                label={t("models.modelPurpose")}
                extra={t("models.modelPurposeHint")}
                initialValue="chat"
                style={{ marginBottom: 12 }}
              >
                <Radio.Group>
                  <Radio value="chat">{t("models.purposeChat")}</Radio>
                  <Radio value="embedding">
                    {t("models.purposeEmbedding")}
                  </Radio>
                </Radio.Group>
              </Form.Item>
            )}

            {embeddingOn ? null : (
              <>
                <Form.Item
                  name="input"
                  label={t("models.inputTypes")}
                  initialValue={["text"]}
                  style={{ marginBottom: 12 }}
                >
                  <Select
                    mode="multiple"
                    allowClear
                    placeholder={t("models.inputTypes")}
                    options={INPUT_TYPE_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: t(`models.${opt.label}`),
                    }))}
                  />
                </Form.Item>

                <div style={{ display: "flex", gap: 12 }}>
                  <Form.Item
                    name="context_window"
                    label={t("models.contextWindow")}
                    extra={t("models.contextWindowHint")}
                    initialValue={DEFAULT_CONTEXT_WINDOW}
                    style={{ flex: 1, marginBottom: 12 }}
                  >
                    <TokenCountInput
                      presets={CONTEXT_WINDOW_PRESETS}
                      placeholder={t("models.contextWindowPlaceholder")}
                    />
                  </Form.Item>
                  <Form.Item
                    name="max_tokens"
                    label={t("models.maxTokens")}
                    style={{ flex: 1, marginBottom: 12 }}
                  >
                    <TokenCountInput
                      presets={MAX_TOKENS_PRESETS}
                      placeholder={t("models.maxTokensPlaceholder")}
                    />
                  </Form.Item>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    marginBottom: showAdvanced ? 8 : 12,
                  }}
                >
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0 }}
                    icon={
                      showAdvanced ? (
                        <ChevronUp size={14} />
                      ) : (
                        <ChevronDown size={14} />
                      )
                    }
                    onClick={() => setShowAdvanced(!showAdvanced)}
                  >
                    {showAdvanced
                      ? t("models.hideAdvanced")
                      : t("models.showAdvanced")}
                  </Button>
                </div>

                {showAdvanced && (
                  <div
                    style={{
                      background:
                        "var(--ant-color-fill-quaternary, rgba(0,0,0,0.02))",
                      borderRadius: 6,
                      padding: "12px 12px 4px",
                      marginBottom: 12,
                    }}
                  >
                    <Form.Item
                      name="reasoning"
                      label={t("models.reasoning")}
                      valuePropName="checked"
                      style={{ marginBottom: 10 }}
                    >
                      <Switch size="small" />
                    </Form.Item>
                    <Form.Item noStyle shouldUpdate>
                      {({ getFieldValue }) =>
                        getFieldValue("reasoning") ? (
                          <>
                            <div style={{ display: "flex", gap: 12 }}>
                              <Form.Item
                                name="reasoning_toggle"
                                label={t("models.reasoningToggle", "允许开关")}
                                extra={t("models.reasoningToggleHint")}
                                valuePropName="checked"
                                initialValue
                                style={{ flex: 1, marginBottom: 10 }}
                              >
                                <Switch size="small" />
                              </Form.Item>
                              <Form.Item
                                name="reasoning_default_mode"
                                label={t("models.reasoningDefault", "默认思考")}
                                initialValue="auto"
                                style={{ flex: 1, marginBottom: 10 }}
                              >
                                <Select
                                  options={[
                                    {
                                      value: "auto",
                                      label: t("chat.reasoningAuto", "自动"),
                                    },
                                    {
                                      value: "enabled",
                                      label: t("chat.reasoningEnabled", "开启"),
                                    },
                                    {
                                      value: "disabled",
                                      label: t(
                                        "chat.reasoningDisabled",
                                        "关闭",
                                      ),
                                    },
                                  ]}
                                />
                              </Form.Item>
                            </div>
                            <Button
                              type="link"
                              size="small"
                              style={{ padding: 0, marginBottom: 8 }}
                              icon={
                                showReasoningProtocol ? (
                                  <ChevronUp size={14} />
                                ) : (
                                  <ChevronDown size={14} />
                                )
                              }
                              onClick={() =>
                                setShowReasoningProtocol((prev) => !prev)
                              }
                            >
                              {showReasoningProtocol
                                ? t("models.hideCustomReasoning")
                                : t("models.customReasoning")}
                            </Button>
                            <>
                              <Form.Item
                                name="reasoning_efforts"
                                label={t(
                                  "models.reasoningEfforts",
                                  "支持的思考强度",
                                )}
                                style={{ marginBottom: 10 }}
                              >
                                <Select
                                  mode="tags"
                                  tokenSeparators={[","]}
                                  placeholder="low, medium, high, max, xhigh"
                                />
                              </Form.Item>
                              <div style={{ display: "flex", gap: 12 }}>
                                <Form.Item
                                  name="reasoning_default_effort"
                                  label={t(
                                    "models.reasoningDefaultEffort",
                                    "默认强度",
                                  )}
                                  style={{ flex: 1, marginBottom: 10 }}
                                >
                                  <Input placeholder="high" />
                                </Form.Item>
                                <Form.Item
                                  name="reasoning_effort_type"
                                  label={t(
                                    "models.reasoningEffortType",
                                    "强度类型",
                                  )}
                                  initialValue="enum"
                                  style={{ flex: 1, marginBottom: 10 }}
                                >
                                  <Select
                                    options={[
                                      {
                                        value: "enum",
                                        label: t(
                                          "models.reasoningEffortEnum",
                                          "强度档位",
                                        ),
                                      },
                                      {
                                        value: "token_budget",
                                        label: t(
                                          "models.reasoningEffortBudget",
                                          "Token 预算",
                                        ),
                                      },
                                    ]}
                                  />
                                </Form.Item>
                              </div>
                              {showReasoningProtocol && (
                                <Form.Item
                                  name="reasoning_adapter"
                                  label={t(
                                    "models.reasoningAdapter",
                                    "推理协议",
                                  )}
                                  initialValue={DEFAULT_REASONING_ADAPTER}
                                  style={{ marginBottom: 10 }}
                                >
                                  <Select
                                    onChange={() => {
                                      adapterTouchedRef.current = true;
                                    }}
                                    options={[
                                      {
                                        value: "status_only",
                                        label: t(
                                          "models.reasoningAdapterStatusOnly",
                                          "仅标记（始终推理）",
                                        ),
                                      },
                                      {
                                        value: "openai_reasoning_effort",
                                        label: t(
                                          "models.reasoningAdapterOpenAI",
                                          "OpenAI / Gemini / Groq",
                                        ),
                                      },
                                      {
                                        value: "anthropic_adaptive",
                                        label: t(
                                          "models.reasoningAdapterAnthropicAdaptive",
                                          "Anthropic Adaptive",
                                        ),
                                      },
                                      {
                                        value: "anthropic_budget",
                                        label: t(
                                          "models.reasoningAdapterAnthropicBudget",
                                          "Anthropic Token Budget",
                                        ),
                                      },
                                      {
                                        value: "thinking",
                                        label: t(
                                          "models.reasoningAdapterThinking",
                                          "DeepSeek / GLM / Kimi",
                                        ),
                                      },
                                      {
                                        value: "thinking_nested_effort",
                                        label: t(
                                          "models.reasoningAdapterNestedEffort",
                                          "TokenHub 嵌套强度",
                                        ),
                                      },
                                      {
                                        value: "dashscope",
                                        label: t(
                                          "models.reasoningAdapterDashScope",
                                          "DashScope / 阿里云",
                                        ),
                                      },
                                      {
                                        value: "openrouter",
                                        label: t(
                                          "models.reasoningAdapterOpenRouter",
                                          "OpenRouter",
                                        ),
                                      },
                                    ]}
                                  />
                                </Form.Item>
                              )}
                            </>
                          </>
                        ) : null
                      }
                    </Form.Item>
                  </div>
                )}
              </>
            )}

            <div
              style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}
            >
              {hasApiKey && (
                <Button
                  size="small"
                  icon={<Zap size={14} />}
                  loading={testingForm}
                  onClick={() => void handleTestFormModel()}
                >
                  {t("models.testConnection")}
                </Button>
              )}
              <Button size="small" onClick={resetForm}>
                {t("common.cancel")}
              </Button>
              <Button
                type="primary"
                size="small"
                onClick={() =>
                  void (isEditing ? handleEditModel() : handleAddModel())
                }
              >
                {isEditing ? t("models.saveEdit") : t("models.addModel")}
              </Button>
            </div>
          </Form>
        </div>
      ) : (
        <Button
          type="dashed"
          block
          icon={<Plus size={14} />}
          onClick={startAdding}
          style={{ marginTop: 12 }}
        >
          {t("models.addModel")}
        </Button>
      )}
    </div>
  );
}
