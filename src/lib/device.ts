/** What a browser runs on: for the install steps, and for naming a device in a list. */
export type Platform = "iphone" | "ipad" | "android" | "mac" | "windows" | "chromebook" | "linux" | "unknown";

export function platformOf(ua: string, touchPoints = 0): Platform {
  if (/iPhone|iPod/.test(ua)) return "iphone";
  // An iPad asks for desktop pages and calls itself a Mac, but no Mac has a touch screen.
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return "ipad";
  if (/Android/.test(ua)) return "android";
  if (/CrOS/.test(ua)) return "chromebook";
  if (/Windows/.test(ua)) return "windows";
  if (/Macintosh/.test(ua)) return "mac";
  if (/Linux/.test(ua)) return "linux";
  return "unknown";
}

// In this order: most browsers also name the ones they are built on.
const BROWSERS: [RegExp, string][] = [
  [/SamsungBrowser\//, "Samsung Internet"],
  [/Edg(A|iOS)?\//, "Edge"],
  [/OPR\/|OPT\//, "Opera"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

/** For example "iPhone", "Android phone (Chrome)" or "Windows computer (Edge)". */
export function deviceName(ua: string, touchPoints = 0): string {
  const platform = platformOf(ua, touchPoints);
  // Notifications on these come only through the Home Screen app, whatever browser added it.
  if (platform === "iphone") return "iPhone";
  if (platform === "ipad") return "iPad";
  const name = {
    android: /Mobile/.test(ua) ? "Android phone" : "Android tablet",
    mac: "Mac",
    windows: "Windows computer",
    chromebook: "Chromebook",
    linux: "Linux computer",
    unknown: "Unknown device",
  }[platform];
  const browser = BROWSERS.find(([mark]) => mark.test(ua))?.[1];
  return browser ? `${name} (${browser})` : name;
}
