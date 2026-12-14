import { siteUrl } from "@/lib/seo";
import { CopyButton } from "./copy-button";

export function McpAddress() {
  const url = siteUrl("/api/mcp");
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
      <code className="break-all text-sm text-ink">{url}</code>
      <CopyButton text={url} label="Copy server URL" className="btn-secondary btn-sm ml-auto" />
    </div>
  );
}
