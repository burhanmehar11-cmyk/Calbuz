"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useT } from "./lang";

export function CopyButton({ text, label, what, className = "btn-secondary btn-sm" }: {
  text: string;
  label?: string;
  /** What it copies, for screen readers, when the label alone doesn't say. */
  what?: string;
  className?: string;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      aria-label={what ? t("Copy {what}", { what }) : undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard blocked. What it copies is nearly always on screen too.
        }
      }}
    >
      {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t("Copied") : (label ?? t("Copy link"))}
    </button>
  );
}
