import { LEGAL } from "@/lib/legal";

/** How to reach us, used on both legal pages. */
export function Contact() {
  return LEGAL.contactEmail ? (
    <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a>
  ) : (
    <>the contact details on <a href={LEGAL.site}>{LEGAL.site.replace("https://", "")}</a></>
  );
}
