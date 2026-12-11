/** Light, dark or follow the device. Saved per browser. */
export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "calbuz-theme";

/**
 * Runs before first paint (inlined in the root layout) so pages never flash
 * the wrong theme. Also follows the device when its setting changes.
 */
export const THEME_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_KEY)},d=document.documentElement,m=window.matchMedia("(prefers-color-scheme: dark)");function a(){var t=localStorage.getItem(k)||"system";d.dataset.theme=t;d.classList.toggle("dark",t==="dark"||(t==="system"&&m.matches))}a();m.addEventListener("change",a);window.addEventListener("storage",function(e){if(e.key===k)a()})}catch(e){}})();`;

/** Applies and saves a choice in the browser. Client only. */
export function applyTheme(choice: ThemeChoice) {
  localStorage.setItem(THEME_KEY, choice);
  const d = document.documentElement;
  d.dataset.theme = choice;
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  d.classList.toggle("dark", dark);
}
