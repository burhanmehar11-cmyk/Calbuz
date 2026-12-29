import { LEGAL } from "@/lib/legal";

/** How to reach us, used on the policies and the support page. */
export function Contact() {
  return <a className="wrap-anywhere" href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>;
}
