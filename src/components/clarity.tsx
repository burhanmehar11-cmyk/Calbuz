import Script from "next/script";

/** CalBuz's Microsoft Clarity project (public id, not a secret). Loads on the production deployment; NEXT_PUBLIC_CLARITY_ID overrides it ("off" disables it). */
const DEFAULT_ID = "zwlrcb2mma";

export function clarityId(): string | null {
  // Production only: local runs, tests and preview deployments stay out of the recordings.
  if (process.env.VERCEL_ENV !== "production" && !process.env.NEXT_PUBLIC_CLARITY_ID) return null;
  const raw = (process.env.NEXT_PUBLIC_CLARITY_ID ?? DEFAULT_ID).trim();
  if (!raw || raw === "off") return null;
  return /^[a-z0-9]+$/i.test(raw) ? raw : null;
}

/**
 * Microsoft Clarity (heatmaps and session recordings) on CalBuz's own public pages and public Free booking pages.
 * Never on a client's private link (see booking-tags.tsx), nor in the dashboard, admin console and staff schedule: it
 * can mask their text, but it still sends the address of the page, with what was searched for, and of every link
 * clicked, such as a client's email address, phone number or booking.
 */
export function Clarity() {
  const id = clarityId();
  if (!id) return null;
  return (
    <Script id="ms-clarity" strategy="afterInteractive">
      {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script",${JSON.stringify(id)});`}
    </Script>
  );
}
