import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { upgradeUrl } from "@/lib/access";

export function PlanLock({ feature, team = false }: { feature: string; team?: boolean }) {
  const plan = team ? "Team" : "Pro";
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface p-5">
      <span className="rounded-xl bg-tint p-3 text-brand"><LockKeyhole size={19} aria-hidden /></span>
      <div className="min-w-40 flex-1">
        <p className="font-bold text-ink">{feature}</p>
        <p className="text-sm text-muted">Available on {team ? "Team" : "Pro and Team"}.</p>
      </div>
      <Link className="btn-secondary btn-sm" href={upgradeUrl(team ? "team" : "pro")}>View {plan} plan</Link>
    </div>
  );
}
