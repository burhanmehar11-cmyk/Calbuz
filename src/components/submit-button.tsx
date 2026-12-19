"use client";

import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  pendingText,
  className = "btn-primary w-full",
  busy = false,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  /** For forms submitted from onSubmit, where the form status can't see the action. */
  busy?: boolean;
}) {
  const status = useFormStatus();
  const pending = status.pending || busy;
  return (
    <button type="submit" className={className} disabled={pending}>
      {pending ? (pendingText ?? "Saving…") : children}
    </button>
  );
}
