/**
 * The look of every CalBuz email: an Indigo band with the CalBuz logo, a white
 * card, details in a tinted panel and one clear button. Table layout and
 * inline styles only, so it holds up in Gmail, Outlook and Apple Mail.
 * Pure: no I/O. `origin` is the site's address, for the logo images.
 */

export type Tone = "good" | "info" | "warn" | "bad";

export interface ShellInput {
  origin: string;
  /** Inbox preview line (hidden in the email). */
  preheader?: string;
  /** A small pill above the heading, e.g. "Booking confirmed". */
  badge?: { label: string; tone: Tone };
  /** Who the email is about, shown under the band: the business's logo (or initial) and name. */
  business?: { name: string; logoUrl?: string | null } | null;
  heading: string;
  /** Paragraphs; a line starting with "• " becomes a bullet. */
  paragraphs?: string[];
  rows?: [string, string][];
  /** Numbered tips: a bold lead-in, a sentence or two and a light button of their own. */
  sections?: { title: string; body: string; button: { label: string; url: string } }[];
  button?: { label: string; url: string } | null;
  /** Small print under the button. */
  note?: string | null;
  /** Under the card. */
  footer: string;
  /** Product announcements: a link to stop them. */
  unsubscribeUrl?: string | null;
}

const C = {
  brand: "#3B35E1",
  brand2: "#5B4BFF",
  ink: "#0E0F17",
  muted: "#56596D",
  line: "#E4E5F0",
  panel: "#F6F7FC",
  tint: "#ECEBFF",
  page: "#EEF0FA",
};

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

function paragraph(p: string): string {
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
  const logo = `${i.origin}/brand/email-logo-white.png`;
  const mark = `${i.origin}/brand/email-logo.png`;
  const b = i.business;
  const initial = (b?.name.trim()[0] ?? "C").toUpperCase();
  const businessRow = b
    ? `<tr><td style="padding:0 32px 4px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td valign="middle" style="padding-right:12px">${
        b.logoUrl
          ? `<img src="${esc(b.logoUrl)}" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border-radius:22px;border:2px solid #fff;object-fit:cover">`
          : `<div style="width:44px;height:44px;border-radius:22px;background:${C.panel};border:1px solid ${C.line};color:${C.brand};font-size:19px;font-weight:bold;line-height:44px;text-align:center">${esc(initial)}</div>`
      }</td>
<td valign="middle" style="font-size:15px;font-weight:bold;color:${C.ink}">${esc(b.name)}</td></tr></table></td></tr>`
    : "";
  const badge = i.badge
    ? `<tr><td style="padding:${b ? "18px" : "4px"} 32px 0"><span style="display:inline-block;background:${TONE[i.badge.tone].bg};color:${TONE[i.badge.tone].fg};border-radius:999px;padding:5px 12px 5px 10px;font-size:12px;font-weight:bold;letter-spacing:0.02em"><span style="display:inline-block;width:7px;height:7px;border-radius:4px;background:${TONE[i.badge.tone].dot};margin-right:6px;vertical-align:1px"></span>${esc(i.badge.label)}</span></td></tr>`
    : "";
  const rows = i.rows?.length
    ? `<tr><td style="padding:4px 32px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.panel};border:1px solid ${C.line};border-radius:16px">
${i.rows
  .map(
    ([k, v], n) =>
      `<tr><td style="padding:${n === 0 ? "16px" : "10px"} 20px ${n === i.rows!.length - 1 ? "16px" : "10px"};${n ? `border-top:1px solid ${C.line};` : ""}font-size:12px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase;color:${C.muted};width:34%;vertical-align:top">${esc(k)}</td><td style="padding:${n === 0 ? "16px" : "10px"} 20px ${n === i.rows!.length - 1 ? "16px" : "10px"} 0;${n ? `border-top:1px solid ${C.line};` : ""}font-size:15px;font-weight:bold;color:${C.ink};vertical-align:top;white-space:pre-line">${esc(v)}</td></tr>`,
  )
  .join("\n")}
