import type { CSSProperties } from "react";

/**
 * Booking page design: a template plus a few options. Classic is free; the other
 * templates and every option are Pro, and Studio (with the team section) is Team.
 * A saved design is kept across a downgrade but only applied while the plan allows it.
 */

export type PlanTier = "free" | "pro" | "team";
export type FontId = "dm" | "grotesk" | "rounded" | "serif";
export type CornerId = "soft" | "sharp" | "round";
export type LayoutId = "list" | "grid";
export type CoverId = "none" | "gradient" | "solid" | "dots";

export type DesignOptions = { font: FontId; corners: CornerId; layout: LayoutId; cover: CoverId };
export type TemplateId = "classic" | "minimal" | "bold" | "soft" | "editorial" | "midnight" | "studio";

/** What the business saved (stored as JSON on the business). */
export type BookingDesign = { template: TemplateId; showTeam?: boolean } & Partial<DesignOptions>;

export type Template = {
  id: TemplateId;
  name: string;
  blurb: string;
  plan: PlanTier;
  defaults: DesignOptions;
  /** Page background and card style beyond the options. */
  surface: "plain" | "tinted" | "cream" | "flat" | "dark";
  wide?: boolean;
};

export const TEMPLATES: Template[] = [
  { id: "classic", name: "Classic", blurb: "Clean cards on a light page.", plan: "free", surface: "plain",
    defaults: { font: "dm", corners: "soft", layout: "list", cover: "none" } },
  { id: "minimal", name: "Minimal", blurb: "Flat, sharp and quiet. Lets your services speak.", plan: "pro", surface: "flat",
    defaults: { font: "grotesk", corners: "sharp", layout: "list", cover: "none" } },
  { id: "bold", name: "Bold", blurb: "A colourful cover and big service tiles.", plan: "pro", surface: "plain",
    defaults: { font: "dm", corners: "round", layout: "grid", cover: "gradient" } },
  { id: "soft", name: "Soft", blurb: "Gentle tints and rounded shapes, for salons and wellness.", plan: "pro", surface: "tinted",
    defaults: { font: "rounded", corners: "round", layout: "list", cover: "solid" } },
  { id: "editorial", name: "Editorial", blurb: "Serif type on warm paper, for consultants and clinics.", plan: "pro", surface: "cream",
    defaults: { font: "serif", corners: "sharp", layout: "list", cover: "none" } },
  { id: "midnight", name: "Midnight", blurb: "Dark and glowing, for studios and night owls.", plan: "pro", surface: "dark",
    defaults: { font: "grotesk", corners: "soft", layout: "grid", cover: "gradient" } },
  { id: "studio", name: "Studio", blurb: "A wide two-column page that introduces your team.", plan: "team", surface: "plain", wide: true,
    defaults: { font: "dm", corners: "soft", layout: "grid", cover: "dots" } },
];

export const FONTS: { id: FontId; name: string; css: string }[] = [
  { id: "dm", name: "DM Sans", css: "var(--font-dm-sans), ui-sans-serif, system-ui, sans-serif" },
  { id: "grotesk", name: "Space Grotesk", css: "var(--font-grotesk), ui-sans-serif, system-ui, sans-serif" },
  { id: "rounded", name: "Nunito", css: "var(--font-rounded), ui-rounded, ui-sans-serif, system-ui, sans-serif" },
  { id: "serif", name: "Fraunces", css: "var(--font-serif), ui-serif, Georgia, serif" },
];
export const CORNERS: { id: CornerId; name: string }[] = [
  { id: "soft", name: "Soft" },
  { id: "sharp", name: "Sharp" },
  { id: "round", name: "Round" },
];
export const LAYOUTS: { id: LayoutId; name: string }[] = [
  { id: "list", name: "List" },
  { id: "grid", name: "Tiles" },
];
export const COVERS: { id: CoverId; name: string }[] = [
  { id: "none", name: "None" },
  { id: "gradient", name: "Gradient" },
  { id: "solid", name: "Colour band" },
  { id: "dots", name: "Pattern" },
];

const ids = <T extends { id: string }>(list: T[]) => new Set(list.map((x) => x.id));
const TEMPLATE_IDS = ids(TEMPLATES);
const FONT_IDS = ids(FONTS);
const CORNER_IDS = ids(CORNERS);
const LAYOUT_IDS = ids(LAYOUTS);
const COVER_IDS = ids(COVERS);

export const templateById = (id: string | null | undefined) => TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];

