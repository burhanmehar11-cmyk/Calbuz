/**
 * A personal letter from CalBuz's founder: a plain, friendly note with a
 * signature card, the tools CalBuz works with, one offer and three promises.
 * Table layout and inline styles only, so it holds up in Gmail, Outlook and
 * Apple Mail. Pure: no I/O.
 */
import { esc } from "./email-shell";

export interface FounderLetter {
  /** "Howdy": the recipient's first name and a wave are added when known. */
  greeting: string;
  /** Paragraphs. Lines starting "1. ", "2. " … become a numbered list. */
  paragraphs: string[];
  /** The closing line and its inline link, e.g. "Now that includes you." + "Set up your page." */
  closing: { text: string; link: { label: string; url: string } };
  signature: { name: string; role: string; email: string; links: { label: string; url: string }[] };
  /** Product names shown in the "Works with" strip. */
  worksWith: string[];
  promo: { tag: string; title: string; body: string; button: { label: string; url: string } };
  promisesTitle: string;
  promises: { icon: string; title: string }[];
}

export interface LetterInput {
  origin: string;
  preheader?: string;
  /** The recipient's first name, if known. */
  firstName?: string | null;
  letter: FounderLetter;
  /** Why they got it, under the letter. */
  footer: string;
  unsubscribeUrl?: string | null;
  /** The seller's name and address, when set. */
  postal?: string | null;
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
  promo: "#E9E7FF",
  promo2: "#D9F2E8",
  gold: "#FFC93C",
};
const FONT = "'DM Sans','Helvetica Neue',Helvetica,Arial,sans-serif";
const SCRIPT = "'Segoe Script','Bradley Hand','Brush Script MT','Snell Roundhand',cursive";

function para(p: string): string {
  const lines = p.split("\n").filter((l) => l.trim());
  if (lines.some((l) => /^\d+\.\s/.test(l))) {
    const out = lines.map((l) => {
      const m = l.match(/^(\d+)\.\s+(.*)$/);
      return m
        ? `<tr><td width="30" valign="top" style="padding:4px 0 4px 6px;font-size:17px;line-height:1.55;color:${C.ink}">${m[1]}.</td><td style="padding:4px 0;font-size:17px;line-height:1.55;color:${C.ink}">${esc(m[2])}</td></tr>`
        : `<tr><td colspan="2" style="padding:0 0 8px;font-size:17px;line-height:1.6;color:${C.ink}">${esc(l)}</td></tr>`;
    });
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px">${out.join("")}</table>`;
  }
  return `<p style="margin:0 0 18px;font-size:17px;line-height:1.6;color:${C.ink};white-space:pre-line">${esc(p)}</p>`;
}

export function founderLetterEmail(i: LetterInput): { html: string; text: string } {
  const L = i.letter;
  const hello = `${L.greeting}${i.firstName ? `, ${i.firstName}` : ""}`;
  const logo = `${i.origin}/brand/email-logo.png`;
  const initial = (L.signature.name.trim()[0] ?? "C").toUpperCase();
  const pad = "padding-left:32px;padding-right:32px";

  const signature = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:20px;border-collapse:separate;overflow:hidden">
<tr>
<td width="38%" valign="middle" align="center" bgcolor="${C.brand}" style="background:${C.brand};background-image:linear-gradient(145deg,${C.brand} 0%,${C.brand2} 100%);padding:28px 12px">
<div style="width:84px;height:84px;border-radius:42px;background:#ffffff;color:${C.brand};font-size:40px;font-weight:bold;line-height:84px;text-align:center;font-family:${FONT}">${esc(initial)}</div>
<p style="margin:12px 0 0;font-size:12px;font-weight:bold;letter-spacing:0.12em;text-transform:uppercase;color:#ffffff;opacity:0.9">Founder</p>
</td>
<td valign="middle" bgcolor="${C.panel}" style="background:${C.panel};padding:22px 22px">
<p style="margin:0;font-size:19px;font-weight:bold;color:${C.ink}">${esc(L.signature.name)}</p>
<p style="margin:2px 0 0;font-size:14px;color:${C.muted}">${esc(L.signature.role)}</p>
<p style="margin:10px 0 12px;font-family:${SCRIPT};font-size:28px;line-height:1.1;color:${C.brand}">${esc(L.signature.name)}</p>
<p style="margin:0;font-size:14px;line-height:1.9">${[{ label: "Email me", url: `mailto:${L.signature.email}` }, ...L.signature.links]
    .map(
      (l) =>
        `<a href="${esc(l.url)}" style="display:inline-block;margin:0 6px 6px 0;padding:5px 12px;border-radius:999px;background:#ffffff;border:1px solid ${C.line};color:${C.brand};font-weight:bold;text-decoration:none">${esc(l.label)}</a>`,
    )
    .join("")}</p>
</td>
</tr></table>`;

  const works = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="background:#ffffff;border-top:1px solid ${C.line};border-bottom:1px solid ${C.line}">
<tr><td align="center" style="padding:18px 20px 6px;font-size:12px;font-style:italic;letter-spacing:0.16em;text-transform:uppercase;color:${C.muted}">Works with the tools you use</td></tr>
<tr><td align="center" style="padding:6px 20px 20px;line-height:2.4">${L.worksWith
    .map((w) => `<span style="display:inline-block;margin:0 14px;font-size:16px;font-weight:bold;color:${C.ink};white-space:nowrap">${esc(w)}</span>`)
    .join("")}</td></tr></table>`;

  const promo = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.promo}" style="background:${C.promo};background-image:linear-gradient(120deg,${C.promo} 0%,${C.promo2} 100%)">
