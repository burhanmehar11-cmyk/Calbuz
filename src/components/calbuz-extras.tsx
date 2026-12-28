import { Suspense } from "react";
import { Clarity } from "./clarity";
import { ClarityStop } from "./clarity-stop";
import { SigninSplash } from "./signin-splash";
import { SigninSplashWatcher } from "./signin-splash-watcher";

/**
 * The welcome animation and Clarity, for CalBuz's own pages. Every layout or page of ours renders it;
 * pages a business's clients see don't (white label). Brand adds Clarity to public Free booking pages.
 * `details`: the page shows people's details, so Clarity doesn't run there.
 */
export function CalbuzExtras({ details = false }: { details?: boolean }) {
  return (
    <>
      <SigninSplash />
      <Suspense fallback={null}>
        <SigninSplashWatcher />
      </Suspense>
      {details ? <ClarityStop /> : <Clarity />}
    </>
  );
}
