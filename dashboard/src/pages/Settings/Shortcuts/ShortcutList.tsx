/**
 * The key map as a three-column table (command / binding / actions).
 *
 * Editable rows can be re-recorded in place: clicking the key caps swaps them
 * for a capture field, and the next combination is validated (modifier rules,
 * then conflicts) before it is committed. Read-only rows stay grey and show a
 * dash where the actions belong.
 */
import { useEffect, useState } from "react";
import { Button, Modal, Tooltip } from "antd";
import { Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { accelFromEvent, displayKeys } from "../../../shortcuts/accel";
import { ACTIONS, type ShortcutActionId } from "../../../shortcuts/actions";
import { findConflict } from "../../../shortcuts/conflicts";
import {
  isAllowedAccel,
  MODIFIER_KEYS,
  RESERVED_ACCELERATORS,
} from "../../../shortcuts/rules";
import { setShortcutRecording } from "../../../shortcuts/recording";
import { countChangedBindings } from "../../../shortcuts/storage";
import styles from "./ShortcutList.module.less";

type Props = {
  bindings: Record<ShortcutActionId, string | null>;
  onReset: () => void;
  onClear: (id: ShortcutActionId) => void;
  onCommit: (id: ShortcutActionId, accel: string) => void;
  resetDisabled: boolean;
};

type RecorderError =
  | { kind: "needModifier" }
  | { kind: "reserved" }
  | { kind: "conflict"; owner: ShortcutActionId; accel: string };

export default function ShortcutList({
  bindings,
  onReset,
  onClear,
  onCommit,
  resetDisabled,
}: Props) {
  const { t } = useTranslation();
  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);
  const [error, setError] = useState<RecorderError | null>(null);
  const [confirmingReset, setConfirmingReset] = useState(false);

  const changedCount = countChangedBindings(bindings);

  // Leaving the page mid-capture must not leave the global flag stuck on, or
  // every shortcut in the app would go dead until a reload.
  useEffect(() => () => setShortcutRecording(false), []);

  const stopRecording = () => {
    setRecordingId(null);
    setError(null);
    setShortcutRecording(false);
  };

  const startRecording = (id: ShortcutActionId) => {
    setRecordingId(id);
    setError(null);
    setShortcutRecording(true);
  };

  const handleKeyDown = (id: ShortcutActionId, event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      stopRecording();
      return;
    }

    // A modifier plus Backspace/Delete is the documented way to unbind.
    if (
      (event.ctrlKey || event.metaKey) &&
      (event.key === "Backspace" || event.key === "Delete")
    ) {
      event.preventDefault();
      onClear(id);
      stopRecording();
      return;
    }

    // Any further key press supersedes the previous complaint.
    setError(null);

    // Wait for the main key; modifiers alone are not a combination.
    if (MODIFIER_KEYS.has(event.key)) return;

    event.preventDefault();

    const accel = accelFromEvent({
      key: event.key,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
    });

    if (!isAllowedAccel(accel)) {
      setError({
        kind: RESERVED_ACCELERATORS.has(accel) ? "reserved" : "needModifier",
      });
      return;
    }

    const owner = findConflict(bindings, id, accel);
    if (owner) {
      setError({ kind: "conflict", owner, accel });
      return;
    }

    onCommit(id, accel);
    stopRecording();
  };

  const errorText = (() => {
    if (!error) return null;
    if (error.kind === "needModifier") return t("shortcutsPage.needModifier");
    if (error.kind === "reserved") return t("shortcutsPage.reserved");
    return t("shortcutsPage.conflict", {
      accel: error.accel,
      action: t(`shortcutsPage.action.${error.owner}`),
    });
  })();

  return (
    <div className={styles.list}>
      <div className={styles.toolbar}>
        <span className={styles.count} data-testid="shortcut-count">
          {t("shortcutsPage.count", { count: ACTIONS.length })}
        </span>
        <Button
          size="small"
          onClick={() => setConfirmingReset(true)}
          disabled={resetDisabled}
        >
          {t("shortcutsPage.reset")}
        </Button>
      </div>

      <Modal
        open={confirmingReset}
        title={t("shortcutsPage.resetConfirmTitle")}
        okText={t("shortcutsPage.resetConfirmOk")}
        cancelText={t("shortcutsPage.resetConfirmCancel")}
        okButtonProps={{ danger: true }}
        onOk={() => {
          onReset();
          setConfirmingReset(false);
        }}
        onCancel={() => setConfirmingReset(false)}
        destroyOnHidden
      >
        {t("shortcutsPage.resetConfirmBody", { count: changedCount })}
      </Modal>

      <div className={styles.head}>
        <span data-testid="shortcut-column">
          {t("shortcutsPage.columnCommand")}
        </span>
        <span data-testid="shortcut-column">
          {t("shortcutsPage.columnBinding")}
        </span>
        <span data-testid="shortcut-column">
          {t("shortcutsPage.columnActions")}
        </span>
      </div>

      {ACTIONS.map((action) => {
        const accel = bindings[action.id];
        const keys = accel ? displayKeys(accel) : [];
        const isRecording = recordingId === action.id;

        return (
          <div
            key={action.id}
            data-testid="shortcut-row"
            data-action={action.id}
            data-readonly={action.readOnly}
            className={[styles.row, action.readOnly ? styles.rowReadOnly : ""]
              .filter(Boolean)
              .join(" ")}
          >
            <span className={styles.label}>
              {t(`shortcutsPage.action.${action.id}`)}
            </span>

            <span className={styles.keysCell}>
              {isRecording ? (
                <input
                  data-testid="shortcut-recorder"
                  className={[
                    styles.recorder,
                    error ? styles.recorderInvalid : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  autoFocus
                  readOnly
                  value={t("shortcutsPage.recording")}
                  onKeyDown={(event) => handleKeyDown(action.id, event)}
                  onBlur={stopRecording}
                />
              ) : action.readOnly ? (
                <span className={styles.keys}>
                  {keys.map((key, index) => (
                    <span
                      key={`${action.id}-${index}`}
                      className={`${styles.capsule} ${styles.capsuleReadOnly}`}
                    >
                      {key}
                    </span>
                  ))}
                </span>
              ) : (
                <button
                  type="button"
                  data-recorder
                  disabled={recordingId !== null}
                  aria-label={t(`shortcutsPage.action.${action.id}`)}
                  className={styles.keysButton}
                  onClick={() => startRecording(action.id)}
                >
                  {keys.length > 0 ? (
                    keys.map((key, index) => (
                      <span
                        key={`${action.id}-${index}`}
                        className={styles.capsule}
                      >
                        {key}
                      </span>
                    ))
                  ) : (
                    <span
                      className={`${styles.capsule} ${styles.capsuleMuted}`}
                    >
                      {t("shortcutsPage.unset")}
                    </span>
                  )}
                </button>
              )}

              {isRecording && errorText ? (
                <span data-testid="shortcut-error" className={styles.error}>
                  {errorText}
                </span>
              ) : null}
            </span>

            <span className={styles.actions}>
              {action.readOnly ? (
                <span className={styles.dash}>—</span>
              ) : accel ? (
                <Tooltip title={t("shortcutsPage.clear")}>
                  <button
                    type="button"
                    aria-label={t("shortcutsPage.clear")}
                    className={styles.clearButton}
                    onClick={() => onClear(action.id)}
                  >
                    <Trash2 size={15} strokeWidth={1.6} />
                  </button>
                </Tooltip>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}
