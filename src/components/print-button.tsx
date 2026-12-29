"use client";

import { Printer } from "lucide-react";
import { useT } from "./lang";

export function PrintButton({ label, className = "btn-secondary" }: { label?: string; className?: string }) {
  const t = useT();
  return (
    <button type="button" className={className} onClick={() => window.print()}>
      <Printer size={18} aria-hidden /> {label ?? t("Print")}
    </button>
  );
}
