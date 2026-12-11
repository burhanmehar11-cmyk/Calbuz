import Link from "next/link";
import { LogoMark } from "./logo";

export function PoweredBy({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <Link href="/" className="mx-auto mt-10 flex w-fit items-center gap-1.5 text-xs text-muted hover:text-brand">
      <LogoMark size={16} /> Booking by CalBuz
    </Link>
  );
}
