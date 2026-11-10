/**
 * ProviderCard — admin card for one ProviderRow.
 *
 * All providers are admin-managed. Local runtimes cannot be deleted.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { App, Button, Card, Switch, Tooltip } from "antd";

import { ChevronDown, Pencil, RefreshCw, Trash2, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { request } from "../../../../../api/request";
import { llamacppModelApi } from "../../../../../api/modules/llamacppModel";
import { ollamaModelApi } from "../../../../../api/modules/ollamaModel";
import { onnxModelApi } from "../../../../../api/modules/onnxModel";
import {
  isLlamaCppProviderRow,
  isOllamaProviderRow,
  isOnnxProviderRow,
} from "../../presetUtils";
import type { LlamaCppStatus } from "../../../../../api/types";
import { maskApiKey } from "../../apiKeyMask";
import type { ProviderRow } from "../../useProviders";
import { ProviderConfigModal } from "../modals/ProviderConfigModal";
import {
  getProviderLogo,
  customProviderLogo,
} from "../../../../../assets/providers";
import styles from "../../index.module.less";

interface ProviderCardProps {
  provider: ProviderRow;
  onSaved: () => void | Promise<void>;
  isHover: boolean;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  /** API path prefix for PATCH/DELETE/test. Defaults to "/admin/providers". */
  apiPrefix?: string;
  /**
   * When provided, the pencil delegates editing to the page (inline panel) so
   * the edit experience matches the create flow. Without it the card keeps its
   * own drawer (used by other hosts).
   */
  onEdit?: (provider: ProviderRow) => void;
}

