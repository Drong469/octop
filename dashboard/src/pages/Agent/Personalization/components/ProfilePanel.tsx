import { useEffect, useState } from "react";
import { Button, Card, Input, Skeleton, Typography } from "antd";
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

type CardKey = Exclude<ProfileKey, "profile_custom_instructions">;

interface CardSpec {
  key: CardKey;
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

const CUSTOM_KEY = "profile_custom_instructions" as const;

type PrefsSlice = Partial<Record<ProfileKey, string | null>>;

function draftsFromPrefs(prefs: PrefsSlice): Record<ProfileKey, string> {
  return {
    profile_user_name: prefs.profile_user_name ?? "",
    profile_ai_name: prefs.profile_ai_name ?? "",
    profile_persona: prefs.profile_persona ?? "",
    profile_custom_instructions: prefs.profile_custom_instructions ?? "",
  };
}

const EMPTY_DRAFTS = draftsFromPrefs({});

/**
 * 内容没变就返回原对象：effect 里的 setState 必须收敛，否则依赖不稳定时会自激。
 */
function mergeDrafts(
  prev: Record<ProfileKey, string>,
  prefs: PrefsSlice,
): Record<ProfileKey, string> {
  const next = draftsFromPrefs(prefs);
  const same = (Object.keys(next) as ProfileKey[]).every(
    (key) => prev[key] === next[key],
  );
  return same ? prev : next;
}

/**
 * Global identity settings — one copy per user, projected into every agent's
 * workspace by the backend on start and after each save.
 *
 * 卡片内直接编辑：不再弹输入框，改完点右上角「保存」。
 */
export default function ProfilePanel() {
  const { t } = useTranslation();
  const setCurrentUser = useSetCurrentUser();
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);
  const [drafts, setDrafts] =
    useState<Record<ProfileKey, string>>(EMPTY_DRAFTS);
  const [savingKey, setSavingKey] = useState<ProfileKey | null>(null);

  useEffect(() => {
    let cancelled = false;
    preferencesApi
      .get()
      .then((data) => {
        if (cancelled) return;
        setPrefs(data);
        setDrafts((prev) => mergeDrafts(prev, data));
      })
      .catch(() => {
        if (!cancelled) message.error(t("personalization.profile.loadFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const updateDraft = (key: ProfileKey, value: string) =>
    setDrafts((prev) => ({ ...prev, [key]: value }));

  const save = async (key: ProfileKey) => {
    const value = drafts[key].trim();
    setSavingKey(key);
    try {
      const next = await preferencesApi.patch({ [key]: value || null });
      setPrefs(next);
      // 只回填这一项：别的卡片可能正有未保存的改动。
      setDrafts((prev) => ({ ...prev, [key]: next[key] ?? "" }));
      if (key === "profile_user_name") {
        // 这同时也是账户的显示名：两处始终是同一个称呼。
        setCurrentUser(await authApi.updateProfile(value || null));
      }
      message.success(t("personalization.profile.saved"));
    } catch {
      message.error(t("personalization.profile.saveFailed"));
    } finally {
      setSavingKey(null);
    }
  };

  if (!prefs) {
    return <Skeleton active paragraph={{ rows: 4 }} />;
  }

  const isDirty = (key: ProfileKey) => drafts[key] !== (prefs[key] ?? "");

  const saveButton = (key: ProfileKey) => (
    <Button
      type="primary"
      size="small"
      loading={savingKey === key}
      disabled={!isDirty(key) || savingKey !== null}
      onClick={() => void save(key)}
    >
      {t("personalization.profile.save")}
    </Button>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {CARDS.map((card) => (
        <Card
          key={card.key}
          size="small"
          title={t(card.titleKey)}
          extra={saveButton(card.key)}
        >
          <Paragraph type="secondary" style={{ marginBottom: 6, fontSize: 12 }}>
            {t(card.hintKey)}
          </Paragraph>
          {card.multiline ? (
            <TextArea
              value={drafts[card.key]}
              onChange={(event) => updateDraft(card.key, event.target.value)}
              placeholder={t(card.placeholderKey)}
              maxLength={card.maxLength}
              autoSize={{ minRows: 2, maxRows: 6 }}
            />
          ) : (
            <Input
              value={drafts[card.key]}
              onChange={(event) => updateDraft(card.key, event.target.value)}
              placeholder={t(card.placeholderKey)}
              maxLength={card.maxLength}
            />
          )}
        </Card>
      ))}

      <Card
        size="small"
        title={t("personalization.profile.customTitle")}
        extra={saveButton(CUSTOM_KEY)}
      >
        <Paragraph type="secondary" style={{ marginBottom: 6, fontSize: 12 }}>
          {t("personalization.profile.customHint")}
        </Paragraph>
        <TextArea
          value={drafts[CUSTOM_KEY]}
          onChange={(event) => updateDraft(CUSTOM_KEY, event.target.value)}
          placeholder={t("personalization.profile.customPlaceholder")}
          maxLength={1500}
          autoSize={{ minRows: 3, maxRows: 8 }}
        />
        <div style={{ textAlign: "right", marginTop: 4 }}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {drafts[CUSTOM_KEY].length} / 1500
          </Text>
        </div>
      </Card>
    </div>
  );
}
