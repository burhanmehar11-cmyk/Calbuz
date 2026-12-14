import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export function AiBooking() {
  return (
    <Link
      href="/help/mcp"
      className="ai-booking inline-flex flex-wrap items-center gap-x-1.5 rounded-2xl border border-line bg-white px-3 py-1.5 text-[13px] font-semibold text-ink shadow-sm transition-colors hover:border-brand focus-visible:outline-brand sm:rounded-full sm:text-sm"
    >
      Find times on autopilot with
      <span className="sr-only">ChatGPT or Claude</span>
      <span aria-hidden className="assistant-logos inline-flex items-center gap-2">
        <span className="inline-flex items-center gap-1 font-bold">
          <Image src="/brand/assistants/openai.svg" width={19} height={19} alt="" /> ChatGPT
        </span>
        <span className="inline-flex items-center gap-1 font-bold">
          <Image src="/brand/assistants/claude-color.svg" width={19} height={19} alt="" /> Claude
        </span>
      </span>
      <ArrowUpRight size={15} aria-hidden className="text-brand" />
    </Link>
  );
}
