import { useEffect, useState } from "react";
import { Info } from "lucide-react";
import { updateApi } from "../../api/modules/update";
import styles from "./index.module.less";

/** Static local version row used at the bottom of the account menu. */
export default function CurrentVersionBadge() {
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    updateApi
      .getLocalVersion()
      .then((next) => {
        // get_local_version() returns 0.0.0 when metadata is unreadable.
        if (!cancelled && next && next !== "0.0.0") setVersion(next);
      })
      .catch(() => {
        // Version display is optional; do not break the account menu.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!version) return null;
  return (
    <div className={styles.versionRow}>
      <Info size={16} strokeWidth={1.8} />
      <span>v{version}</span>
    </div>
  );
}
