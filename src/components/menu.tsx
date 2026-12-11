"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * A small dropdown: a trigger button and a panel that closes on outside
 * click, Escape, or when an item inside is chosen.
 */
export function Menu({
  label,
  trigger,
  triggerClassName = "",
  align = "left",
  side = "bottom",
  panelClassName = "",
  children,
}: {
  label: string;
  trigger: ReactNode;
  triggerClassName?: string;
  align?: "left" | "right";
  side?: "bottom" | "top";
  panelClassName?: string;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={triggerClassName}
      >
        {trigger}
      </button>
      {open ? (
        <div
          id={id}
          role="menu"
          onClick={(e) => {
            // Close after following a link. Buttons close through the render
            // function, so form submits aren't cut short by unmounting.
            if ((e.target as HTMLElement).closest("a")) close();
          }}
          className={`absolute z-50 min-w-56 animate-pop rounded-[14px] border border-line bg-surface p-1.5 shadow-[0_18px_50px_rgb(14_15_23/0.16)] ${
            align === "right" ? "right-0" : "left-0"
          } ${side === "top" ? "bottom-full mb-2" : "top-full mt-2"} ${panelClassName}`}
        >
          {typeof children === "function" ? children(close) : children}
        </div>
      ) : null}
    </div>
  );
}

export const menuItemClass =
  "flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2 text-left text-[14px] font-semibold text-ink hover:bg-tint disabled:opacity-50";
