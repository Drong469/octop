import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import styles from "./PixelCompanion.module.less";

const SHEETS = import.meta.glob("../../../assets/companion/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

const COMPANIONS = [
  "c0",
  "feline1",
  "x0",
  "claude",
  "gpt",
  "gemini",
  "grok",
  "kimi",
  "deepseek",
  "doubao",
];

const STUDIO = new Set(["c0", "feline1", "x0"]);

const ACTIONS = ["wave", "cheer", "work", "coffee", "read", "nap"];

const STUDIO_MS: Record<string, number> = {
  idle: 2000,
  wave: 920,
  cheer: 880,
  work: 1000,
  coffee: 1600,
  read: 1440,
  nap: 2000,
};

const AI_MS: Record<string, number> = {
  idle: 2000,
  wave: 1000,
  cheer: 920,
  work: 800,
  coffee: 1400,
  read: 1600,
  nap: 1840,
};

const STORAGE_PREFIX = "octop.companion.";

function readCompanion(agentId: string): string {
  const key = `${STORAGE_PREFIX}${agentId || "default"}`;
  const stored = localStorage.getItem(key);
  if (stored && COMPANIONS.includes(stored)) {
    return stored;
  }
  const picked = COMPANIONS[Math.floor(Math.random() * COMPANIONS.length)];
  localStorage.setItem(key, picked);
  return picked;
}

function sheet(companion: string, action: string): string {
  return SHEETS[`../../../assets/companion/${companion}-${action}.png`] ?? "";
}

function duration(companion: string, action: string): number {
  const table = STUDIO.has(companion) ? STUDIO_MS : AI_MS;
  return table[action] ?? 2000;
}

interface PixelCompanionProps {
  agentId?: string | null;
  leading?: boolean;
}

export default function PixelCompanion({
  agentId,
  leading = false,
}: PixelCompanionProps) {
  const { t, i18n } = useTranslation();
  const [companion] = useState(() => readCompanion(agentId || ""));
  const [action, setAction] = useState<string | null>(null);
  const nextAction = useRef(0);

  const current = action ?? "idle";
  const indent = leading
    ? styles.leading
    : i18n.language?.startsWith("zh")
    ? styles.tight
    : "";

  const handleClick = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    setAction(ACTIONS[nextAction.current % ACTIONS.length]);
    nextAction.current += 1;
  };

  return (
    <button
      type="button"
      className={[styles.companion, indent].filter(Boolean).join(" ")}
      onClick={handleClick}
      aria-label={t("chatWelcome.companionAction")}
    >
      <span
        key={current}
        className={styles.sprite}
        style={{
          backgroundImage: `url("${sheet(companion, current)}")`,
          animationDuration: `${duration(companion, current)}ms`,
          animationIterationCount: action ? 1 : "infinite",
        }}
        onAnimationEnd={() => setAction(null)}
      />
    </button>
  );
}
