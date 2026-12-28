import Link from "next/link";
import { CalbuzExtras } from "@/components/calbuz-extras";
import { Logo } from "@/components/logo";

/** The brand's calendar squares (corner radius a quarter of the width), as edge decoration. */
function Tiles({ side }: { side: "left" | "right" }) {
  const cells = side === "left" ? ["fill", "line", "line", "fill", "line", "date"] : ["line", "fill", "date", "line", "fill", "line"];
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute top-1/2 hidden -translate-y-1/2 grid-cols-2 gap-4 lg:grid ${
        side === "left" ? "-left-16" : "-right-16"
      }`}
    >
      {cells.map((c, i) => (
        <span
          key={i}
          className={`size-28 rounded-[28px] ${
            c === "fill" ? "bg-brand/15" : c === "date" ? "bg-brand" : "border border-brand/20"
          }`}
        />
      ))}
    </div>
  );
}

/** The page around logging in and signing up. `details`: it shows someone's address, so Clarity stays off. */
export function AuthShell({ children, details = false }: { children: React.ReactNode; details?: boolean }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center overflow-hidden px-5 py-12">
      <CalbuzExtras details={details} />
      <Tiles side="left" />
      <Tiles side="right" />
      <Link href="/" className="relative mb-10" aria-label="CalBuz home">
        <Logo size={36} />
      </Link>
      <div className="card relative w-full max-w-md p-6 sm:p-10">{children}</div>
    </div>
  );
}
