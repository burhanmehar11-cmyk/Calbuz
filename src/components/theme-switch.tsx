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

/** System / Light / Dark, saved in this browser. */
export function ThemeSwitch() {
  const choice = useSyncExternalStore(subscribe, current, () => "system" as ThemeChoice);
  return (
    <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-3 gap-1 rounded-[12px] bg-canvas p-1">
      {OPTIONS.map(({ id, label, icon: Icon }) => {
        const on = choice === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => {
              applyTheme(id);
              listeners.forEach((l) => l());
            }}
            className={`flex items-center justify-center gap-1.5 rounded-[9px] px-2 py-1.5 text-xs font-bold transition-colors ${
              on ? "bg-surface text-ink shadow-soft" : "text-muted hover:text-ink"
            }`}
          >
            <Icon size={14} aria-hidden /> {label}
          </button>
        );
      })}
    </div>
  );
}
