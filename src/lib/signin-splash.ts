/**
 * The logo animation after a successful sign-in. The server sets a short-lived,
 * readable cookie when it creates a session; this script (in <head>, before
 * first paint) reads it once, clears it and shows the splash, so the page
 * behind never flashes first. Reduced motion skips it.
 */
export const SPLASH_COOKIE = "calbuz_hello";
/** How long the splash stays up, in ms. Keep in step with the splash-out delay in globals.css (1.4s + 0.45s). */
export const SPLASH_MS = 1900;

export const SPLASH_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${SPLASH_COOKIE}=(in|new)(?:;|$)/);if(!m)return;document.cookie="${SPLASH_COOKIE}=; Max-Age=0; Path=/";if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;var d=document.documentElement;d.setAttribute("data-splash",m[1]);var done=function(){d.removeAttribute("data-splash")};setTimeout(done,${SPLASH_MS});addEventListener("pointerdown",done,{once:true});addEventListener("keydown",done,{once:true})}catch(e){}})();`;

/** The same check for in-app navigation (a sign-in form's redirect doesn't reload the page). Client only. */
export function playSplashIfFlagged() {
  const m = document.cookie.match(new RegExp(`(?:^|; )${SPLASH_COOKIE}=(in|new)(?:;|$)`));
  if (!m) return;
  document.cookie = `${SPLASH_COOKIE}=; Max-Age=0; Path=/`;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const d = document.documentElement;
  // Restart the CSS animations if one is somehow still showing.
  d.removeAttribute("data-splash");
  void d.offsetWidth;
  d.setAttribute("data-splash", m[1]);
  const done = () => d.removeAttribute("data-splash");
  window.setTimeout(done, SPLASH_MS);
  window.addEventListener("pointerdown", done, { once: true });
  window.addEventListener("keydown", done, { once: true });
}
