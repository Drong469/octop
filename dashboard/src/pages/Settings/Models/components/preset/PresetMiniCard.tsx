/**
 * PresetMiniCard — compact preset entry used inside the preset dropdown.
 *
 * Shows only the vendor logo and name (plus optional "N sites" hint and a
 * configured dot). Detailed configuration does not live here: clicking hands
 * off to the page-level inline ProviderFormPanel (or the edit drawer when the
 * preset is already configured).
 */
import { useTranslation } from "react-i18next";
import { getProviderLogo, customProviderLogo } from "../../../../../assets/providers";
import styles from "../../index.module.less";

interface PresetMiniCardProps {
  name: string;
  logoId?: string;
  /** Already configured → green dot + edit semantics. */
  configured?: boolean;
  /** Number of sites for multi-site vendors (renders "N 个站点"). */
  siteCount?: number;
  onClick: () => void;
}

export function PresetMiniCard({
  name,
  logoId,
  configured = false,
  siteCount,
  onClick,
}: PresetMiniCardProps) {
  const { t } = useTranslation();
  const logo = (logoId ? getProviderLogo(logoId) : undefined) ?? customProviderLogo;

  return (
    <button
      type="button"
      className={
        configured ? `${styles.miniCard} ${styles.miniCardConfigured}` : styles.miniCard
      }
      onClick={onClick}
      title={name}
    >
      {logo && <img src={logo} alt="" className={styles.miniCardLogo} />}
      <span className={styles.miniCardName}>{name}</span>
      {siteCount != null && siteCount > 1 && (
        <span className={styles.miniCardMeta}>
          {t("models.sitesCount", { count: siteCount })}
        </span>
      )}
      {configured && (
        <span className={styles.miniCardDot} data-testid="preset-configured-dot" />
      )}
    </button>
  );
}
