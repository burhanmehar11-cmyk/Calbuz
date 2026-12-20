/**
 * The logo animation after a successful sign-in. The server sets a short-lived,
 * readable cookie when it creates a session; this script (in <head>, before
 * first paint) reads it once, clears it and shows the splash, so the page
 * behind never flashes first. Reduced motion skips it.
 */
export const SPLASH_COOKIE = "calbuz_hello";
/** The same for someone already signed in who clicked Log in or Get started: ?hello=1, removed once read. */
export const SPLASH_PARAM = "hello";
/** How long the splash stays up, in ms. Keep in step with the splash-out delay in globals.css (1.4s + 0.45s). */
export const SPLASH_MS = 1900;

export const SPLASH_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${SPLASH_COOKIE}=(in|new)(?:;|$)/),u=new URL(location.href);if(u.searchParams.get("${SPLASH_PARAM}")==="1")m=m||[0,"in"];if(!m)return;document.cookie="${SPLASH_COOKIE}=; Max-Age=0; Path=/";if(window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;var d=document.documentElement;d.setAttribute("data-splash",m[1]);var done=function(){d.removeAttribute("data-splash")};setTimeout(done,${SPLASH_MS});addEventListener("pointerdown",done,{once:true});addEventListener("keydown",done,{once:true})}catch(e){}})();`;

/** The same check for in-app navigation (a sign-in form's redirect doesn't reload the page). Client only. */
export function playSplashIfFlagged() {
  let m: string[] | null = document.cookie.match(new RegExp(`(?:^|; )${SPLASH_COOKIE}=(in|new)(?:;|$)`));
  const url = new URL(window.location.href);
  const d = document.documentElement;
  if (url.searchParams.get(SPLASH_PARAM) === "1") {
    // Tidy the address bar once Next has hydrated (the head script leaves it alone).
    url.searchParams.delete(SPLASH_PARAM);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (d.hasAttribute("data-splash")) return; // already playing from the head script
    m = m ?? ["", "in"];
  }
  if (!m) return;
  document.cookie = `${SPLASH_COOKIE}=; Max-Age=0; Path=/`;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // Restart the CSS animations if one is somehow still showing.
  d.removeAttribute("data-splash");
  void d.offsetWidth;
  d.setAttribute("data-splash", m[1]);
  const done = () => d.removeAttribute("data-splash");
  window.setTimeout(done, SPLASH_MS);
  window.addEventListener("pointerdown", done, { once: true });
  window.addEventListener("keydown", done, { once: true });
}
