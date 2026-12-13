"use client";

import { useActionState } from "react";
import { saveTool } from "./actions";
import { FormStatus } from "@/components/form-status";
import { CopyButton } from "@/components/copy-button";

export function ToolForm({
  children,
  tool,
  label = "Save",
  remove,
}: {
  children?: React.ReactNode;
  tool: string;
  label?: string;
  remove?: string;
}) {
  const [state, submit, pending] = useActionState(saveTool, undefined);
  return (
    <form className="space-y-3" action={submit}>
      {children}
      <div className="flex flex-wrap gap-3">
        <button className="btn-secondary btn-sm" disabled={pending} name="tool" value={tool}>
          {label}
        </button>
        {remove && (
          <button className="btn-ghost btn-sm text-alert" formNoValidate disabled={pending} name="tool" value={remove}>
            Disconnect
          </button>
        )}
      </div>
      <FormStatus state={state} />
      {state?.secret && (
        <div className="flex flex-wrap gap-3">
          <code className="break-all">{state.secret}</code>
          <CopyButton text={state.secret} />
        </div>
      )}
    </form>
  );
}
