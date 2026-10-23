import { useEffect, useState } from "react";
import { Button, Card, Input, Modal, Skeleton, Typography } from "antd";
import { useTranslation } from "react-i18next";
import { message } from "@/utils/antdMessage";
import { authApi } from "../../../../api/modules/auth";
import {
  preferencesApi,
  type UserPreferences,
} from "../../../../api/modules/preferences";
import { useSetCurrentUser } from "../../../../hooks/useCurrentUser";

const { Paragraph, Text } = Typography;
const { TextArea } = Input;

type ProfileKey =
  | "profile_user_name"
  | "profile_ai_name"
  | "profile_persona"
  | "profile_custom_instructions";

interface CardSpec {
  key: Exclude<ProfileKey, "profile_custom_instructions">;
  titleKey: string;
  hintKey: string;
  placeholderKey: string;
  maxLength: number;
  multiline: boolean;
}

const CARDS: CardSpec[] = [
  {
    key: "profile_user_name",
    titleKey: "personalization.profile.userNameTitle",
    hintKey: "personalization.profile.userNameHint",
    placeholderKey: "personalization.profile.userNamePlaceholder",
    maxLength: 40,
    multiline: false,
  },
  {
    key: "profile_ai_name",
    titleKey: "personalization.profile.aiNameTitle",
    hintKey: "personalization.profile.aiNameHint",
    placeholderKey: "personalization.profile.aiNamePlaceholder",
    maxLength: 40,
    multiline: false,
  },
  {
    key: "profile_persona",
    titleKey: "personalization.profile.personaTitle",
    hintKey: "personalization.profile.personaHint",
    placeholderKey: "personalization.profile.personaPlaceholder",
    maxLength: 4000,
    multiline: true,
  },
];

/**
 * Global identity settings — one copy per user, projected into every agent's
 * workspace by the backend on start and after each save.
 */
export default function ProfilePanel() {
  const { t } = useTranslation();
  const setCurrentUser = useSetCurrentUser();
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [editing, setEditing] = useState<CardSpec | null>(null);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [customDraft, setCustomDraft] = useState("");

  useEffect(() => {
    let cancelled = false;
    preferencesApi
      .get()
      .then((data) => {
        if (cancelled) return;
        setPrefs(data);
        setCustomDraft(data.profile_custom_instructions ?? "");
      })
      .catch(() => {
        if (!cancelled) message.error(t("personalization.profile.loadFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const save = async (key: ProfileKey, raw: string) => {
    setSaving(true);
    try {
      const value = raw.trim();
      const next = await preferencesApi.patch({ [key]: value || null });
      setPrefs(next);
      setCustomDraft(next.profile_custom_instructions ?? "");
      if (key === "profile_user_name") {
        // 这同时也是账户的显示名：两处始终是同一个称呼。
        setCurrentUser(await authApi.updateProfile(value || null));
      }
      message.success(t("personalization.profile.saved"));
      setEditing(null);
    } catch {
      message.error(t("personalization.profile.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  if (!prefs) {
    return <Skeleton active paragraph={{ rows: 4 }} />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {CARDS.map((card) => {
        const value = prefs[card.key];
        return (
          <Card
            key={card.key}
            size="small"
            title={t(card.titleKey)}
            extra={
              <Button
                type="link"
                size="small"
                onClick={() => {
                  setEditing(card);
                  setDraft(value ?? "");
                }}
              >
                {t("personalization.profile.edit")}
              </Button>
            }
          >
            <Paragraph
              type="secondary"
              style={{ marginBottom: 6, fontSize: 12 }}
            >
              {t(card.hintKey)}
            </Paragraph>
            {value ? (
              <Paragraph
                style={{ marginBottom: 0, whiteSpace: "pre-wrap" }}
                ellipsis={
                  card.multiline ? { rows: 4, expandable: true } : undefined
                }
              >
                {value}
              </Paragraph>
            ) : (
              <Paragraph type="secondary" style={{ marginBottom: 0 }}>
                {t("personalization.profile.empty")}
              </Paragraph>
            )}
          </Card>
        );
      })}

      <Card
        size="small"
        title={t("personalization.profile.customTitle")}
        extra={
          <Button
            type="primary"
            size="small"
            loading={saving}
            onClick={() =>
              void save("profile_custom_instructions", customDraft)
            }
          >
            {t("personalization.profile.save")}
          </Button>
        }
      >
        <Paragraph type="secondary" style={{ marginBottom: 6, fontSize: 12 }}>
          {t("personalization.profile.customHint")}
        </Paragraph>
        <TextArea
          value={customDraft}
          onChange={(event) => setCustomDraft(event.target.value)}
          placeholder={t("personalization.profile.customPlaceholder")}
          maxLength={1500}
          autoSize={{ minRows: 3, maxRows: 8 }}
        />
        <div style={{ textAlign: "right", marginTop: 4 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {customDraft.length} / 1500
          </Text>
        </div>
      </Card>

      <Modal
        open={editing !== null}
        title={editing ? t(editing.titleKey) : ""}
        okText={t("personalization.profile.save")}
        cancelText={t("personalization.profile.cancel")}
        confirmLoading={saving}
        onCancel={() => setEditing(null)}
        onOk={() => {
          if (editing) void save(editing.key, draft);
        }}
        destroyOnHidden
      >
        {editing?.multiline ? (
          <TextArea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={t(editing.placeholderKey)}
            maxLength={editing.maxLength}
            showCount
            autoSize={{ minRows: 6, maxRows: 14 }}
          />
        ) : (
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={editing ? t(editing.placeholderKey) : ""}
            maxLength={editing?.maxLength}
          />
        )}
      </Modal>
    </div>
  );
}
