/**
 * ProviderConfigModal — edit existing provider + manage models + Ollama support
 * (right-side drawer).
 *
 * Extends the original octop ProviderConfigModal with:
 *   - Embedded ModelListEditor for per-model enable/disable/add/delete
 *   - Ollama section (only shown when kind=openai and name/base_url suggests Ollama)
 *     with local model list, download, and delete UI
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  App,
  Button,
  Divider,
  Drawer,
  Form,
  Input,
  Modal,
  Progress,
} from "antd";

import {
  Download,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { request } from "../../../../../api/request";
import type { ProviderRow, ProviderModel } from "../../useProviders";
import { isEmbeddingModel } from "../../useProviders";
import { checkConnectionAndMaybeFetchModels } from "../../providerConnection";
import { fetchProviderModels, testProviderDraft } from "../../providerApi";
import { getProviderDocs } from "../../../../../assets/providers";
import { ollamaModelApi } from "../../../../../api/modules/ollamaModel";
import { onnxModelApi } from "../../../../../api/modules/onnxModel";
import {
  setOnnxDownloadProgressHandler,
  watchOnnxDownload,
} from "../../../../../api/modules/onnxDownloadWatcher";
import {
  isLlamaCppProviderRow,
  looksLikeOllamaProvider,
  isOnnxProviderRow,
} from "../../presetUtils";
import { containsMask, maskApiKeyFullLength } from "../../apiKeyMask";
import { expandOllamaDownloadedIds } from "../../ollamaNames";
import { ModelListEditor } from "./ModelListEditor";
import { buildDraftModel } from "../../modelDraft";
import { StreamUsageAdvanced } from "../StreamUsageAdvanced";
import { TestStreamHint } from "../TestStreamHint";
import styles from "../../index.module.less";

const POLL_INTERVAL_MS = 3000;

interface OllamaModelResponse {
  name: string;
  size: number;
  digest?: string | null;
  modified_at?: string | null;
}

interface OllamaDownloadTaskResponse {
  task_id: string;
  status: string;
  name: string;
  error?: string | null;
  result?: OllamaModelResponse | null;
}

interface ProviderConfigForm {
  base_url?: string;
  api_key?: string;
  kind: string;
  stream_usage?: boolean;
}

interface ProviderConfigModalProps {
  provider: ProviderRow;
  /** Drawer visibility. Ignored (always active) when ``inline`` is set. */
  open?: boolean;
  onClose: () => void;
  onSaved: () => void | Promise<void>;
  /** API path prefix for PATCH/test. Defaults to "/providers". */
  apiPrefix?: string;
  /** Render in-page (same panel look as the create flow) instead of a drawer. */
  inline?: boolean;
  /** 从可用模型池点「编辑」进来时，直接展开该模型的编辑表单。 */
  focusModelId?: string | null;
  /** 每次点击 +1，用于让同一模型的重复点击也能重新展开。 */
  focusNonce?: number;
}

function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

