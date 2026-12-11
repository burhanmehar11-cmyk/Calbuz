"use client";

import { useEffect, useState } from "react";

/** Cycles through short phrases, one at a time, with a soft slide. */
export function RotatingWords({
  words,
  interval = 2200,
  className = "",
}: {
  words: readonly { text: string; lang?: string; dir?: "rtl" | "ltr" }[];
  interval?: number;
  className?: string;
}) {
  const [i, setI] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((n) => (n + 1) % words.length), interval);
    return () => clearInterval(t);
  }, [words.length, interval]);

  const w = words[i];
  return (
    <span className={`relative inline-block ${className}`} aria-live="polite">
      <span key={i} lang={w.lang} dir={w.dir} className="inline-block animate-fade-up">
        {w.text}
      </span>
    </span>
  );
}
