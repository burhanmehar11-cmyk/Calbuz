"use client";

import { useT } from "@/components/lang";
import { useLayoutEffect, useRef, useState } from "react";

/** Long text clamped to a few lines, with a Show more / Show less toggle when it overflows. */
export function ShowMore({ text, lines = 3, className = "" }: { text: string; lines?: number; className?: string }) {
  const t = useT();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, text]);

  return (
    <div className={className}>
      <p
        ref={ref}
        dir="auto"
        className="whitespace-pre-line text-[15px] text-muted"
        style={open ? undefined : { display: "-webkit-box", WebkitLineClamp: lines, WebkitBoxOrient: "vertical", overflow: "hidden" }}
      >
        {text}
      </p>
      {overflows || open ? (
        <button
          type="button"
          className="mt-1 text-sm font-semibold text-brand hover:underline"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? t("Show less") : t("Show more")}
        </button>
      ) : null}
    </div>
  );
}
