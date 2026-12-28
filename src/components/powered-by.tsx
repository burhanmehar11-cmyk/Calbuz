import Link from "next/link";
import { Clarity } from "./clarity";
import { LogoMark } from "./logo";

/** The Free plan's badge. On Pro and Team booking pages are white label: no badge, and none of CalBuz's analytics. */
export function PoweredBy({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <>
      <Link href="/" className="mx-auto mt-10 flex w-fit items-center gap-2 text-xs text-muted hover:text-brand">
        <LogoMark size={24} /> Booking by CalBuz
      </Link>
      <Clarity />
    </>
  );
}
