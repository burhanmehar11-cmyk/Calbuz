/** Light, dark or follow the device. Saved per browser. */
export type ThemeChoice = "system" | "light" | "dark";

/** Neutral, because white label booking pages carry this script too. */
export const THEME_KEY = "theme";

/**
 * Runs before first paint (inlined in the root layout) so pages never flash
 * the wrong theme. Also follows the device when its setting changes, and
 * carries over a choice saved under the key used before 2027, "<name>-theme".
 */
export const THEME_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_KEY)},d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)"),o=Object.keys(localStorage).find(function(x){return/^[a-z]+-theme$/.test(x)});if(o){if(!localStorage.getItem(k))localStorage.setItem(k,localStorage.getItem(o));localStorage.removeItem(o)}function a(){var t=localStorage.getItem(k)||"system";d.dataset.theme=t;d.classList.toggle("dark",t==="dark"||(t==="system"&&m.matches))}a();m.addEventListener("change",a);window.addEventListener("storage",function(e){if(e.key===k)a()})}catch(e){}})();`;

/** Applies and saves a choice in the browser. Client only. */
export function applyTheme(choice: ThemeChoice) {
  localStorage.setItem(THEME_KEY, choice);
  const d = document.documentElement;
  d.dataset.theme = choice;
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  d.classList.toggle("dark", dark);
}
