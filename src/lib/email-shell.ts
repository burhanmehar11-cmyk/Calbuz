import { en, type T } from "./i18n";
import { mix, rgba } from "./white-label";

/**
 * The look of every CalBuz email: an Indigo band with the CalBuz logo, a white
 * card, details in a tinted panel and one clear button. With `brand` (white
 * label) the band, colours and footer are the business's own and nothing of
 * CalBuz's shows. Table layout and inline styles only, so it holds up in Gmail,
 * Outlook and Apple Mail. Pure: no I/O. `origin` is the site's address, for the logo images.
 */

export type Tone = "good" | "info" | "warn" | "bad";

/** White label: the business's own look in place of CalBuz's. */
export interface ShellBrand {
  name: string;
  logoUrl?: string | null;
  /** #RRGGBB dark enough for white text, as saved brand colours are. Null = CalBuz's default colour. */
  color?: string | null;
  /** The business's booking page. */
  url: string;
  address?: string | null;
}

/** A detail: its label, its value, and the label in the reader's language when that isn't English. */
export type ShellRow = [label: string, value: string, shown?: string];

export interface ShellInput {
  /** The reader's language. The texts passed in are in it already. */
  t?: T;
  origin: string;
  brand?: ShellBrand | null;
  /** Inbox preview line (hidden in the email). */
  preheader?: string;
  /** A small pill above the heading, e.g. "Booking confirmed". */
  badge?: { label: string; tone: Tone };
  /** Who the email is about, shown under the band: the business's logo (or initial) and name. */
  business?: { name: string; logoUrl?: string | null } | null;
  heading: string;
  /** Paragraphs; a line starting with "• " becomes a bullet. */
  paragraphs?: string[];
  rows?: ShellRow[];
  /** Numbered tips: a bold lead-in, a sentence or two and a light button of their own. */
  sections?: { title: string; body: string; button: { label: string; url: string } }[];
  button?: { label: string; url: string } | null;
  /** Small print under the button. */
  note?: string | null;
  /** A quiet link after the note, for what few people need: to leave a list, say. */
  noteLink?: { label: string; url: string };
  /** Under the card. */
  footer: string;
  /** Product announcements: a link to stop them. */
  unsubscribeUrl?: string | null;
}

const DEFAULT_COLOR = "#3B35E1";
const BASE = {
  brand: DEFAULT_COLOR,
  brand2: "#5B4BFF",
  ink: "#0E0F17",
  muted: "#56596D",
  line: "#E4E5F0",
  panel: "#F6F7FC",
  tint: "#ECEBFF",
  page: "#EEF0FA",
};

type Palette = typeof BASE;
/** The same scheme built around another colour. */
const paletteFor = (color: string): Palette => ({
  ...BASE,
  brand: color,
  brand2: mix(color, "#FFFFFF", 0.14),
  tint: mix(color, "#FFFFFF", 0.9),
  page: mix(color, "#FFFFFF", 0.93),
});

const TONE: Record<Tone, { bg: string; fg: string; dot: string }> = {
  good: { bg: "#E7F6EF", fg: "#0E6B4C", dot: "#12805C" },
  info: { bg: "#ECEBFF", fg: "#2C26C4", dot: "#3B35E1" },
  warn: { bg: "#FFF4DC", fg: "#7A4B00", dot: "#E39A00" },
  bad: { bg: "#FDECEA", fg: "#A3241A", dot: "#D92D20" },
};

/**
 * Asks mail apps to keep the email light in dark mode. Apple Mail, iOS Mail,
 * Outlook for Mac and most others follow it; Gmail's phone apps recolour
 * every email in dark mode whatever the email says.
 */
export const LIGHT_ONLY =
  '<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><style>:root{color-scheme:light only;supported-color-schemes:light only}</style>';

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const FONT = "'DM Sans','Helvetica Neue',Helvetica,Arial,sans-serif";

/** The business's logo, or its initial, in a circle. */
function mark(name: string, logoUrl: string | null | undefined, color: string, border: string): string {
  return logoUrl
    ? `<img src="${esc(logoUrl)}" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border-radius:22px;border:2px solid #fff;background:#ffffff;object-fit:cover">`
    : `<div style="width:44px;height:44px;border-radius:22px;background:${BASE.panel};border:1px solid ${border};color:${color};font-size:19px;font-weight:bold;line-height:44px;text-align:center">${esc(([...name.trim()][0] ?? "C").toUpperCase())}</div>`;
}

