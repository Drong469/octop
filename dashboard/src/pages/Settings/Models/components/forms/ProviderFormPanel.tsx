/**
 * ProviderFormPanel — provider configuration form shared by three entries:
 * preset prefill (inline page panel), custom provider (inline page panel),
 * and the legacy drawer shell (CustomProviderModal wraps this component).
 *
 * Extracted from CustomProviderModal so the inline panel and the drawer stay
 * byte-for-byte identical in behaviour while the preset flow moves in-page.
 */
import { useMemo, useState } from "react";
import { Button, Divider, Form, Input, Select } from "antd";
import { message } from "@/utils/antdMessage";

import { Save, X, Zap } from "lucide-react";
import { useTranslation } from "react-i18next";
import { request } from "../../../../../api/request";
import type { ProviderModel, ProviderRow } from "../../useProviders";
import { isEmbeddingModel } from "../../useProviders";
import {
  checkConnectionAndMaybeFetchModels,
} from "../../providerConnection";
import { fetchProviderModels, testProviderDraft } from "../../providerApi";
import { ModelListEditor } from "../modals/ModelListEditor";
import { StreamUsageAdvanced } from "../StreamUsageAdvanced";
import { TestStreamHint } from "../TestStreamHint";
import styles from "../../index.module.less";

export interface ProviderFormValues {
  name: string;
  kind: string;
  base_url?: string;
  api_key?: string;
  note?: string;
  stream_usage?: boolean;
}

export interface ProviderFormPanelProps {
  /** Panel heading shown in inline mode (e.g. "配置 Xiaomi MiMo"). */
  title?: string;
  /** Prefill values — presets pass kind/base_url/name, custom passes nothing. */
  initialValues?: Partial<ProviderFormValues>;
  /** Prefill model list (preset templates). */
  initialModels?: ProviderModel[];
  onCancel: () => void;
  onSaved: () => void | Promise<void>;
  /** API path prefix for POST. Defaults to "/providers". */
  apiPrefix?: string;
  /** Set the first enabled model as the active model after a successful save. */
  setActiveOnSave?: boolean;
}

const KINDS = [
  { value: "openai", labelKey: "kindOpenaiCompat" as const },
  { value: "anthropic", labelKey: "anthropic" as const },
  { value: "bedrock", labelKey: "bedrock" as const },
];