export function ProviderCard({
  provider,
  onSaved,
  isHover,
  onMouseEnter,
  onMouseLeave,
  apiPrefix = "/admin/providers",
  onEdit,
}: ProviderCardProps) {
  const { t } = useTranslation();
  const { modal, message } = App.useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [serviceEnabled, setServiceEnabled] = useState(false);
  const [serviceRunning, setServiceRunning] = useState(false);
  const [serviceBusy, setServiceBusy] = useState(false);
  const [llamaStatus, setLlamaStatus] = useState<LlamaCppStatus | null>(null);
  const [llamaError, setLlamaError] = useState<string | null>(null);
  const [llamaBusy, setLlamaBusy] = useState(false);
  const [llamaDetailsOpen, setLlamaDetailsOpen] = useState(false);
  const llamaSyncedKey = useRef<string | null>(null);

  const isOllama = isOllamaProviderRow(provider);
  const isOnnx = isOnnxProviderRow(provider);
  const isLlamaCpp = isLlamaCppProviderRow(provider);
  const isLocalRuntime = isOllama || isOnnx || isLlamaCpp;

  const hasApiKey = !!provider.api_key && provider.api_key.length > 0;
  // Local runtimes have no credential: their headline state is the service,
  // not the (fake) api_key row that marks a cloud provider as authorized.
  const localStatusLabel = serviceEnabled
    ? serviceRunning
      ? t("models.localServiceRunning")
      : t("models.localServiceOn")
    : t("models.localServiceOff");
  const llamaRunning = Boolean(llamaStatus?.running);
  const statusReady = isLlamaCpp
    ? llamaRunning
    : isLocalRuntime
    ? serviceRunning
    : hasApiKey;
  const statusLabel = isLlamaCpp
    ? llamaRunning
      ? t("models.llamaCppRunning")
      : t("models.llamaCppNotRunning")
    : isLocalRuntime
    ? localStatusLabel
    : hasApiKey
    ? t("models.authorized")
    : t("models.unauthorized");

  const handleTestConnection = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setTesting(true);
    try {
      // NOTE: request() auto-prefixes /api. Pass the bare path —
      // a previous bug at this call site double-prefixed.
      const result = await request<{
        ok: boolean;
        latency_ms?: number;
        error?: string;
      }>(`${apiPrefix}/${provider.id}/test`, { method: "POST" });
      if (result.ok) {
        const latency =
          result.latency_ms != null
            ? t("models.testConnectionLatency", { time: result.latency_ms })
            : "";
        message.success(
          t("models.testConnectionSuccess", {
            name: provider.name,
            latency,
          }),
        );
      } else {
        message.error(
          t("models.testConnectionFailed", {
            error: result.error ?? "unknown",
          }),
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      message.error(t("models.testConnectionFailed", { error: msg }));
    } finally {
      setTesting(false);
    }
  };

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation();
    modal.confirm({
      title: t("models.deleteProviderTitle"),
      content: t("models.deleteProviderConfirmSimple", { name: provider.name }),
      okText: t("common.delete"),
      okButtonProps: { danger: true },
      cancelText: t("common.cancel"),
      onOk: async () => {
        try {
          await request(`${apiPrefix}/${provider.id}`, { method: "DELETE" });
          message.success(
            t("models.providerDeletedSimple", { name: provider.name }),
          );
          await onSaved();
        } catch (err) {
          message.error(
            err instanceof Error
              ? err.message
              : t("models.deleteProviderFailedSimple"),
          );
        }
      },
    });
  };

  const handleToggle = async (next: boolean) => {
    setToggling(true);
    try {
      await request(`${apiPrefix}/${provider.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: next }),
      });
      await onSaved();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : t("models.toggleStateFailed"),
      );
    } finally {
      setToggling(false);
    }
  };

  const maskedKey = maskApiKey(provider.api_key);

  // Try lookup by name, lowercase name, then fall back to custom logo.
  // Provider names like "DeepSeek" → "deepseek", "Tencent Cloud Coding Plan" → try both.
  const nameSlug = provider.name.toLowerCase().replace(/\s+/g, "-");
  const logo =
    getProviderLogo(provider.name) ??
    getProviderLogo(provider.name.toLowerCase()) ??
    getProviderLogo(nameSlug) ??
    customProviderLogo;
  const models = provider.models ?? [];

  useEffect(() => {
    if (!isLocalRuntime || isLlamaCpp) return;
    let cancelled = false;
    void (async () => {
      try {
        if (isOllama) {
          const st = await ollamaModelApi.getService();
          if (!cancelled) {
            setServiceEnabled(st.enabled);
            setServiceRunning(st.running);
          }
        } else if (isOnnx) {
          const st = await onnxModelApi.getStatus();
          if (!cancelled) {
            setServiceEnabled(st.enabled);
            setServiceRunning(st.ready || st.enabled);
          }
        }
      } catch {
        if (!cancelled) {
          setServiceEnabled(false);
          setServiceRunning(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isLocalRuntime, isLlamaCpp, isOllama, isOnnx, provider.id]);

  const handleServiceToggle = async (next: boolean) => {
    setServiceBusy(true);
    try {
      if (isOllama) {
        const st = await ollamaModelApi.setService(next);
        setServiceEnabled(st.enabled);
        setServiceRunning(st.running);
      } else if (isOnnx) {
        const st = await onnxModelApi.setService(next);
        setServiceEnabled(st.enabled);
        setServiceRunning(st.ready || st.enabled);
      }
      // Local runtimes expose a single switch: the provider row follows the
      // service, matching the compact row this card replaces.
      await request(`${apiPrefix}/${provider.id}`, {
        method: "PATCH",
        body: JSON.stringify({ enabled: next }),
      });
      await onSaved();
      message.success(
        next
          ? t("models.localServiceStarted")
          : t("models.localServiceStopped"),
      );
    } catch (err) {
      message.error(
        err instanceof Error
          ? err.message
          : t("models.localServiceToggleFailed"),
      );
    } finally {
      setServiceBusy(false);
    }
  };

  const refreshLlama = useCallback(
    async (manual: boolean): Promise<LlamaCppStatus | null> => {
      setLlamaBusy(true);
      try {
        const status = await llamacppModelApi.getStatus(provider.id);
        setLlamaStatus(status);
        if (!status.ok || !status.running) {
          const msg = status.error ?? t("models.llamaCppUnavailable");
          setLlamaError(msg);
          if (manual) message.error(msg);
          return status;
        }
        setLlamaError(null);

        const synced = await llamacppModelApi.sync(provider.id);
        if (!synced.ok) {
          const msg = synced.error ?? t("models.llamaCppUnavailable");
          setLlamaError(msg);
          if (manual) message.error(msg);
          return status;
        }
        if (synced.removed > 0) {
          message.warning(
            t("models.llamaCppRemoved", { count: synced.removed }),
          );
        } else if (manual) {
          message.success(t("models.llamaCppSynced"));
        }
        if (synced.added + synced.removed + synced.updated > 0) {
          await onSaved();
        }
        return status;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setLlamaError(msg);
        if (manual) message.error(msg);
        return null;
      } finally {
        setLlamaBusy(false);
      }
    },
    [message, onSaved, provider.id, t],
  );

  useEffect(() => {
    if (!isLlamaCpp) return;
    const key = `${provider.id}:${provider.base_url ?? ""}`;
    if (llamaSyncedKey.current === key) return;
    llamaSyncedKey.current = key;
    void refreshLlama(false);
  }, [isLlamaCpp, provider.base_url, provider.id, refreshLlama]);

  const engineModelsById = new Map(
    (llamaStatus?.models ?? []).map((model) => [model.id, model]),
  );

  return (
    <>
      <Card
        hoverable
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
        className={
          isHover
            ? `${styles.providerCard} ${styles.hover}`
            : statusReady
            ? `${styles.providerCard} ${styles.enabled}`
            : `${styles.providerCard} ${styles.normal}`
        }
        style={{
          opacity: (
            isLlamaCpp
              ? provider.enabled
              : isLocalRuntime
              ? serviceEnabled
              : provider.enabled
          )
            ? 1
            : 0.7,
        }}
      >
        <div className={styles.cardContent}>
          <div className={styles.cardHeader}>
            <span className={styles.cardName}>
              {logo && (
                <img
                  src={logo}
                  alt={provider.name}
                  className={styles.providerLogo}
                />
              )}
              <span title={provider.name}>{provider.name}</span>
            </span>
            <div className={styles.statusContainer}>
              <span
                className={`${styles.statusDot} ${
                  statusReady ? styles.active : styles.inactive
                }`}
              />
              <span
                className={`${styles.statusText} ${
                  statusReady ? styles.enabled : styles.disabled
                }`}
              >
                {statusLabel}
              </span>
            </div>
          </div>

          <div className={styles.cardInfo}>
            {isLlamaCpp ? (
              <>
                <div className={styles.llamaModelList}>
                  {models.length === 0 ? (
                    <span className={styles.infoEmpty}>
                      {t("models.llamaCppNoModels")}
                    </span>
                  ) : (
                    models.slice(0, 5).map((model) => (
                      <div key={model.id} className={styles.llamaModelRow}>
                        <span
                          className={styles.llamaModelName}
                          title={model.name}
                        >
                          {model.name}
                        </span>
                        {engineModelsById.get(model.id)?.state === "loaded" && (
                          <span className={styles.llamaModelState}>
                            {t("models.llamaCppLoaded")}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                  {models.length > 5 && (
                    <span className={styles.llamaModelMore}>
                      {t("models.llamaCppMore", { count: models.length - 5 })}
                    </span>
                  )}
                </div>
                {llamaError && (
                  <div className={styles.llamaError}>{llamaError}</div>
                )}
              </>
            ) : (
              <>
                <div className={styles.infoRow}>
                  <span className={styles.infoLabel}>Base URL:</span>
                  {provider.base_url ? (
                    <span
                      className={styles.infoValue}
                      title={provider.base_url}
                    >
                      {provider.base_url}
                    </span>
                  ) : (
                    <span className={styles.infoEmpty}>
                      {t("models.notSet")}
                    </span>
                  )}
                </div>
                {isLocalRuntime ? null : (
                  <div className={styles.infoRow}>
                    <span className={styles.infoLabel}>API Key:</span>
                    {maskedKey ? (
                      <span className={styles.infoValue}>{maskedKey}</span>
                    ) : (
                      <span className={styles.infoEmpty}>
                        {t("models.notSet")}
                      </span>
                    )}
                  </div>
                )}
                <div className={styles.infoRowModels}>
                  <span className={styles.infoLabel}>{t("models.model")}:</span>
                  {models.length > 0 ? (
                    <span className={styles.infoValue}>
                      {t("models.modelsCount", { count: models.length })}
                    </span>
                  ) : (
                    <span className={styles.infoEmpty}>
                      {t("models.noModels")}
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        <div className={styles.cardActions}>
          <div className={styles.cardActionsLeft}>
            {isLocalRuntime && (
              <>
                <Tooltip
                  title={
                    isLlamaCpp
                      ? t("models.llamaCppChatHint")
                      : t("models.localServiceHint")
                  }
                >
                  <Switch
                    size="small"
                    checked={isLlamaCpp ? provider.enabled : serviceEnabled}
                    loading={isLlamaCpp ? toggling : serviceBusy}
                    onChange={(c) =>
                      void (isLlamaCpp
                        ? handleToggle(c)
                        : handleServiceToggle(c))
                    }
                    onClick={(_, e) => e.stopPropagation()}
                  />
                </Tooltip>
                <span className={styles.cardActionsStatus}>
                  {isLlamaCpp
                    ? provider.enabled
                      ? t("models.llamaCppChatOn")
                      : t("models.llamaCppChatOff")
                    : serviceEnabled
                    ? serviceRunning
                      ? t("models.localServiceRunning")
                      : t("models.localServiceOn")
                    : t("models.localServiceOff")}
                </span>
                <span style={{ width: 8 }} />
              </>
            )}
            {isLocalRuntime ? null : (
              <>
                <Switch
                  size="small"
                  checked={provider.enabled}
                  loading={toggling}
                  onChange={(c) => void handleToggle(c)}
                  onClick={(_, e) => e.stopPropagation()}
                />
                <span className={styles.cardActionsStatus}>
                  {provider.enabled
                    ? t("common.enabled")
                    : t("common.disabled")}
                </span>
              </>
            )}
          </div>
          <div className={styles.cardActionsRight}>
            {hasApiKey && !isOnnx && (
              <Tooltip title={t("models.test")}>
                <Button
                  type="text"
                  size="small"
                  loading={testing}
                  onClick={handleTestConnection}
                  className={styles.cardActionBtn}
                  icon={<Zap size={14} />}
                />
              </Tooltip>
            )}
            <Tooltip title={t("models.settings")}>
              <Button
                type="text"
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onEdit) {
                    onEdit(provider);
                    return;
                  }
                  setModalOpen(true);
                }}
                className={styles.cardActionBtn}
                icon={<Pencil size={14} />}
              />
            </Tooltip>
            {isLocalRuntime ? null : (
              <Tooltip title={t("common.delete")}>
                <Button
                  type="text"
                  size="small"
                  danger
                  onClick={handleDelete}
                  className={styles.cardActionBtn}
                  icon={<Trash2 size={14} />}
                />
              </Tooltip>
            )}
          </div>
        </div>

        {isLlamaCpp && (
          <div className={styles.llamaDetails}>
            <div>
              <Button
                type="text"
                size="small"
                onClick={() => setLlamaDetailsOpen((open) => !open)}
                icon={
                  <ChevronDown
                    size={14}
                    style={{
                      transform: llamaDetailsOpen
                        ? "rotate(180deg)"
                        : undefined,
                      transition: "transform 0.2s ease",
                    }}
                  />
                }
              >
                {t("models.llamaCppDetails")}
              </Button>
            </div>
            {llamaDetailsOpen && (
              <>
                <div className={styles.llamaDetailRow}>
                  <span className={styles.llamaDetailLabel}>
                    {t("models.llamaCppVersion")}
                  </span>
                  <span className={styles.llamaDetailValue}>
                    {llamaStatus?.build_info ??
                      llamaStatus?.engine ??
                      t("models.llamaCppUnknownEngine")}
                  </span>
                </div>
                <div className={styles.llamaDetailModels}>
                  {(llamaStatus?.models ?? []).map((model) => (
                    <div key={model.id} className={styles.llamaDetailRow}>
                      <span className={styles.llamaModelName} title={model.id}>
                        {model.name}
                      </span>
                      <span className={styles.llamaDetailValue}>
                        {[
                          model.quantization,
                          model.context_window
                            ? `${t("models.llamaCppContext")} ${
                                model.context_window
                              }`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                  ))}
                </div>
                <div>
                  <Button
                    size="small"
                    icon={<RefreshCw size={14} />}
                    loading={llamaBusy}
                    onClick={() => void refreshLlama(true)}
                  >
                    {t("models.llamaCppRefresh")}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}
      </Card>

      {onEdit ? null : (
        <ProviderConfigModal
          provider={provider}
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          onSaved={onSaved}
          apiPrefix={apiPrefix}
        />
      )}
    </>
  );
}