export function ProviderConfigModal({
  provider,
  open = false,
  onClose,
  onSaved,
  apiPrefix = "/providers",
  inline = false,
  focusModelId = null,
  focusNonce,
}: ProviderConfigModalProps) {
  const { t } = useTranslation();
  const { modal, message } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [testing, setTesting] = useState(false);
  const [form] = Form.useForm<ProviderConfigForm>();
  const [draftModels, setDraftModels] = useState<ProviderModel[]>([]);

  const hasApiKey = !!provider.api_key && provider.api_key.length > 0;
  const maskedApiKey = useMemo(
    () => maskApiKeyFullLength(provider.api_key),
    [provider.api_key],
  );
  const [apiKeyRevealed, setApiKeyRevealed] = useState(false);
  const isOllama = looksLikeOllamaProvider(provider);
  const isOnnx = isOnnxProviderRow(provider);
  const isLlamaCpp = isLlamaCppProviderRow(provider);
  const isLocalRuntime = isOllama || isOnnx || isLlamaCpp;
  // Drawer (open) or in-page panel (inline): either way the form is on screen.
  const isActive = inline || open;
  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
  const [downloadingIds, setDownloadingIds] = useState<string[]>([]);
  const [onnxSizeById, setOnnxSizeById] = useState<Record<string, number>>({});
  const [downloadProgressOpen, setDownloadProgressOpen] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState(0);
  const [downloadProgressLabel, setDownloadProgressLabel] = useState("");
  const [downloadProgressModel, setDownloadProgressModel] = useState("");

  // === Ollama states ===
  const [downloadForm] = Form.useForm();
  const [ollamaModels, setOllamaModels] = useState<OllamaModelResponse[]>([]);
  const [loadingOllama, setLoadingOllama] = useState(false);
  const [ollamaUnavailable, setOllamaUnavailable] = useState(false);
  const [ollamaTasks, setOllamaTasks] = useState<OllamaDownloadTaskResponse[]>(
    [],
  );
  const [ollamaModelsDir, setOllamaModelsDir] = useState("");
  const [ollamaServiceLoaded, setOllamaServiceLoaded] = useState(false);
  const [savingModelsDir, setSavingModelsDir] = useState(false);
  const ollamaPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ollamaNotifiedRef = useRef<Set<string>>(new Set());

  const enableModelAfterDownload = useCallback(
    async (modelId: string) => {
      const nextModels = draftModels.some((m) => m.id === modelId)
        ? draftModels.map((m) =>
            m.id === modelId ? { ...m, enabled: true } : m,
          )
        : [
            ...draftModels,
            {
              id: modelId,
              name: modelId,
              enabled: true,
              ...(isOnnx
                ? { embedding: true as const, task: "embedding" as const }
                : {}),
              input: ["text"],
              thinking: null,
            },
          ];
      setDraftModels(nextModels);
      setFormDirty(true);
      try {
        await request(`${apiPrefix}/${provider.id}`, {
          method: "PATCH",
          body: JSON.stringify({ models: nextModels }),
        });
        if (isOnnx) {
          await onnxModelApi.updateConfig({
            enabled: true,
            model: modelId,
            download_if_missing: false,
          });
        }
        await onSaved();
      } catch (err) {
        message.warning(
          err instanceof Error
            ? err.message
            : t("models.enableAfterDownloadFailed"),
        );
      }
    },
    [apiPrefix, draftModels, isOnnx, onSaved, provider.id, t],
  );

  const stopOllamaPolling = useCallback(() => {
    if (ollamaPollRef.current) {
      clearInterval(ollamaPollRef.current);
      ollamaPollRef.current = null;
    }
  }, []);

  const fetchOllamaModels = useCallback(async () => {
    setLoadingOllama(true);
    setOllamaUnavailable(false);
    try {
      const data = await request<OllamaModelResponse[]>("/ollama-models");
      const list = Array.isArray(data) ? data : [];
      setOllamaModels(list);
      setDownloadedIds(expandOllamaDownloadedIds(list.map((m) => m.name)));
      setOllamaUnavailable(false);
    } catch {
      // An empty list is indistinguishable from "no models"; surface failures.
      setOllamaUnavailable(true);
      setOllamaModels([]);
      setDownloadedIds([]);
    } finally {
      setLoadingOllama(false);
    }
  }, []);

  const pollOllamaDownloads = useCallback(async () => {
    try {
      const tasks = await request<OllamaDownloadTaskResponse[]>(
        "/ollama-models/download-status",
      );
      const taskList = Array.isArray(tasks) ? tasks : [];
      const active = taskList.filter(
        (tk) => tk.status === "pending" || tk.status === "downloading",
      );
      const terminal = taskList.filter(
        (tk) =>
          tk.status === "completed" ||
          tk.status === "failed" ||
          tk.status === "cancelled",
      );

      let needsRefresh = false;
      for (const task of terminal) {
        if (!ollamaNotifiedRef.current.has(task.task_id)) {
          ollamaNotifiedRef.current.add(task.task_id);
          if (task.status === "completed") {
            void enableModelAfterDownload(task.name);
            message.success(t("models.localDownloadSuccess"));
            needsRefresh = true;
          } else if (task.status === "cancelled") {
            message.info(t("models.localDownloadCancelled"));
          } else {
            message.error(task.error || t("models.localDownloadFailed"));
          }
        }
      }

      if (needsRefresh) {
        await onSaved();
        await fetchOllamaModels();
      }

      setOllamaTasks(active);
      if (active.length === 0) stopOllamaPolling();
    } catch {
      /* ignore polling errors */
    }
  }, [
    enableModelAfterDownload,
    t,
    onSaved,
    fetchOllamaModels,
    stopOllamaPolling,
  ]);

  const startOllamaPolling = useCallback(() => {
    if (ollamaPollRef.current) return;
    ollamaPollRef.current = setInterval(
      () => void pollOllamaDownloads(),
      POLL_INTERVAL_MS,
    );
  }, [pollOllamaDownloads]);

  useEffect(() => {
    if (!isActive || !isOllama) return;

    void fetchOllamaModels();
    downloadForm.resetFields();
    ollamaNotifiedRef.current.clear();
    setOllamaServiceLoaded(false);

    void ollamaModelApi
      .getService()
      .then((st) => {
        setOllamaModelsDir(st.models_dir || "");
      })
      .catch(() => {})
      .finally(() => {
        setOllamaServiceLoaded(true);
      });

    void request<OllamaDownloadTaskResponse[]>("/ollama-models/download-status")
      .then((tasks) => {
        const active = (Array.isArray(tasks) ? tasks : []).filter(
          (tk) => tk.status === "pending" || tk.status === "downloading",
        );
        setOllamaTasks(active);
        if (active.length > 0) startOllamaPolling();
      })
      .catch(() => {});

    return () => stopOllamaPolling();
  }, [
    isActive,
    isOllama,
    fetchOllamaModels,
    downloadForm,
    startOllamaPolling,
    stopOllamaPolling,
  ]);

  const handleSaveOllamaModelsDir = async () => {
    if (!ollamaServiceLoaded) return;
    setSavingModelsDir(true);
    try {
      const st = await ollamaModelApi.setModelsDir(ollamaModelsDir.trim());
      setOllamaModelsDir(st.models_dir || "");
      message.success(t("models.ollamaModelsDirSaved"));
      await fetchOllamaModels();
    } catch (err) {
      message.error(
        err instanceof Error
          ? err.message
          : t("models.ollamaModelsDirSaveFailed"),
      );
    } finally {
      setSavingModelsDir(false);
    }
  };

  const handleOllamaDownload = async () => {
    try {
      const values = await downloadForm.validateFields();
      const task = await request<OllamaDownloadTaskResponse>(
        "/ollama-models/download",
        {
          method: "POST",
          body: JSON.stringify({
            name: (values as { name: string }).name.trim(),
          }),
        },
      );
      setOllamaTasks((prev) => [...prev, task]);
      downloadForm.resetFields();
      startOllamaPolling();
    } catch (err) {
      if (err && typeof err === "object" && "errorFields" in err) return;
      message.error(
        err instanceof Error ? err.message : t("models.localDownloadFailed"),
      );
    }
  };

  const handleOllamaDelete = (model: OllamaModelResponse) => {
    modal.confirm({
      title: t("models.localDeleteModel"),
      content: t("models.localDeleteConfirm", { name: model.name }),
      okText: t("common.delete"),
      okButtonProps: { danger: true },
      cancelText: t("common.cancel"),
      onOk: async () => {
        try {
          await request(`/ollama-models/${encodeURIComponent(model.name)}`, {
            method: "DELETE",
          });
          message.success(t("models.localModelDeleted", { name: model.name }));
          await onSaved();
          await fetchOllamaModels();
        } catch (err) {
          message.error(
            err instanceof Error ? err.message : t("models.localDeleteFailed"),
          );
        }
      },
    });
  };

  const handleCancelOllamaDownload = (task: OllamaDownloadTaskResponse) => {
    modal.confirm({
      title: t("models.localCancelDownload"),
      content: t("models.localCancelDownloadConfirm", { repo: task.name }),
      okText: t("models.localCancelDownload"),
      okButtonProps: { danger: true },
      cancelText: t("common.cancel"),
      onOk: async () => {
        try {
          await request(`/ollama-models/download/${task.task_id}`, {
            method: "DELETE",
          });
          message.success(t("models.localDownloadCancelled"));
          setOllamaTasks((prev) =>
            prev.filter((tk) => tk.task_id !== task.task_id),
          );
        } catch (err) {
          message.error(
            err instanceof Error
              ? err.message
              : t("models.localCancelDownloadFailed"),
          );
        }
      },
    });
  };

  const refreshDownloadedIds = useCallback(async () => {
    try {
      if (isOllama) {
        const data = await request<OllamaModelResponse[]>("/ollama-models");
        const list = Array.isArray(data) ? data : [];
        setOllamaModels(list);
        setDownloadedIds(expandOllamaDownloadedIds(list.map((m) => m.name)));
        setOllamaUnavailable(false);
      } else if (isOnnx) {
        const st = await onnxModelApi.getStatus();
        setDownloadedIds(st.local_models || []);
      }
    } catch (err) {
      if (isOllama) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("503") ||
          msg.includes("connect") ||
          msg.includes("disabled")
        ) {
          setOllamaUnavailable(true);
        }
        setOllamaModels([]);
        setDownloadedIds([]);
      }
    }
  }, [isOllama, isOnnx]);

  const formatSizeGb = useCallback(
    (sizeGb?: number | null) => {
      if (sizeGb == null || Number.isNaN(sizeGb)) {
        return t("models.localDownloadSizeUnknown");
      }
      if (sizeGb < 0.01) return `${Math.round(sizeGb * 1024)} MB`;
      if (sizeGb < 1) return `${(sizeGb * 1024).toFixed(0)} MB`;
      return `${sizeGb.toFixed(2)} GB`;
    },
    [t],
  );

  const handleOnnxDownloadTerminal = useCallback(
    async (modelId: string, status: string, error?: string | null) => {
      setDownloadingIds((prev) => prev.filter((id) => id !== modelId));
      setDownloadProgressOpen(false);
      await refreshDownloadedIds();
      if (status === "done") {
        await enableModelAfterDownload(modelId);
        message.success(t("models.onnxDownloadDone", { model: modelId }));
      } else {
        message.error(error || t("models.onnxDownloadFailed"));
      }
    },
    [enableModelAfterDownload, refreshDownloadedIds, t],
  );

  const dismissDownloadProgressToBackground = useCallback(() => {
    setDownloadProgressOpen(false);
    setOnnxDownloadProgressHandler(undefined);
    message.info(t("models.localDownloadBackground"));
  }, [t]);

  const runOnnxDownloadWithProgress = useCallback(
    async (modelId: string) => {
      setDownloadingIds((prev) =>
        prev.includes(modelId) ? prev : [...prev, modelId],
      );
      setDownloadProgressModel(modelId);
      setDownloadProgress(0);
      setDownloadProgressLabel(t("models.localDownloadPreparing"));
      setDownloadProgressOpen(true);
      try {
        await onnxModelApi.download(modelId);
        watchOnnxDownload({
          modelId,
          onProgress: (d) => {
            const pct = Math.max(
              0,
              Math.min(100, Math.round((d.progress || 0) * 100)),
            );
            setDownloadProgress(pct);
            if (d.status === "loading") {
              setDownloadProgressLabel(
                t("models.onnxDownloadLoading", { model: modelId }),
              );
            } else if (d.status === "downloading") {
              setDownloadProgressLabel(
                t("models.onnxDownloading", { model: modelId }),
              );
            }
          },
          onTerminal: (d) =>
            handleOnnxDownloadTerminal(modelId, d.status, d.error),
        });
      } catch (err) {
        setDownloadingIds((prev) => prev.filter((id) => id !== modelId));
        setDownloadProgressOpen(false);
        message.error(
          err instanceof Error ? err.message : t("models.onnxDownloadFailed"),
        );
      }
    },
    [handleOnnxDownloadTerminal, t],
  );

  // If progress UI remounts / reopens while a watch is running, re-attach handler.
  useEffect(() => {
    if (!downloadProgressOpen) return;
    setOnnxDownloadProgressHandler((d) => {
      const pct = Math.max(
        0,
        Math.min(100, Math.round((d.progress || 0) * 100)),
      );
      setDownloadProgress(pct);
      const modelId = d.model_name || downloadProgressModel;
      if (d.status === "loading") {
        setDownloadProgressLabel(
          t("models.onnxDownloadLoading", { model: modelId }),
        );
      } else if (d.status === "downloading") {
        setDownloadProgressLabel(
          t("models.onnxDownloading", { model: modelId }),
        );
      }
    });
    return () => setOnnxDownloadProgressHandler(undefined);
  }, [downloadProgressOpen, downloadProgressModel, t]);

  // Keep backend watch alive across config-modal close; only stop if still idle.
  useEffect(() => {
    return () => {
      // Do not stopWatchingOnnxDownload on unmount — backend download continues
      // and the module-level watcher will still fire onTerminal (toast).
      setOnnxDownloadProgressHandler(undefined);
    };
  }, []);

  const handleLocalModelDownload = useCallback(
    async (modelId: string) => {
      if (isOllama) {
        modal.confirm({
          title: t("models.localDownloadConfirmTitle"),
          content: t("models.localDownloadConfirmOllama", { name: modelId }),
          okText: t("models.localDownloadModel"),
          cancelText: t("common.cancel"),
          onOk: async () => {
            setDownloadingIds((prev) =>
              prev.includes(modelId) ? prev : [...prev, modelId],
            );
            try {
              const task = await ollamaModelApi.downloadOllamaModel({
                name: modelId,
              });
              setOllamaTasks((prev) => [...prev, task]);
              message.info(t("models.localDownloading", { repo: modelId }));
              startOllamaPolling();
            } catch (err) {
              message.error(
                err instanceof Error
                  ? err.message
                  : t("models.localDownloadFailed"),
              );
            } finally {
              setDownloadingIds((prev) => prev.filter((id) => id !== modelId));
            }
          },
        });
        return;
      }

      if (!isOnnx) return;

      let sizeGb = onnxSizeById[modelId];
      try {
        const meta = await onnxModelApi.getModelMeta(modelId);
        if (meta.size_gb != null) {
          sizeGb = meta.size_gb;
          setOnnxSizeById((prev) => ({ ...prev, [modelId]: meta.size_gb! }));
        }
      } catch {
        /* use cached / unknown */
      }

      modal.confirm({
        title: t("models.localDownloadConfirmTitle"),
        content: t("models.localDownloadConfirmOnnx", {
          name: modelId,
          size: formatSizeGb(sizeGb),
        }),
        okText: t("models.localDownloadModel"),
        cancelText: t("common.cancel"),
        onOk: () => {
          void runOnnxDownloadWithProgress(modelId);
        },
      });
    },
    [
      formatSizeGb,
      isOllama,
      isOnnx,
      onnxSizeById,
      runOnnxDownloadWithProgress,
      startOllamaPolling,
      t,
    ],
  );

  useEffect(() => {
    if (!isActive) return;
    if (isOllama || isOnnx) {
      void refreshDownloadedIds();
    }
    if (isOnnx) {
      void onnxModelApi
        .getCatalog()
        .then((items) => {
          const map: Record<string, number> = {};
          for (const it of items || []) {
            if (it.size_gb != null) map[it.id] = it.size_gb;
          }
          setOnnxSizeById(map);
        })
        .catch(() => {});
    }
  }, [isActive, isOllama, isOnnx, refreshDownloadedIds]);

  // ======================== Form ========================

  const apiKeyExtra = useMemo(() => {
    const hint = hasApiKey
      ? t("models.apiKeyExtraConfigured")
      : t("models.apiKeyExtraOptional");
    const nameSlug = provider.name.toLowerCase().replace(/\s+/g, "-");
    const docsUrl =
      getProviderDocs(provider.name) ??
      getProviderDocs(provider.name.toLowerCase()) ??
      getProviderDocs(nameSlug);
    if (!docsUrl) return hint;
    return (
      <>
        {hint}{" "}
        <a
          href={docsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.getApiKeyLink}
        >
          <Key size={12} style={{ marginRight: 4 }} />
          {t("models.getApiKey")}
        </a>
      </>
    );
  }, [hasApiKey, provider.name, t]);

  const apiKeyPlaceholder = useMemo(() => {
    if (hasApiKey) return t("models.apiKeyPlaceholderKeep");
    return "sk-...";
  }, [hasApiKey, t]);

  useEffect(() => {
    if (!isActive) return;
    // Only hydrate when the panel becomes visible (or provider id changes), so
    // background refreshes / local model toggles do not reset the form.
    form.setFieldsValue({
      kind: provider.kind,
      base_url: provider.base_url ?? "",
      api_key: maskedApiKey ?? undefined,
      stream_usage: provider.stream_usage !== false,
    });
    setApiKeyRevealed(false);
    setDraftModels(
      (provider.models ?? []).map((m) => ({
        ...m,
        enabled: m.enabled !== false,
      })),
    );
    setFormDirty(false);
  }, [isActive, provider.id, form]);

  /** 掩码原样 → 沿用已存 key；带掩码字符但被改过 → 视为无效输入。 */
  const readApiKeyInput = useCallback(
    (value: string | undefined) => {
      const trimmed = (value ?? "").trim();
      if (!trimmed) return { key: null, invalid: false };
      if (containsMask(trimmed)) {
        return { key: null, invalid: trimmed !== maskedApiKey };
      }
      return { key: trimmed, invalid: false };
    },
    [maskedApiKey],
  );

  const handleToggleApiKey = useCallback(() => {
    if (!maskedApiKey) return;
    const current = (
      (form.getFieldValue("api_key") as string | undefined) ?? ""
    ).trim();
    const fullKey = provider.api_key ?? "";
    const untouched =
      !current ||
      current === maskedApiKey ||
      (apiKeyRevealed && current === fullKey);
    // 用户已经开始输入新 key 时不打断，只切换图标没有意义，直接忽略。
    if (!untouched) return;
    const next = !apiKeyRevealed;
    setApiKeyRevealed(next);
    form.setFieldsValue({
      api_key: next ? provider.api_key ?? "" : maskedApiKey,
    });
  }, [apiKeyRevealed, form, maskedApiKey, provider.api_key]);

  // Model edits persist on their own now, so they never dirty the drawer form.
  const handleModelsChange = (models: ProviderModel[]) => {
    setDraftModels(models);
  };

  /** Model edits persist immediately so「保存修改」means what it says. */
  const handleCommitModels = async (models: ProviderModel[]) => {
    try {
      await request(`${apiPrefix}/${provider.id}`, {
        method: "PATCH",
        body: JSON.stringify({ models }),
      });
      setDraftModels(models);
      await onSaved();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : t("common.saveFailed"),
      );
      // Keep the footer save enabled so the user can retry through it.
      setFormDirty(true);
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);

      const payload: Record<string, unknown> = {};
      if (values.kind !== provider.kind) payload.kind = values.kind;
      if ((values.base_url ?? "") !== (provider.base_url ?? ""))
        payload.base_url = values.base_url?.trim() || null;
      const apiKeyInput = readApiKeyInput(values.api_key);
      if (apiKeyInput.invalid) {
        message.warning(t("models.apiKeyMaskIncomplete"));
        setSaving(false);
        return;
      }
      if (apiKeyInput.key) payload.api_key = apiKeyInput.key;
      if (
        !isOnnx &&
        provider.kind === "openai" &&
        Boolean(values.stream_usage) !== (provider.stream_usage !== false)
      ) {
        payload.stream_usage = Boolean(values.stream_usage);
      }
      const modelsChanged =
        JSON.stringify(
          (provider.models ?? []).map((m) => ({
            ...m,
            enabled: m.enabled !== false,
          })),
        ) !== JSON.stringify(draftModels);
      if (modelsChanged) {
        payload.models = draftModels;
      }

      if (Object.keys(payload).length === 0) {
        message.info(t("models.noChanges"));
        setSaving(false);
        return;
      }

      await request(`${apiPrefix}/${provider.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      message.success(t("models.providerConfigSaved", { name: provider.name }));
      await onSaved();
      setFormDirty(false);
      onClose();
    } catch (err) {
      if (err && typeof err === "object" && "errorFields" in err) return;
      message.error(
        err instanceof Error ? err.message : t("common.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = () => {
    modal.confirm({
      title: t("models.revokeConfirmTitle"),
      content: t("models.revokeConfirmContentSimple", { name: provider.name }),
      okText: t("models.revoke"),
      okButtonProps: { danger: true },
      cancelText: t("common.cancel"),
      onOk: async () => {
        try {
          await request(`${apiPrefix}/${provider.id}`, {
            method: "PATCH",
            body: JSON.stringify({ api_key: null }),
          });
          await onSaved();
          onClose();
          message.success(
            t("models.authorizationRevokedSimpleAlt", { name: provider.name }),
          );
        } catch (err) {
          message.error(
            err instanceof Error ? err.message : t("models.revokeFailedSimple"),
          );
        }
      },
    });
  };

  /** One-click contract (007 R3): test first, then pull the catalogue. */
  const handleTest = async () => {
    setTesting(true);
    try {
      const values = form.getFieldsValue();
      const modelId =
        draftModels.find((m) => m.enabled !== false)?.id || draftModels[0]?.id;

      if (isOnnx) {
        if (!modelId) {
          message.warning(t("models.testDraftNeedModel"));
          return;
        }
        if (!downloadedIds.includes(modelId)) {
          message.warning(t("models.onnxTestNeedDownload"));
          return;
        }
        const result = await onnxModelApi.test(modelId);
        if (result.ok) {
          const latency =
            result.latency_ms != null
              ? t("models.testConnectionLatency", {
                  time: Math.round(result.latency_ms),
                })
              : "";
          message.success(
            t("models.testConnectionSuccess", { name: modelId, latency }),
          );
        } else {
          message.error(
            t("models.testConnectionFailed", {
              error: result.error ?? "unknown",
            }),
          );
        }
        return;
      }

      const draftApiKey = readApiKeyInput(
        values.api_key as string | undefined,
      ).key;
      const draftBaseUrl = (values.base_url as string | undefined)?.trim();
      const useDraft =
        !!draftApiKey ||
        (!!draftBaseUrl && draftBaseUrl !== (provider.base_url ?? ""));
      const kindValue = (values.kind as string | undefined) ?? provider.kind;
      const apiKeyForFetch = draftApiKey || provider.api_key || "";

      if (useDraft && !draftApiKey && !hasApiKey) {
        message.warning(t("models.pleaseEnterApiKey"));
        return;
      }

      const embedding = modelId
        ? isEmbeddingModel(draftModels.find((m) => m.id === modelId))
        : false;

      const outcome = await checkConnectionAndMaybeFetchModels({
        kind: kindValue,
        test: modelId
          ? () =>
              useDraft || !hasApiKey
                ? testProviderDraft({
                    name: provider.name,
                    kind: kindValue,
                    api_key: draftApiKey || provider.api_key || undefined,
                    base_url: draftBaseUrl || provider.base_url,
                    model_id: modelId,
                    embedding,
                  })
                : request<{
                    ok: boolean;
                    latency_ms?: number;
                    error?: string;
                  }>(`${apiPrefix}/${provider.id}/test`, {
                    method: "POST",
                    body: JSON.stringify({ model_id: modelId, embedding }),
                  })
          : undefined,
        fetchModels:
          kindValue === "openai" && apiKeyForFetch
            ? () =>
                fetchProviderModels({
                  kind: "openai",
                  api_key: apiKeyForFetch,
                  base_url: draftBaseUrl || provider.base_url,
                  name: provider.name,
                })
            : undefined,
      });

      if (!outcome.ok) {
        message.error(
          t("models.testConnectionFailed", { error: outcome.error }),
        );
        return;
      }

      let addedCount = 0;
      if (outcome.fetchedModels) {
        const fetched = outcome.fetchedModels;
        if (isOllama && fetched.length > 0) {
          setDownloadedIds((prev) =>
            expandOllamaDownloadedIds([...prev, ...fetched.map((m) => m.id)]),
          );
        }
        const existingIds = new Set(draftModels.map((m) => m.id));
        const missing = fetched.filter((m) => !existingIds.has(m.id));
        if (missing.length > 0) {
          const added: ProviderModel[] = missing.map(buildDraftModel);
          setDraftModels((prev) => [...prev, ...added]);
          setFormDirty(true);
          addedCount = added.length;
        }
      }

      const latencyText =
        outcome.latencyMs != null
          ? t("models.testConnectionLatency", { time: outcome.latencyMs })
          : "";
      if (outcome.fetchError) {
        message.warning(
          t("models.testOkFetchFailed", {
            latency: latencyText,
            error: outcome.fetchError,
          }),
        );
      } else if (outcome.fetchedModels && addedCount > 0) {
        message.success(
          t("models.testAndFetchSuccess", {
            latency: latencyText,
            count: addedCount,
          }),
        );
      } else if (outcome.fetchedModels) {
        message.success(
          t("models.testAndFetchNoNew", { latency: latencyText }),
        );
      } else {
        message.success(
          t("models.testConnectionSuccess", {
            name: provider.name,
            latency: latencyText,
          }),
        );
      }
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : t("models.testFailedSimple"),
      );
    } finally {
      setTesting(false);
    }
  };

  const footerNode = (
    <div className={styles.modalFooter}>
      <div className={styles.modalFooterLeft}>
        {hasApiKey && !isOnnx && (
          <Button danger size="small" onClick={handleRevoke}>
            {t("models.revokeAuthorization")}
          </Button>
        )}
      </div>
      <div className={styles.modalFooterRight}>
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button
          type="primary"
          loading={saving}
          disabled={!formDirty}
          onClick={handleSubmit}
        >
          {t("models.saveProviderConfig")}
        </Button>
      </div>
    </div>
  );

  const content = (
    <>
      {/* ===== Provider connection form ===== */}
      <Form
        form={form}
        layout="vertical"
        onValuesChange={() => setFormDirty(true)}
      >
        <Form.Item
          name="kind"
          label={t("models.kindLabel")}
          rules={[{ required: true }]}
        >
          <Input disabled style={{ color: "var(--fn-text-secondary)" }} />
        </Form.Item>

        {!isOnnx && (
          <>
            <Form.Item
              name="base_url"
              label="Base URL"
              extra={t("models.baseUrlExtra")}
            >
              <Input placeholder="https://api.openai.com/v1" />
            </Form.Item>

            {!isLocalRuntime && (
              <Form.Item name="api_key" label="API Key" extra={apiKeyExtra}>
                {maskedApiKey ? (
                  <Input
                    placeholder={apiKeyPlaceholder}
                    suffix={
                      <button
                        type="button"
                        onClick={handleToggleApiKey}
                        aria-label={
                          apiKeyRevealed
                            ? t("models.apiKeyHide")
                            : t("models.apiKeyReveal")
                        }
                        style={{
                          background: "none",
                          border: "none",
                          padding: 0,
                          cursor: "pointer",
                          color: "inherit",
                          display: "flex",
                          alignItems: "center",
                        }}
                      >
                        {apiKeyRevealed ? (
                          <EyeOff size={15} />
                        ) : (
                          <Eye size={15} />
                        )}
                      </button>
                    }
                  />
                ) : (
                  <Input.Password
                    placeholder={apiKeyPlaceholder}
                    visibilityToggle
                  />
                )}
              </Form.Item>
            )}
          </>
        )}

        {!isOnnx && provider.kind === "openai" ? <StreamUsageAdvanced /> : null}
      </Form>

      <div style={{ marginBottom: 16 }}>
        <Button
          size="small"
          icon={<Zap size={12} />}
          loading={testing}
          onClick={handleTest}
        >
          {t("models.testConnection")}
        </Button>
        {!isOnnx && provider.kind === "openai" ? <TestStreamHint /> : null}
      </div>

      {/* ===== Models section ===== */}
      <Divider orientation="left" style={{ fontSize: 13 }}>
        {t("models.manageModels")}
      </Divider>

      <ModelListEditor
        provider={provider}
        models={draftModels}
        onModelsChange={handleModelsChange}
        onCommitModels={(models) => void handleCommitModels(models)}
        apiPrefix={apiPrefix}
        initialEditingModelId={focusModelId}
        focusNonce={focusNonce}
        localDownload={
          isOllama || isOnnx
            ? {
                downloadedIds,
                downloadingIds,
                onDownload: (id) => void handleLocalModelDownload(id),
                requireDownloadToEnable: true,
              }
            : undefined
        }
      />

      <Modal
        open={downloadProgressOpen}
        title={t("models.localDownloadProgressTitle")}
        onCancel={dismissDownloadProgressToBackground}
        closable
        maskClosable
        destroyOnHidden={false}
        footer={
          <Button onClick={dismissDownloadProgressToBackground}>
            {t("models.localDownloadContinueBackground")}
          </Button>
        }
      >
        <div style={{ marginBottom: 8, fontSize: 13 }}>
          {downloadProgressLabel || downloadProgressModel}
        </div>
        <Progress percent={downloadProgress} status="active" />
        <div
          style={{
            marginTop: 8,
            fontSize: 12,
            color: "var(--fn-text-tertiary)",
          }}
        >
          {t("models.localDownloadBackgroundHint")}
        </div>
      </Modal>

      {/* ===== Ollama local models section ===== */}
      {isOllama && (
        <>
          <Divider orientation="left" style={{ fontSize: 13, marginTop: 24 }}>
            {t("models.ollamaLocalModels")}
          </Divider>

          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 13, marginBottom: 6 }}>
              {t("models.ollamaModelsDir")}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <Input
                value={ollamaModelsDir}
                onChange={(e) => setOllamaModelsDir(e.target.value)}
                placeholder={t("models.ollamaModelsDirPlaceholder")}
              />
              <Button
                loading={savingModelsDir || !ollamaServiceLoaded}
                disabled={!ollamaServiceLoaded}
                onClick={() => void handleSaveOllamaModelsDir()}
              >
                {t("models.ollamaModelsDirApply")}
              </Button>
            </div>
            <div
              style={{
                fontSize: 12,
                color: "var(--fn-text-tertiary)",
                marginTop: 4,
              }}
            >
              {t("models.ollamaModelsDirHint")}
            </div>
          </div>

          {ollamaUnavailable ? (
            <div
              style={{
                fontSize: 12,
                color: "var(--fn-text-tertiary)",
                padding: "8px 0",
              }}
            >
              {t("models.ollamaUnavailable")}
            </div>
          ) : loadingOllama ? (
            <div style={{ padding: "8px 0", fontSize: 12 }}>
              <Loader2 size={12} style={{ marginRight: 6 }} />
              {t("models.loading")}
            </div>
          ) : (
            <>
              {/* Local models list */}
              {ollamaModels.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                  {ollamaModels.map((m) => (
                    <div
                      key={m.name}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "6px 0",
                        borderBottom:
                          "1px solid var(--ant-color-split, rgba(0,0,0,0.06))",
                      }}
                    >
                      <div>
                        <span style={{ fontSize: 13, fontWeight: 500 }}>
                          {m.name}
                        </span>
                        {m.size > 0 && (
                          <span
                            style={{
                              fontSize: 11,
                              color: "var(--fn-text-tertiary)",
                              marginLeft: 8,
                            }}
                          >
                            {formatFileSize(m.size)}
                          </span>
                        )}
                      </div>
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<Trash2 size={14} />}
                        onClick={() => handleOllamaDelete(m)}
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Active download tasks */}
              {ollamaTasks.map((task) => (
                <div
                  key={task.task_id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 0",
                    borderBottom:
                      "1px solid var(--ant-color-split, rgba(0,0,0,0.06))",
                  }}
                >
                  <Loader2 size={12} />
                  <span style={{ fontSize: 13, flex: 1 }}>
                    {t("models.localDownloading", { repo: task.name })}
                  </span>
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<X size={14} />}
                    onClick={() => handleCancelOllamaDownload(task)}
                  />
                </div>
              ))}
            </>
          )}

          {/* Download form */}
          <Form
            form={downloadForm}
            layout="inline"
            style={{ marginTop: 12, gap: 8 }}
          >
            <Form.Item
              name="name"
              rules={[{ required: true }]}
              style={{ flex: 1 }}
            >
              <Input
                placeholder={t("models.ollamaModelNamePlaceholder")}
                style={{ width: "100%" }}
              />
            </Form.Item>
            <Form.Item>
              <Button
                type="primary"
                icon={<Download size={14} />}
                onClick={handleOllamaDownload}
              >
                {t("models.localDownloadModel")}
              </Button>
            </Form.Item>
          </Form>
        </>
      )}
    </>
  );

  // Inline mode: the same form renders in-page (preset/edit flow parity).
  if (inline) {
    return (
      <div className={styles.formPanel}>
        <div className={styles.formPanelHeader}>
          <span className={styles.formPanelTitle}>
            {t("models.configureProviderTitle", { name: provider.name })}
          </span>
        </div>
        {content}
        {footerNode}
      </div>
    );
  }

  return (
    <Drawer
      title={t("models.configureProviderTitle", { name: provider.name })}
      open={open}
      onClose={onClose}
      width={600}
      placement="right"
      destroyOnHidden
      footer={footerNode}
    >
      {content}
    </Drawer>
  );
}