</table></td></tr>`
    : "";
  const sections = i.sections?.length
    ? `<tr><td style="padding:4px 32px 0">${i.sections
        .map(
          (s, n) =>
            `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${C.ink}"><strong>${n + 1}. ${esc(s.title)}</strong> ${esc(s.body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td bgcolor="${C.tint}" style="border-radius:12px;background:${C.tint}"><a href="${esc(s.button.url)}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:bold;color:${C.brand};text-decoration:none;border-radius:12px">${esc(s.button.label)} &rarr;</a></td></tr></table>`,
        )
        .join("")}</td></tr>`
    : "";
  const button = i.button
    ? `<tr><td style="padding:16px 32px 4px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${C.brand}" style="border-radius:14px;background:${C.brand};box-shadow:0 8px 20px rgba(59,53,225,0.28)"><a href="${esc(i.button.url)}" style="display:inline-block;padding:14px 26px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:14px">${esc(i.button.label)} &rarr;</a></td></tr></table></td></tr>`
    : "";
  const note = i.note ? `<tr><td style="padding:16px 32px 0;font-size:13px;line-height:1.6;color:${C.muted}">${esc(i.note)}</td></tr>` : "";

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${LIGHT_ONLY}<title>${esc(i.heading)}</title></head>
<body style="margin:0;padding:0;background:${C.page};font-family:${FONT};color:${C.ink};-webkit-font-smoothing:antialiased">
${i.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(i.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:28px 12px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="background:#ffffff;border-radius:24px;border:1px solid ${C.line};box-shadow:0 18px 40px rgba(14,15,23,0.08);border-collapse:separate;overflow:hidden">
<tr><td bgcolor="${C.brand}" style="background:${C.brand};background-image:linear-gradient(135deg,${C.brand} 0%,${C.brand2} 100%);border-radius:23px 23px 0 0;padding:24px 32px">
<a href="${esc(i.origin)}" style="text-decoration:none"><img src="${logo}" width="116" alt="CalBuz" style="display:block;border:0;width:116px;height:auto;color:#ffffff;font-size:20px;font-weight:bold"></a>
</td></tr>
<tr><td style="height:26px;line-height:26px;font-size:0">&nbsp;</td></tr>
${businessRow}
${badge}
<tr><td style="padding:12px 32px 10px"><h1 style="margin:0;font-size:24px;line-height:1.25;font-weight:bold;letter-spacing:-0.01em;color:${C.ink}">${esc(i.heading)}</h1></td></tr>
${i.paragraphs?.length ? `<tr><td style="padding:4px 32px 0">${i.paragraphs.map(paragraph).join("")}</td></tr>` : ""}
${rows}
${sections}
${button}
${note}
<tr><td style="height:30px;line-height:30px;font-size:0">&nbsp;</td></tr>
</table></td></tr>
<tr><td align="center" style="padding:26px 24px 0">
<a href="${esc(i.origin)}" style="text-decoration:none"><img src="${mark}" width="84" alt="CalBuz" style="display:block;border:0;width:84px;height:auto;opacity:0.85;color:${C.brand};font-size:15px;font-weight:bold"></a>
<p style="margin:12px 0 0;font-size:12px;line-height:1.6;color:${C.muted}">${esc(i.footer)}</p>
<p style="margin:6px 0 0;font-size:12px;color:${C.muted}"><a href="${esc(i.origin)}/help" style="color:${C.muted};text-decoration:underline">Help centre</a> &nbsp;·&nbsp; <a href="${esc(i.origin)}/privacy" style="color:${C.muted};text-decoration:underline">Privacy</a>${i.unsubscribeUrl ? ` &nbsp;·&nbsp; <a href="${esc(i.unsubscribeUrl)}" style="color:${C.muted};text-decoration:underline">Unsubscribe</a>` : ""}</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;

  const text = [
    b ? b.name : null,
    i.badge ? `[${i.badge.label}]` : null,
    i.heading,
    "",
    ...(i.paragraphs ?? []).flatMap((p) => [p, ""]),
    ...(i.rows ?? []).map(([k, v]) => `${k}: ${v}`),
    i.rows?.length ? "" : null,
    ...(i.sections ?? []).flatMap((s, n) => [`${n + 1}. ${s.title} ${s.body}`, `${s.button.label}: ${s.button.url}`, ""]),
    i.button ? `${i.button.label}: ${i.button.url}` : null,
    i.note ? `\n${i.note}` : null,
    "",
    "—",
    i.footer,
    i.unsubscribeUrl ? `Unsubscribe: ${i.unsubscribeUrl}` : null,
    "CalBuz · " + i.origin,
  ]
    .filter((l) => l !== null)
    .join("\n");
  return { html, text };
}