const tierRank: Record<PlanTier, number> = { free: 0, pro: 1, team: 2 };
export const tierAllows = (have: PlanTier, need: PlanTier) => tierRank[have] >= tierRank[need];

export type ResolvedDesign = DesignOptions & { template: Template; showTeam: boolean };

/** The design to draw for a business on its plan. Anything the plan doesn't include falls back to Classic. */
export function resolveDesign(saved: BookingDesign | null | undefined, tier: PlanTier): ResolvedDesign {
  const template = templateById(saved?.template);
  if (!saved || !tierAllows(tier, template.plan) || tier === "free")
    return { ...TEMPLATES[0].defaults, template: TEMPLATES[0], showTeam: false };
  const pick = <K extends keyof DesignOptions>(k: K, allowed: Set<string>) =>
    (saved[k] && allowed.has(saved[k] as string) ? saved[k] : template.defaults[k]) as DesignOptions[K];
  return {
    template,
    font: pick("font", FONT_IDS),
    corners: pick("corners", CORNER_IDS),
    layout: pick("layout", LAYOUT_IDS),
    cover: pick("cover", COVER_IDS),
    showTeam: tier === "team" && (template.id === "studio" || !!saved.showTeam),
  };
}

/** Reads the design form. Returns an error for anything the plan doesn't include. */
export function parseDesign(fd: FormData, tier: PlanTier): { design: BookingDesign } | { error: string } {
  const template = String(fd.get("template") ?? "classic");
  if (!TEMPLATE_IDS.has(template)) return { error: "Choose a template." };
  const t = templateById(template);
  if (!tierAllows(tier, t.plan)) return { error: `The ${t.name} template needs the ${t.plan === "team" ? "Team" : "Pro"} plan.` };
  const one = (k: string, allowed: Set<string>) => {
    const v = String(fd.get(k) ?? "");
    return allowed.has(v) ? v : undefined;
  };
  return {
    design: {
      template: t.id,
      font: one("font", FONT_IDS) as FontId | undefined,
      corners: one("corners", CORNER_IDS) as CornerId | undefined,
      layout: one("layout", LAYOUT_IDS) as LayoutId | undefined,
      cover: one("cover", COVER_IDS) as CoverId | undefined,
      showTeam: tier === "team" && fd.has("showTeam"),
    },
  };
}

/* ---------- Colour ---------- */

/** #RRGGBB, upper-cased, or null. */
export function normalizeHex(raw: string | null | undefined) {
  const v = String(raw ?? "").trim();
  const m = /^#?([0-9a-f]{6})$/i.exec(v);
  return m ? `#${m[1].toUpperCase()}` : null;
}

function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

/** Contrast of white text on this colour (WCAG ratio). */
export const contrastWithWhite = (hex: string) => 1.05 / (luminance(hex) + 0.05);

/** Buttons carry white text, so the accent must keep 4.5:1 with white. */
export const readableAccent = (hex: string) => contrastWithWhite(hex) >= 4.5;

/* ---------- Drawing ---------- */

/** CSS variables and data attributes for the wrapper around a public booking page. */
export function skinProps(d: ResolvedDesign, accent: string | null) {
  const dark = d.template.surface === "dark";
  const color = accent ?? (dark ? "#AAA6FF" : "#3B35E1");
  // Page surfaces per template live in globals.css, so a guest's dark mode still applies.
  const vars: Record<string, string> = { "--skin-accent": color };
  if (accent && !dark) {
    Object.assign(vars, {
      "--color-brand": accent,
      "--color-brand-dark": `color-mix(in srgb, ${accent} 85%, black)`,
      "--color-on-brand": "white",
      "--color-tint": `color-mix(in srgb, ${accent} 10%, white)`,
    });
  }
  if (dark && accent) {
    // Lighten the accent so it reads on the dark page; labels on it turn dark.
    Object.assign(vars, {
      "--color-brand": `color-mix(in srgb, ${accent} 55%, white)`,
      "--color-brand-dark": `color-mix(in srgb, ${accent} 40%, white)`,
      "--color-on-brand": "#0e0f17",
      "--color-tint": `color-mix(in srgb, ${accent} 35%, #1a1b29)`,
    });
  }
  const font = FONTS.find((f) => f.id === d.font) ?? FONTS[0];
  return {
    className: `booking-skin${dark ? " dark" : ""}`,
    "data-template": d.template.id,
    "data-corners": d.corners,
    "data-layout": d.layout,
    style: { ...vars, fontFamily: font.css } as CSSProperties,
  };
}