<tr><td style="padding:30px 32px 32px">
<span style="display:inline-block;background:${C.brand};color:#ffffff;border-radius:999px;padding:5px 12px;font-size:12px;font-weight:bold;letter-spacing:0.04em">${esc(L.promo.tag)}</span>
<h2 style="margin:14px 0 10px;font-size:26px;line-height:1.2;font-weight:800;font-style:italic;letter-spacing:-0.01em;color:${C.ink}">${esc(L.promo.title)}</h2>
<p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:${C.ink}">${esc(L.promo.body)}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${C.gold}" style="border-radius:999px;background:${C.gold}"><a href="${esc(L.promo.button.url)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:${C.ink};text-decoration:none;border-radius:999px">${esc(L.promo.button.label)}</a></td></tr></table>
</td></tr></table>`;

  const cells = L.promises
    .map(
      (p) =>
        `<td width="${Math.floor(100 / L.promises.length)}%" valign="top" style="padding:0 6px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${C.line};border-radius:16px;border-collapse:separate"><tr><td align="center" valign="top" height="150" style="padding:22px 10px 20px;height:150px"><div style="width:52px;height:52px;border-radius:26px;background:${C.tint};font-size:26px;line-height:52px;text-align:center">${esc(p.icon)}</div><p style="margin:12px 0 0;font-size:15px;line-height:1.35;font-weight:bold;color:${C.ink}">${esc(p.title)}</p></td></tr></table></td>`,
    )
    .join("");
  const promises = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:34px 26px 6px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="background:#ffffff;border:2px solid ${C.ink};border-radius:4px"><tr><td align="center" style="padding:14px 12px;font-size:24px;font-weight:800;font-style:italic;letter-spacing:-0.01em;color:${C.ink}">${esc(L.promisesTitle)}</td></tr></table>
</td></tr>
<tr><td style="padding:18px 20px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${cells}</tr></table></td></tr></table>`;

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(hello)}</title></head>
<body style="margin:0;padding:0;background:${C.page};font-family:${FONT};color:${C.ink};-webkit-font-smoothing:antialiased">
${i.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(i.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center" style="padding:24px 10px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:600px;background:#ffffff;border-radius:24px;border:1px solid ${C.line};border-collapse:separate;overflow:hidden">
<tr><td align="center" style="padding:34px 32px 8px"><a href="${esc(i.origin)}" style="text-decoration:none"><img src="${logo}" width="150" alt="CalBuz" style="display:block;border:0;width:150px;height:auto;color:${C.brand};font-size:24px;font-weight:bold"></a></td></tr>
<tr><td style="padding:30px 32px 6px;${pad}"><h1 style="margin:0;font-size:34px;line-height:1.15;font-weight:800;letter-spacing:-0.02em;color:${C.ink}">${esc(hello)} 👋</h1></td></tr>
<tr><td style="padding:16px 32px 0">${L.paragraphs.map(para).join("")}
<p style="margin:0 0 30px;font-size:17px;line-height:1.6;color:${C.ink}">${esc(L.closing.text)} <a href="${esc(L.closing.link.url)}" style="color:${C.brand};font-weight:bold;text-decoration:none">${esc(L.closing.link.label)}</a></p>
</td></tr>
<tr><td style="padding:0 24px 34px">${signature}</td></tr>
<tr><td>${works}</td></tr>
<tr><td style="padding:28px 0 0">${promo}</td></tr>
<tr><td>${promises}</td></tr>
<tr><td align="center" style="padding:26px 32px 32px">
<p style="margin:0;font-size:13px;line-height:1.6;color:${C.muted}">${esc(i.footer)}</p>
<p style="margin:8px 0 0;font-size:13px;line-height:1.6;color:${C.muted}"><a href="${esc(i.origin)}/help" style="color:${C.brand};font-weight:bold;text-decoration:none">Help centre</a> &nbsp;·&nbsp; <a href="${esc(i.origin)}/privacy" style="color:${C.brand};font-weight:bold;text-decoration:none">Privacy</a>${i.unsubscribeUrl ? ` &nbsp;·&nbsp; <a href="${esc(i.unsubscribeUrl)}" style="color:${C.brand};font-weight:bold;text-decoration:none">Unsubscribe</a>` : ""}</p>
${i.postal ? `<p style="margin:6px 0 0;font-size:12px;color:${C.muted}">${esc(i.postal)}</p>` : ""}
</td></tr>
</table>
</td></tr></table>
</body></html>`;

  const text = [
    `${hello} 👋`,
    "",
    ...L.paragraphs.flatMap((p) => [p, ""]),
    `${L.closing.text} ${L.closing.link.label}: ${L.closing.link.url}`,
    "",
    `${L.signature.name}`,
    `${L.signature.role} · ${L.signature.email}`,
    "",
    `Works with: ${L.worksWith.join(", ")}`,
    "",
    `${L.promo.title}`,
    L.promo.body,
    `${L.promo.button.label}: ${L.promo.button.url}`,
    "",
    `${L.promisesTitle}: ${L.promises.map((p) => p.title).join(" · ")}`,
    "",
    "—",
    i.footer,
    i.unsubscribeUrl ? `Unsubscribe: ${i.unsubscribeUrl}` : null,
    i.postal ?? null,
    "CalBuz · " + i.origin,
  ]
    .filter((l) => l !== null)
    .join("\n");
  return { html, text };
}
