"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { applyTheme, THEME_KEY, type ThemeChoice } from "@/lib/theme";

const OPTIONS: { id: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { id: "system", label: "System", icon: Monitor },
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
];

const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function current(): ThemeChoice {
  const t = localStorage.getItem(THEME_KEY);
  return t === "light" || t === "dark" ? t : "system";
}

/**
 * System / Light / Dark, saved in this browser.
 * `compact` shows icons only, for the client-facing booking pages.
 */
export function ThemeSwitch({ compact = false }: { compact?: boolean }) {
  const choice = useSyncExternalStore(subscribe, current, () => "system" as ThemeChoice);
  return (
    <div
      role="radiogroup"
      aria-label="Appearance"
      className={
        compact
          ? "inline-flex gap-0.5 rounded-[12px] border border-line bg-surface p-0.5"
          : "grid grid-cols-3 gap-1 rounded-[12px] bg-canvas p-1"
      }
    >
      {OPTIONS.map(({ id, label, icon: Icon }) => {
        const on = choice === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={compact ? label : undefined}
            title={compact ? label : undefined}
            onClick={() => {
              applyTheme(id);
              listeners.forEach((l) => l());
            }}
            className={`flex items-center justify-center gap-1.5 rounded-[9px] text-xs font-bold transition-colors ${
              compact ? "size-9" : "px-2 py-1.5"
            } ${on ? (compact ? "bg-tint text-brand" : "bg-surface text-ink shadow-soft") : "text-muted hover:text-ink"}`}
          >
            <Icon size={compact ? 16 : 14} aria-hidden /> {compact ? null : label}
          </button>
        );
      })}
    </div>
  );
}
