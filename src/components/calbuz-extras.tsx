import { Suspense } from "react";
import { Clarity } from "./clarity";
import { SigninSplash } from "./signin-splash";
import { SigninSplashWatcher } from "./signin-splash-watcher";

/**
 * The welcome animation and Clarity, for CalBuz's own pages. Every layout or page of ours renders it;
 * pages a business's clients see don't (white label). Free booking pages load Clarity with their badge.
 */
export function CalbuzExtras() {
  return (
    <>
      <SigninSplash />
      <Suspense fallback={null}>
        <SigninSplashWatcher />
      </Suspense>
      <Clarity />
    </>
  );
}