export function ProviderFormPanel({
  title,
  initialValues,
  initialModels,
  onCancel,
  onSaved,
  apiPrefix = "/providers",
  setActiveOnSave = false,
}: ProviderFormPanelProps) {
  const { t } = useTranslation();
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [form] = Form.useForm<ProviderFormValues>();
  const name = Form.useWatch("name", form) as string | undefined;
  const kind = Form.useWatch("kind", form) as string | undefined;
  const baseUrl = Form.useWatch("base_url", form) as string | undefined;
  const apiKey = Form.useWatch("api_key", form) as string | undefined;
  const [models, setModels] = useState<ProviderModel[]>(initialModels ?? []);
  const canTest = !!apiKey?.trim();

  const draftProvider = useMemo<ProviderRow>(
    () => ({
      id: 0,
      name: name || "draft",
      kind: kind || "openai",
      base_url: baseUrl || null,
      api_key: apiKey || null,
      models,
      note: null,
      enabled: true,
    }),
    [apiKey, baseUrl, kind, models, name],
  );

  const testDraftModel = async (modelId: string) => {
    const values = await form.validateFields([
      "name",
      "kind",
      "api_key",
      "base_url",
    ]);
    const key = (values.api_key as string | undefined)?.trim();
    if (!key) {
      return { ok: false, error: t("models.pleaseEnterApiKey") };
    }
    return testProviderDraft({
      name: (values.name || "draft").trim(),
      kind: values.kind,
      api_key: key,
      base_url: values.base_url?.trim() || null,
      model_id: modelId,
      embedding: isEmbeddingModel(models.find((m) => m.id === modelId)),
    });
  };

  /**
   * One-click contract (007 R3): test connectivity first, then pull the model
   * catalogue. New models land enabled so the list is usable immediately.
   */
  const handleTestAndFetch = async () => {
    try {
      setTesting(true);
      const values = await form.validateFields([
        "name",
        "kind",
        "api_key",
        "base_url",
      ]);
      const key = (values.api_key as string | undefined)?.trim();
      if (!key) {
        message.warning(t("models.pleaseEnterApiKey"));
        return;
      }
      const kindValue = (values.kind as string) || "openai";
      const baseUrlValue = (values.base_url as string | undefined)?.trim() || null;
      const modelId =
        models.find((m) => m.enabled !== false)?.id || models[0]?.id;

      const outcome = await checkConnectionAndMaybeFetchModels({
        kind: kindValue,
        test: modelId
          ? () =>
              testProviderDraft({
                name: ((values.name as string) || "draft").trim(),
                kind: kindValue,
                api_key: key,
                base_url: baseUrlValue,
                model_id: modelId,
                embedding: isEmbeddingModel(
                  models.find((m) => m.id === modelId),
                ),
              })
          : undefined,
        fetchModels:
          kindValue === "openai"
            ? () =>
                fetchProviderModels({
                  kind: "openai",
                  api_key: key,
                  base_url: baseUrlValue,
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
        const remote: ProviderModel[] = outcome.fetchedModels.map((m) => ({
          id: m.id,
          name: m.name || m.id,
          // D7 (revised 2026-10-19): pulled models start disabled — the user
          // picks which ones to enable instead of inheriting preset defaults.
          enabled: false,
          input: ["text"],
          thinking: null,
        }));
        setModels((prev) => {
          const existing = new Set(prev.map((m) => m.id));
          const added = remote.filter((m) => !existing.has(m.id));
          addedCount = added.length;
          return [...prev, ...added];
        });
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
      } else if (outcome.fetchedModels) {
        message.success(
          t("models.testAndFetchSuccess", {
            latency: latencyText,
            count: addedCount,
          }),
        );
      } else {
        message.success(
          t("models.testConnectionSuccess", {
            name: (values.name as string) || "draft",
            latency: latencyText,
          }),
        );
      }
    } catch (err) {
      if (err && typeof err === "object" && "errorFields" in err) return;
      message.error(
        err instanceof Error
          ? err.message
          : t("models.testConnectionFailed", { error: "unknown" }),
      );
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();
      setSaving(true);

      const modelEntries = models.map((m) => {
        const entry: Record<string, unknown> = {
          id: m.id,
          name: m.name,
          enabled: m.enabled,
          input: m.input?.length ? m.input : ["text"],
          thinking: null,
        };
        if (m.max_tokens != null) entry.max_tokens = m.max_tokens;
        if (m.context_window != null) entry.context_window = m.context_window;
        if (m.reasoning) entry.reasoning = true;
        if (isEmbeddingModel(m)) {
          entry.embedding = true;
          entry.task = "embedding";
        }
        return entry;
      });

      await request<ProviderRow>(apiPrefix, {
        method: "POST",
        body: JSON.stringify({
          name: (values.name as string).trim(),
          kind: values.kind as string,
          base_url: (values.base_url as string | undefined)?.trim() || null,
          api_key: (values.api_key as string | undefined)?.trim() || null,
          models: modelEntries.length > 0 ? modelEntries : [],
          note: (values.note as string | undefined)?.trim() || null,
          ...((values.kind as string) === "openai"
            ? { stream_usage: values.stream_usage === true }
            : {}),
        }),
      });
      message.success(
        t("models.providerCreatedSimple", {
          name: (values.name as string).trim(),
        }),
      );
      if (setActiveOnSave) {
        const firstEnabled = models.find((m) => m.enabled !== false);
        if (firstEnabled) {
          try {
            await request("/providers/active-model", {
              method: "PUT",
              body: JSON.stringify({
                provider_name: (values.name as string).trim(),
                model: firstEnabled.id,
              }),
            });
          } catch {
            /* non-blocking: provider saved, active-model switch is best effort */
          }
        }
      }
      await onSaved();
      onCancel();
    } catch (error) {
      if (error && typeof error === "object" && "errorFields" in error) return;
      const errMsg =
        error instanceof Error ? error.message : t("models.createFailedSimple");
      message.error(errMsg);
    } finally {
      setSaving(false);
    }
  };

  const defaultKind = (initialValues?.kind as string) ?? "openai";

  return (
    <div className={styles.formPanel}>
      {title && (
        <div className={styles.formPanelHeader}>
          <span className={styles.formPanelTitle}>{title}</span>
        </div>
      )}
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          kind: defaultKind,
          stream_usage: false,
          ...initialValues,
        }}
        style={{ marginTop: title ? 8 : 16 }}
      >
        <Form.Item
          name="name"
          label={t("models.nameLabel")}
          rules={[{ required: true, message: t("models.pleaseEnterName") }]}
        >
          <Input placeholder={t("models.namePlaceholder")} />
        </Form.Item>

        <Form.Item
          name="kind"
          label={t("models.kindLabel")}
          rules={[{ required: true, message: t("models.pleaseSelectKind") }]}
        >
          <Select
            options={KINDS.map((k) => ({
              value: k.value,
              label:
                k.value === "openai"
                  ? t("models.kindOpenaiCompat")
                  : k.value === "anthropic"
                  ? "Anthropic"
                  : "AWS Bedrock",
            }))}
          />
        </Form.Item>

        <Form.Item
          name="base_url"
          label="Base URL"
          extra={t("models.baseUrlExtra")}
        >
          <Input placeholder="https://api.openai.com/v1" />
        </Form.Item>

        <Form.Item name="api_key" label="API Key">
          <Input.Password placeholder="sk-..." visibilityToggle />
        </Form.Item>

        <Form.Item name="note" label={t("models.noteLabel")}>
          <Input.TextArea rows={2} placeholder={t("models.notePlaceholder")} />
        </Form.Item>

        {kind === "openai" ? <StreamUsageAdvanced /> : null}
      </Form>

      <div style={{ marginBottom: 16 }}>
        <Button
          size="small"
          icon={<Zap size={12} />}
          loading={testing}
          onClick={() => void handleTestAndFetch()}
        >
          {t("models.testConnection")}
        </Button>
        {kind === "openai" ? <TestStreamHint /> : null}
      </div>

      <Divider orientation="left" style={{ fontSize: 13 }}>
        {t("models.manageModels")}
      </Divider>
      <ModelListEditor
        provider={draftProvider}
        models={models}
        onModelsChange={setModels}
        apiPrefix={apiPrefix}
        canTest={canTest}
        onTestModel={(modelId) => testDraftModel(modelId)}
      />

      <div className={styles.modalFooter} style={{ marginTop: 16 }}>
        <div className={styles.modalFooterLeft} />
        <div className={styles.modalFooterRight}>
          <Button icon={<X size={14} />} onClick={onCancel}>
            {t("common.cancel")}
          </Button>
          <Button
            type="primary"
            icon={<Save size={14} />}
            loading={saving}
            onClick={() => void handleSubmit()}
          >
            {t("common.save")}
          </Button>
        </div>
      </div>
    </div>
  );
}
