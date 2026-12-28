"use client";

import { CheckCircle2, Download, Ellipsis, EllipsisVertical, Share, SquarePlus } from "lucide-react";
import { openInstall, useBrowser } from "./browser";

const Key = ({ children }: { children: React.ReactNode }) => (
  <span className="mx-0.5 inline-flex items-center gap-1 rounded-[7px] border border-line bg-surface px-1.5 align-middle text-[0.92em] font-bold whitespace-nowrap text-brand [&_svg]:size-4">{children}</span>
);

type Step = { text: React.ReactNode; hint?: React.ReactNode };

const IPHONE: Step[] = [
  { text: <>Open this page in Safari and tap <Key><Share aria-hidden /> Share</Key></>, hint: <>No Share button? Tap <Key><Ellipsis aria-label="the three dots" /></Key> first.</> },
  { text: <>Scroll down and tap <Key><SquarePlus aria-hidden /> Add to Home Screen</Key></> },
  { text: "Tap Add, open CalBuz from its new icon and log in" },
];

const ANDROID: Step[] = [
  { text: <>Tap your browser&rsquo;s menu <Key><EllipsisVertical aria-label="the three dots" /></Key></> },
  { text: <>Tap <Key>Add to Home screen</Key> or <Key>Install app</Key></> },
  { text: "Tap Install, then open CalBuz from its new icon" },
];

function Steps({ steps }: { steps: Step[] }) {
  return (
    <ol className="space-y-3.5" data-testid="install-steps">
      {steps.map(({ text, hint }, i) => (
        <li key={i} className="flex gap-3">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-on-brand">{i + 1}</span>
          <span className="min-w-0 pt-0.5 leading-relaxed">
            {text}
            {hint ? <span className="mt-0.5 block text-sm text-muted">{hint}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

const Done = ({ children }: { children: React.ReactNode }) => (
  <p className="flex items-start gap-2 font-semibold" data-testid="install-done">
    <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-success" aria-hidden /> {children}
  </p>
);

/** How to put CalBuz on the phone looking at this page, or a code to scan with one. */
export function InstallSteps() {
  const browser = useBrowser();
  // Nothing is known about the device until the page is running on it.
  if (!browser) return <div className="h-40" aria-hidden />;
  const { platform, installed, install } = browser;
  const button = (label: string, look: string) => (
    <button type="button" className={look} onClick={openInstall}><Download size={17} aria-hidden /> {label}</button>
  );

  if (platform === "iphone" || platform === "ipad" || platform === "android") {
    if (installed) return <Done>CalBuz is installed on this {platform === "ipad" ? "iPad" : "phone"}.</Done>;
    if (install === "done") return <Done>CalBuz is on your home screen. Open it from its new icon.</Done>;
    if (install === "offered") return button("Install CalBuz", "btn-primary w-full sm:w-auto");
    return <Steps steps={platform === "android" ? ANDROID : IPHONE} />;
  }
  return (
    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/phone/qr.svg" alt="QR code for www.calbuz.com/features/phone-app" width={168} height={168} className="size-[168px] shrink-0 rounded-[14px] border border-line bg-white" />
      <div className="space-y-3">
        <p className="font-semibold">Point your phone&rsquo;s camera at this code</p>
        <p className="text-muted">It opens a page with the steps for your phone. iPhone, iPad and Android all work.</p>
        {installed || install === "done" ? <Done>CalBuz is installed on this computer.</Done> : null}
        {!installed && install === "offered" ? button("Install on this computer too", "btn-secondary btn-sm") : null}
      </div>
    </div>
  );
}
