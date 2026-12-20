"use client";
import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { playSplashIfFlagged } from "@/lib/signin-splash";

/** Plays the sign-in splash after a client-side redirect, before the new page paints. */
export function SigninSplashWatcher() {
  const pathname = usePathname();
  useLayoutEffect(() => {
    playSplashIfFlagged();
  }, [pathname]);
  return null;
}
