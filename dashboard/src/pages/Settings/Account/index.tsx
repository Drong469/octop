/**
 * Application settings page — keeps the 008 account layout (identity block +
 * titled sections, AvatarDropdown styles) and appends the new sections below:
 * font size, network proxy, storage. The account part itself is unchanged.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Button, Divider, Segmented, Tag } from "antd";
import { useTranslation } from "react-i18next";
import { message } from "@/utils/antdMessage";
import { authApi } from "../../../api/modules/auth";
import { preferencesApi } from "../../../api/modules/preferences";
import { applyUserLocale } from "../../../utils/locale";
import { apiErrorMessage } from "../../../utils/apiError";
import { isSsoPopupMessage, openSsoPopup } from "../../../utils/ssoPopup";
import { useUserRole } from "../../../hooks/useUserRole";
import {
  useCurrentUser,
  useSetCurrentUser,
} from "../../../hooks/useCurrentUser";
import PageShell from "../../../layouts/PageShell";
import PaletteSwitcher from "../../../components/PaletteSwitcher";
import FontScaleSlider from "../../../components/FontScaleSlider";
import { FONT_SCALE_STEPS } from "../../../styles/appearanceStorage";
import { useTheme } from "../../../context/ThemeContext";
import { ProfileAvatarPicker } from "../../Admin/Users/ProfileAvatar";
import feishuIcon from "../../../assets/channels/feishu.svg";
import dingtalkIcon from "../../../assets/channels/dingtalk.svg";
import wecomIcon from "../../../assets/channels/wecom.svg";
import ProxySection from "./components/ProxySection";
import StorageSection from "./components/StorageCard";
import styles from "../../../components/AvatarDropdown.module.less";

const APP_OAUTH_KINDS = new Set(["feishu", "dingtalk", "wecom"]);

function oauthProviderIcon(kind: string): ReactNode {
  const src =
    kind === "feishu"
      ? feishuIcon
      : kind === "dingtalk"
      ? dingtalkIcon
      : kind === "wecom"
      ? wecomIcon
      : undefined;
  if (!src) return null;
  return <img src={src} alt="" style={{ width: 16, height: 16 }} />;
}

export default function AppSettingsPage() {
  const { t, i18n } = useTranslation();
  const user = useCurrentUser();
  const setUser = useSetCurrentUser();
  const { fontScale, setFontScale } = useTheme();
  const role = useUserRole();

  const [ssoProviders, setSsoProviders] = useState<
    { kind: string; display_name: string; enabled: boolean }[]
  >([]);
  const [ssoBindingKind, setSsoBindingKind] = useState<string | null>(null);

  const handleLocaleChange = (val: string) => {
    void preferencesApi
      .setLocale(val)
      .then(async (prefs) => {
        await applyUserLocale(prefs.locale);
        if (user) setUser({ ...user, locale: prefs.locale });
      })
      .catch((e) => {
        message.error(e instanceof Error ? e.message : String(e));
      });
  };

  const handleBindOauth = async (kind: string) => {
    const popup = openSsoPopup();
    setSsoBindingKind(kind);
    try {
      const { authorization_url } = await authApi.startOauthBind(kind, "/chat");
      if (popup && !popup.closed) {
        popup.location.href = authorization_url;
        const timer = window.setInterval(() => {
          if (!popup || popup.closed) {
            window.clearInterval(timer);
            setSsoBindingKind(null);
          }
        }, 400);
      } else {
        popup?.close();
        message.error(t("account.ssoPopupBlocked"));
        setSsoBindingKind(null);
      }
    } catch (err) {
      popup?.close();
      message.error(apiErrorMessage(err, t("account.ssoBindFailed"), t));
      setSsoBindingKind(null);
    }
  };

  const handleUnbindOauth = async (kind: string) => {
    setSsoBindingKind(kind);
    try {
      const next = await authApi.unbindOauth(kind);
      setUser(next);
      message.success(t("account.ssoUnbindSuccess"));
    } catch (err) {
      message.error(apiErrorMessage(err, t("account.ssoUnbindFailed"), t));
    } finally {
      setSsoBindingKind(null);
    }
  };

  useEffect(() => {
    void authApi
      .me()
      .then((next) => setUser(next))
      .catch(() => undefined);
    void authApi
      .getOauthStatus()
      .then((status) =>
        setSsoProviders(status.providers.filter((item) => item.enabled)),
      )
      .catch(() => undefined);
    // Hydrate once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isSsoPopupMessage(event, window.location.origin)) return;
      setSsoBindingKind(null);
      if (!event.data.ok) {
        const code = event.data.error || "generic";
        message.error(
          t(`login.oidcError.${code}`, {
            defaultValue: t("login.oidcError.generic"),
          }),
        );
        return;
      }
      void authApi
        .me()
        .then((next) => {
          setUser(next);
          message.success(t("account.ssoBindSuccess"));
        })
        .catch(() => undefined);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [setUser, t]);

  const displayName = user?.display_name || user?.username || "—";
  const roleLabel =
    role === "admin" ? t("account.roleAdmin") : t("account.roleUser");
  const currentLang = i18n.language?.startsWith("zh") ? "zh" : "en";

  const bindableProviders = ssoProviders.filter((item) =>
    APP_OAUTH_KINDS.has(item.kind),
  );
  const linkedKinds = new Set(
    (user?.sso_identities ?? [])
      .map((item) => item.kind)
      .concat(user?.sso_kind ? [user.sso_kind] : []),
  );
  const providerDisplayName = (kind: string, displayNameValue?: string) =>
    displayNameValue?.trim() ||
    t(`login.providerKind.${kind}`, { defaultValue: kind });
  const canUnbindKind = (kind: string) =>
    linkedKinds.has(kind) &&
    (user?.has_password !== false || linkedKinds.size > 1);

  const ssoRows: { kind: string; display_name: string }[] = [];
  const seenSsoKinds = new Set<string>();
  for (const provider of bindableProviders) {
    ssoRows.push({
      kind: provider.kind,
      display_name: provider.display_name,
    });
    seenSsoKinds.add(provider.kind);
  }
  for (const kind of linkedKinds) {
    if (!APP_OAUTH_KINDS.has(kind) || seenSsoKinds.has(kind)) continue;
    ssoRows.push({ kind, display_name: "" });
  }

  return (
    <PageShell
      title={t("nav.adminAdvanced")}
      subtitle={t("settingsCenter.appSettingsSubtitle")}
    >
      <div className={styles.settingsBody}>
        <div className={styles.settingsIdentity}>
          <span className={styles.settingsIdentityName}>{displayName}</span>
          {user?.username ? (
            <span className={styles.settingsIdentityHandle}>
              @{user.username}
            </span>
          ) : null}
          <Tag
            color={role === "admin" ? "blue" : "default"}
            className={styles.roleTag}
          >
            {roleLabel}
          </Tag>
        </div>

        <section className={styles.settingsSection}>
          <div className={styles.settingsSectionHead}>
            <h3 className={styles.settingsSectionTitle}>
              {t("account.avatar")}
            </h3>
            <p className={styles.settingsSectionDesc}>
              {t("account.avatarHint")}
            </p>
          </div>
          {user ? (
            <div className={styles.settingsAvatarPicker}>
              <ProfileAvatarPicker
                kind="user"
                avatarUrl={user.avatar_url}
                icon={user.avatar_icon}
                onSelectIcon={async (icon) => {
                  if (user) {
                    setUser({ ...user, avatar_icon: icon, avatar_url: null });
                  }
                  try {
                    setUser(await authApi.setAvatarIcon(icon));
                  } catch (err) {
                    message.error(
                      apiErrorMessage(err, t("experts.avatarUploadFailed"), t),
                    );
                    throw err;
                  }
                }}
                onPick={async (file) => {
                  try {
                    const result = await authApi.uploadAvatar(file);
                    setUser({ ...user, avatar_url: result.avatar_url });
                  } catch (err) {
                    message.error(
                      apiErrorMessage(err, t("experts.avatarUploadFailed"), t),
                    );
                    throw err;
                  }
                }}
                onRemove={async () => {
                  try {
                    await authApi.deleteAvatar();
                    setUser({ ...user, avatar_url: null });
                  } catch (err) {
                    message.error(
                      apiErrorMessage(err, t("experts.avatarRemoveFailed"), t),
                    );
                    throw err;
                  }
                }}
              />
            </div>
          ) : null}
        </section>

        <Divider className={styles.settingsDivider} />

        <section className={styles.settingsSection}>
          <div className={styles.settingsSectionHead}>
            <h3 className={styles.settingsSectionTitle}>
              {t("account.language")}
            </h3>
            <p className={styles.settingsSectionDesc}>
              {t("account.languageHint")}
            </p>
          </div>
          <Segmented
            block
            value={currentLang}
            options={[
              { label: t("account.langZh"), value: "zh" },
              { label: t("account.langEn"), value: "en" },
            ]}
            onChange={(val) => handleLocaleChange(val as string)}
          />
        </section>

        <Divider className={styles.settingsDivider} />

        <section className={styles.settingsSection}>
          <div className={styles.settingsSectionHead}>
            <h3 className={styles.settingsSectionTitle}>
              {t("account.palette")}
            </h3>
            <p className={styles.settingsSectionDesc}>
              {t("account.paletteHint")}
            </p>
          </div>
          <PaletteSwitcher />
        </section>

        <Divider className={styles.settingsDivider} />

        <section className={styles.settingsSection}>
          <div className={styles.settingsSectionHead}>
            <h3 className={styles.settingsSectionTitle}>
              {t("account.fontScale")}
            </h3>
            <p className={styles.settingsSectionDesc}>
              {t("account.fontScaleHint")}
            </p>
          </div>
          <FontScaleSlider
            value={fontScale}
            steps={FONT_SCALE_STEPS.length}
            labels={{
              small: t("account.fontScaleSmall"),
              default: t("account.fontScaleDefault"),
              large: t("account.fontScaleLarge"),
            }}
            onChange={setFontScale}
          />
        </section>

        <Divider className={styles.settingsDivider} />

        <ProxySection />

        <Divider className={styles.settingsDivider} />

        <StorageSection />

        {ssoRows.length > 0 && (
          <>
            <Divider className={styles.settingsDivider} />
            <section className={styles.settingsSection}>
              <div className={styles.settingsSectionHead}>
                <h3 className={styles.settingsSectionTitle}>
                  {t("account.ssoTitle")}
                </h3>
                <p className={styles.settingsSectionDesc}>
                  {t("account.ssoHint")}
                </p>
              </div>
              <ul className={styles.ssoList}>
                {ssoRows.map((provider) => {
                  const name = providerDisplayName(
                    provider.kind,
                    provider.display_name,
                  );
                  const linked = linkedKinds.has(provider.kind);
                  const busy = ssoBindingKind === provider.kind;
                  return (
                    <li key={provider.kind} className={styles.ssoRow}>
                      <span className={styles.ssoIcon} aria-hidden>
                        {oauthProviderIcon(provider.kind)}
                      </span>
                      <div className={styles.ssoMeta}>
                        <span className={styles.ssoName}>{name}</span>
                        <span className={styles.ssoStatus}>
                          {linked
                            ? t("account.ssoStatusLinked")
                            : t("account.ssoStatusUnlinked")}
                        </span>
                      </div>
                      {linked ? (
                        canUnbindKind(provider.kind) ? (
                          <Button
                            size="small"
                            danger
                            loading={busy}
                            disabled={ssoBindingKind !== null && !busy}
                            onClick={() =>
                              void handleUnbindOauth(provider.kind)
                            }
                          >
                            {t("account.ssoDisconnect")}
                          </Button>
                        ) : null
                      ) : (
                        <Button
                          size="small"
                          type="primary"
                          loading={busy}
                          disabled={ssoBindingKind !== null && !busy}
                          onClick={() => void handleBindOauth(provider.kind)}
                        >
                          {t("account.ssoConnect")}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          </>
        )}
      </div>
    </PageShell>
  );
}
