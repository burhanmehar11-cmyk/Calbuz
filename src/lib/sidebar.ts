/** The dashboard menu's categories. Which ones someone left open is kept in a cookie, so the server draws the menu right the first time. */
export const NAV_COOKIE = "calbuz_nav";
export const NAV_GROUPS = ["setup", "clients", "money", "grow"] as const;
export type NavGroup = (typeof NAV_GROUPS)[number];

export const openGroups = (cookie: string | undefined): NavGroup[] => NAV_GROUPS.filter((g) => cookie?.split(".").includes(g));
export const navCookie = (open: NavGroup[]) => `${NAV_COOKIE}=${NAV_GROUPS.filter((g) => open.includes(g)).join(".")}; Path=/app; Max-Age=31536000; SameSite=Lax`;
