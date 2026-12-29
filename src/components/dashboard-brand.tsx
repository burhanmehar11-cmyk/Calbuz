import type { Business } from "@/db/schema";
import { dashboardColours } from "@/lib/dashboard-brand";
import { BusinessAvatar } from "./business-avatar";

type Bits = Pick<Business, "name" | "logoId" | "brandColor" | "dashboardBrand">;

/** The business's logo and name, where CalBuz's logo stands otherwise. */
export function OwnLogo({ business, size = 34 }: { business: Bits; size?: number }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5" data-testid="own-logo">
      <span className="contents" aria-hidden="true"><BusinessAvatar name={business.name} logoId={business.logoId} size={size} /></span>
      <span className="line-clamp-2 min-w-0 text-[17px] font-bold leading-tight tracking-tight text-ink wrap-anywhere">{business.name}</span>
    </span>
  );
}

/** Its colour on buttons, links and charts, for as long as this page is open. */
export function OwnColours({ business }: { business: Bits }) {
  const css = business.dashboardBrand ? dashboardColours(business.brandColor) : null;
  return css ? <style data-testid="own-colours" dangerouslySetInnerHTML={{ __html: css }} /> : null;
}