function paragraph(p: string, C: Palette): string {
  const lines = p.split("\n");
  if (lines.every((l) => l.startsWith("• ") || !l.trim()) || lines.some((l) => l.startsWith("• "))) {
    const out: string[] = [];
    for (const l of lines) {
      if (l.startsWith("• ")) {
        out.push(
          `<tr><td width="28" valign="top" style="padding:5px 0"><span style="display:inline-block;width:20px;height:20px;border-radius:10px;background:${C.panel};color:${C.brand};font-size:12px;font-weight:bold;line-height:20px;text-align:center">✓</span></td><td style="padding:5px 0;font-size:15px;line-height:1.5;color:${C.ink}">${esc(l.slice(2))}</td></tr>`,
        );
      } else if (l.trim()) {
        out.push(`<tr><td colspan="2" style="padding:0 0 6px;font-size:15px;line-height:1.6;color:${C.ink}">${esc(l)}</td></tr>`);
      }
    }
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px">${out.join("")}</table>`;
  }
  return `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${C.ink};white-space:pre-line">${esc(p)}</p>`;
}

export function emailShell(i: ShellInput): { html: string; text: string } {
  const brand = i.brand;
  const t = i.t ?? en;
  const rtl = t.dir === "rtl";
  const [end, arrow] = rtl ? ["left", "&larr;"] : ["right", "&rarr;"];
  const C = brand ? paletteFor(brand.color ?? DEFAULT_COLOR) : BASE;
  const tones = brand ? { ...TONE, info: { bg: C.tint, fg: mix(C.brand, "#000000", 0.15), dot: C.brand } } : TONE;
  // White label puts the business in the band itself.
  const b = brand ? null : i.business;
  const businessRow = b
    ? `<tr><td style="padding:0 32px 4px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="padding-${end}:12px">${mark(b.name, b.logoUrl, C.brand, C.line)}</td>
<td valign="middle" style="font-size:15px;font-weight:bold;color:${C.ink}">${esc(b.name)}</td></tr></table></td></tr>`
    : "";
  const badge = i.badge
    ? `<tr><td style="padding:${b ? "18px" : "4px"} 32px 0"><span style="display:inline-block;background:${tones[i.badge.tone].bg};color:${tones[i.badge.tone].fg};border-radius:999px;padding:${rtl ? "5px 10px 5px 12px" : "5px 12px 5px 10px"};font-size:12px;font-weight:bold;letter-spacing:0.02em"><span style="display:inline-block;width:7px;height:7px;border-radius:4px;background:${tones[i.badge.tone].dot};margin-${end}:6px;vertical-align:1px"></span>${esc(i.badge.label)}</span></td></tr>`
    : "";
  const rows = i.rows?.length
    ? `<tr><td style="padding:4px 32px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.panel};border:1px solid ${C.line};border-radius:16px">
${i.rows
  .map(
    ([label, v, shown], n) =>
      `<tr><td style="padding:${n === 0 ? "16px" : "10px"} 20px ${n === i.rows!.length - 1 ? "16px" : "10px"};${n ? `border-top:1px solid ${C.line};` : ""}font-size:12px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase;color:${C.muted};width:34%;vertical-align:top">${esc(shown ?? label)}</td><td style="padding:${n === 0 ? "16px" : "10px"} ${rtl ? 0 : "20px"} ${n === i.rows!.length - 1 ? "16px" : "10px"} ${rtl ? "20px" : 0};${n ? `border-top:1px solid ${C.line};` : ""}font-size:15px;font-weight:bold;color:${C.ink};vertical-align:top;white-space:pre-line">${esc(v)}</td></tr>`,
  )
  .join("\n")}
</table></td></tr>`
    : "";
  const sections = i.sections?.length
    ? `<tr><td style="padding:4px 32px 0">${i.sections
        .map(
          (s, n) =>
            `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${C.ink}"><strong>${n + 1}. ${esc(s.title)}</strong> ${esc(s.body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td bgcolor="${C.tint}" style="border-radius:12px;background:${C.tint}"><a href="${esc(s.button.url)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:bold;color:${C.brand};text-decoration:none;border-radius:12px">${esc(s.button.label)} ${arrow}</a></td></tr></table>`,
        )
        .join("")}</td></tr>`
    : "";
  const button = i.button
    ? `<tr><td style="padding:16px 32px 4px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${C.brand}" style="border-radius:14px;background:${C.brand};box-shadow:0 8px 20px ${rgba(C.brand, 0.28)}"><a href="${esc(i.button.url)}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:14px">${esc(i.button.label)} ${arrow}</a></td></tr></table></td></tr>`
    : "";
  const link = (url: string, label: string) => `<a href="${esc(url)}" style="color:${C.muted};text-decoration:underline">${esc(label)}</a>`;
  const note = i.note || i.noteLink
    ? `<tr><td style="padding:16px 32px 0;font-size:13px;line-height:1.6;color:${C.muted}">${[i.note ? esc(i.note) : "", i.noteLink ? link(i.noteLink.url, i.noteLink.label) : ""].filter(Boolean).join(" ")}</td></tr>`
    : "";

  const band = brand
    ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td valign="middle" style="padding-${end}:14px">${mark(brand.name, brand.logoUrl, C.brand, "#ffffff")}</td>
<td valign="middle"><a href="${esc(brand.url)}" style="font-size:19px;line-height:1.3;font-weight:bold;color:#ffffff;text-decoration:none">${esc(brand.name)}</a></td></tr></table>`
    : `<a href="${esc(i.origin)}" style="text-decoration:none"><img src="${i.origin}/brand/email-logo-white.png" width="116" alt="CalBuz" style="display:block;border:0;width:116px;height:auto;color:#ffffff;font-size:20px;font-weight:bold"></a>`;
  const small = (html: string, top: number) => `<p style="margin:${top}px 0 0;font-size:12px;line-height:1.6;color:${C.muted}">${html}</p>`;
  const foot = brand
    ? [small(`<strong style="color:${C.ink}">${esc(brand.name)}</strong>`, 0), brand.address ? small(esc(brand.address), 4) : "", small(esc(i.footer), 6)].join("\n")
    : `<a href="${esc(i.origin)}" style="text-decoration:none"><img src="${i.origin}/brand/email-logo.png" width="84" alt="CalBuz" style="display:block;border:0;width:84px;height:auto;opacity:0.85;color:${C.brand};font-size:15px;font-weight:bold"></a>
${small(esc(i.footer), 12)}
${small([link(`${i.origin}/help`, t("Help centre")), link(`${i.origin}/privacy`, t("Privacy")), ...(i.unsubscribeUrl ? [link(i.unsubscribeUrl, "Unsubscribe")] : [])].join(" &nbsp;·&nbsp; "), 6)}`;

  const html = `<!doctype html><html lang="${t.lang}"${rtl ? ' dir="rtl"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${LIGHT_ONLY}<title>${esc(i.heading)}</title></head>
<body style="margin:0;padding:0;background:${C.page};font-family:${FONT};color:${C.ink};-webkit-font-smoothing:antialiased">
${i.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(i.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"${rtl ? ' dir="rtl"' : ""} bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:28px 12px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="background:#ffffff;border-radius:24px;border:1px solid ${C.line};box-shadow:0 18px 40px rgba(14,15,23,0.08);border-collapse:separate;overflow:hidden">
<tr><td bgcolor="${C.brand}" style="background:${C.brand};background-image:linear-gradient(135deg,${C.brand} 0%,${C.brand2} 100%);border-radius:23px 23px 0 0;padding:24px 32px">
${band}
</td></tr>
<tr><td style="height:26px;line-height:26px;font-size:0">&nbsp;</td></tr>
${businessRow}
${badge}
<tr><td style="padding:12px 32px 10px"><h1 style="margin:0;font-size:24px;line-height:1.25;font-weight:bold;letter-spacing:-0.01em;color:${C.ink}">${esc(i.heading)}</h1></td></tr>
${i.paragraphs?.length ? `<tr><td style="padding:4px 32px 0">${i.paragraphs.map((p) => paragraph(p, C)).join("")}</td></tr>` : ""}
${rows}
${sections}
${button}
${note}
<tr><td style="height:30px;line-height:30px;font-size:0">&nbsp;</td></tr>
</table></td></tr>
<tr><td align="center" style="padding:26px 24px 0">
${foot}
</td></tr>
</table>
</td></tr></table>
</body></html>`;

  const text = [
    (brand ?? b)?.name ?? null,
    i.badge ? `[${i.badge.label}]` : null,
    i.heading,
    "",
    ...(i.paragraphs ?? []).flatMap((p) => [p, ""]),
    ...(i.rows ?? []).map(([label, v, shown]) => `${shown ?? label}: ${v}`),
    i.rows?.length ? "" : null,
    ...(i.sections ?? []).flatMap((s, n) => [`${n + 1}. ${s.title} ${s.body}`, `${s.button.label}: ${s.button.url}`, ""]),
    i.button ? `${i.button.label}: ${i.button.url}` : null,
    i.note ? `\n${i.note}` : null,
    i.noteLink ? `${i.note ? "" : "\n"}${i.noteLink.label}: ${i.noteLink.url}` : null,
    "",
    "—",
    i.footer,
    i.unsubscribeUrl ? `Unsubscribe: ${i.unsubscribeUrl}` : null,
    brand ? [brand.name, brand.address, brand.url].filter(Boolean).join(" · ") : "CalBuz · " + i.origin,
  ]
    .filter((l) => l !== null)
    .join("\n");
  return { html, text };
}
