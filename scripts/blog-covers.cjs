/* eslint-disable @typescript-eslint/no-require-imports -- plain Node script */
/**
 * Blog cover images in the house style: 1280×696 PNG, light blue background,
 * navy dots and asterisk, flat shapes with a navy offset shadow.
 *
 *   node scripts/blog-covers.cjs [slug ...]     writes public/blog/<slug>.png
 *
 * To add a cover, add an entry to `covers` below built from the helpers
 * (sh, person, calendar) and the palette, then run it with the new slug.
 * With no slug it renders every entry.
 */
const { chromium } = require("playwright");
const path = require("node:path");
const out = path.join(__dirname, "..", "public", "blog");
const only = process.argv.slice(2);
const NAVY = "#1E1745", INDIGO = "#3D35E0", AMBER = "#FFAD20", SALMON = "#FF9E80", GREEN = "#26D366", CREAM = "#FFFBEF", BG = "#CBE3FB", BLOB = "#94BAF8";

const dots = (x, y) => {
  let s = "";
  for (let r = 0; r < 5; r++) for (let c = 0; c < 6; c++) s += `<circle cx="${x + c * 20}" cy="${y + r * 20}" r="3.6" fill="${NAVY}"/>`;
  return s;
};
const base = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="696" viewBox="0 0 1280 696">
<rect width="1280" height="696" fill="${BG}"/>
<circle cx="1250" cy="0" r="280" fill="${BLOB}"/>
<circle cx="0" cy="696" r="320" fill="${BLOB}"/>
${dots(45, 50)}${dots(1130, 557)}
<g stroke="${NAVY}" stroke-width="14" stroke-linecap="round"><line x1="1010" y1="95" x2="1004" y2="165"/><line x1="975" y1="140" x2="1045" y2="118"/><line x1="982" y1="108" x2="1037" y2="152"/></g>
${inner}</svg>`;
// A shape with its navy shadow 10px down-right.
const sh = (shape) => shape.replace(/fill="[^"]*"/, `fill="${NAVY}"`).replace(/(<\w+)/, `$1 transform="translate(10 10)"`) + shape;
const person = (cx, cy, r, fill) =>
  sh(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`) +
  `<circle cx="${cx}" cy="${cy - r * 0.2}" r="${r * 0.31}" fill="${CREAM}"/><path d="M${cx - r * 0.49} ${cy + r * 0.54} a${r * 0.49} ${r * 0.4} 0 0 1 ${r * 0.98} 0 z" fill="${CREAM}"/>`;
const calendar = (x, y, w, h, marks = {}) => {
  let s = sh(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="${INDIGO}"/>`);
  s += `<rect x="${x}" y="${y}" width="${w}" height="70" rx="28" fill="#2F28B8"/><rect x="${x}" y="${y + 40}" width="${w}" height="30" fill="#2F28B8"/>`;
  s += `<rect x="${x + 70}" y="${y - 22}" width="18" height="50" rx="9" fill="${NAVY}"/><rect x="${x + w - 88}" y="${y - 22}" width="18" height="50" rx="9" fill="${NAVY}"/>`;
  const cols = 5, rows = 3, gx = (w - 80) / cols, gy = (h - 120) / rows;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const k = `${r},${c}`;
      const fill = marks[k] ?? "rgba(255,255,255,0.28)";
      s += `<rect x="${x + 40 + c * gx + 6}" y="${y + 95 + r * gy + 6}" width="${gx - 12}" height="${gy - 12}" rx="10" fill="${fill}"/>`;
    }
  return s;
};

const covers = {
  "buffer-time-between-appointments": (() => {
    // Two appointment blocks with a striped gap between them, and a clock.
    let s = sh(`<rect x="300" y="250" width="250" height="200" rx="28" fill="${INDIGO}"/>`);
    s += `<rect x="335" y="300" width="150" height="20" rx="10" fill="#fff" fill-opacity="0.8"/><rect x="335" y="340" width="100" height="20" rx="10" fill="#fff" fill-opacity="0.5"/>`;
    s += `<rect x="575" y="250" width="110" height="200" rx="22" fill="${CREAM}" stroke="${NAVY}" stroke-width="6" stroke-dasharray="18 12"/>`;
    s += `<text x="630" y="365" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="40" fill="${NAVY}">15</text>`;
    s += sh(`<rect x="710" y="250" width="250" height="200" rx="28" fill="${SALMON}"/>`);
    s += `<rect x="745" y="300" width="150" height="20" rx="10" fill="${NAVY}" fill-opacity="0.75"/><rect x="745" y="340" width="100" height="20" rx="10" fill="${NAVY}" fill-opacity="0.45"/>`;
    s += sh(`<circle cx="630" cy="145" r="66" fill="${AMBER}"/>`);
    s += `<circle cx="630" cy="145" r="47" fill="${CREAM}"/><path d="M630 145 V117 M630 145 L651 158" stroke="${NAVY}" stroke-width="10" stroke-linecap="round"/>`;
    s += sh(`<circle cx="960" cy="520" r="44" fill="${GREEN}"/>`) + `<path d="M942 521 l12 12 l24 -26" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  })(),
  "free-calendly-alternative":
    calendar(380, 170, 470, 330, { "0,1": AMBER, "1,3": AMBER, "2,0": SALMON, "1,1": "#fff", "2,4": AMBER }) +
    sh(`<circle cx="880" cy="470" r="82" fill="${AMBER}"/>`) +
    `<text x="880" y="487" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="46" fill="${NAVY}">FREE</text>` +
    sh(`<circle cx="290" cy="240" r="62" fill="${GREEN}"/>`) +
    `<path d="M262 242 l20 20 l38 -42" stroke="#fff" stroke-width="16" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  "let-clients-choose-appointment-length": (() => {
    let s = "";
    const pills = [["30 min", "rgba(255,255,255,0.9)", NAVY], ["60 min", INDIGO, "#fff"], ["90 min", "rgba(255,255,255,0.9)", NAVY]];
    pills.forEach(([t, f, tc], i) => {
      const y = 170 + i * 125;
      s += sh(`<rect x="470" y="${y}" width="340" height="92" rx="46" fill="${f}"/>`);
      s += `<text x="640" y="${y + 61}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="44" fill="${tc}">${t}</text>`;
    });
    s += sh(`<circle cx="340" cy="300" r="95" fill="${AMBER}"/>`);
    s += `<circle cx="340" cy="300" r="70" fill="${CREAM}"/><path d="M340 300 V255 M340 300 L372 320" stroke="${NAVY}" stroke-width="12" stroke-linecap="round"/>`;
    s += sh(`<circle cx="905" cy="263" r="40" fill="${GREEN}"/>`) + `<path d="M887 264 l12 12 l24 -26" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  })(),
  "invite-guests-to-appointments":
    sh(`<rect x="420" y="250" width="440" height="290" rx="28" fill="${INDIGO}"/>`) +
    `<path d="M440 270 L640 410 L840 270" stroke="#fff" stroke-opacity="0.55" stroke-width="16" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` +
    person(640, 175, 78, SALMON) + person(470, 225, 60, AMBER) + person(810, 225, 60, GREEN) +
    sh(`<circle cx="860" cy="520" r="44" fill="${AMBER}"/>`) + `<path d="M860 498 V542 M838 520 H882" stroke="${NAVY}" stroke-width="11" stroke-linecap="round"/>`,
  "booking-limits-notice-window":
    calendar(360, 190, 470, 330, { "0,0": AMBER, "0,1": AMBER, "0,2": NAVY, "1,2": NAVY, "2,2": NAVY, "1,0": AMBER, "2,1": AMBER }) +
    sh(`<circle cx="880" cy="230" r="90" fill="${AMBER}"/>`) +
    `<circle cx="880" cy="230" r="66" fill="${CREAM}"/><path d="M880 230 V190 M880 230 L910 248" stroke="${NAVY}" stroke-width="12" stroke-linecap="round"/>` +
    sh(`<rect x="790" y="430" width="200" height="86" rx="43" fill="${SALMON}"/>`) +
    `<text x="890" y="487" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="40" fill="${NAVY}">MAX 3</text>`,
  "team-member-booking-links": (() => {
    let s = "";
    const cards = [[300, AMBER, 0.85], [530, INDIGO, 1], [760, SALMON, 0.85]];
    for (const [x, f, k] of cards) {
      const w = 220, h = 300, y = k === 1 ? 175 : 205;
      s += sh(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="28" fill="#fff"/>`);
      s += person(x + w / 2, y + 100, 58, f);
      s += `<rect x="${x + 30}" y="${y + 190}" width="${w - 60}" height="18" rx="9" fill="${NAVY}" fill-opacity="0.85"/>`;
      s += `<rect x="${x + 50}" y="${y + 225}" width="${w - 100}" height="40" rx="20" fill="${f}"/>`;
    }
    s += sh(`<circle cx="1010" cy="430" r="62" fill="${GREEN}"/>`);
    s += `<g stroke="#fff" stroke-width="12" fill="none" stroke-linecap="round"><path d="M992 448 l-10 10 a18 18 0 0 1 -25 -25 l16 -16 a18 18 0 0 1 25 0"/><path d="M1028 412 l10 -10 a18 18 0 0 1 25 25 l-16 16 a18 18 0 0 1 -25 0"/><path d="M997 443 l26 -26"/></g>`;
    return s;
  })(),
  "membership-booking-perks": (() => {
    // A member card with a badge, a FREE tag and a percent tag.
    let s = sh(`<rect x="330" y="200" width="460" height="290" rx="30" fill="${INDIGO}"/>`);
    s += person(440, 300, 62, AMBER);
    s += `<rect x="530" y="270" width="200" height="22" rx="11" fill="#fff" fill-opacity="0.85"/><rect x="530" y="312" width="140" height="22" rx="11" fill="#fff" fill-opacity="0.5"/>`;
    s += `<rect x="370" y="410" width="380" height="44" rx="22" fill="#fff" fill-opacity="0.22"/><text x="560" y="441" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="26" fill="#fff">MEMBER</text>`;
    s += sh(`<rect x="810" y="190" width="190" height="84" rx="42" fill="${AMBER}"/>`) + `<text x="905" y="246" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="40" fill="${NAVY}">FREE</text>`;
    s += sh(`<circle cx="900" cy="420" r="70" fill="${SALMON}"/>`) + `<text x="900" y="440" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="52" fill="${NAVY}">%</text>`;
    s += sh(`<circle cx="790" cy="200" r="40" fill="${GREEN}"/>`) + `<path d="M772 201 l12 12 l24 -26" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  })(),
  "send-booking-emails-from-your-own-domain": (() => {
    // An envelope with an @ badge and a DNS check.
    let s = sh(`<rect x="380" y="230" width="460" height="300" rx="30" fill="${INDIGO}"/>`);
    s += `<path d="M400 250 L610 400 L820 250" stroke="#fff" stroke-opacity="0.55" stroke-width="16" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    s += sh(`<circle cx="840" cy="230" r="82" fill="${AMBER}"/>`) + `<text x="840" y="258" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="84" fill="${NAVY}">@</text>`;
    s += sh(`<rect x="250" y="430" width="230" height="80" rx="40" fill="#fff"/>`) + `<text x="365" y="482" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="34" fill="${NAVY}">DNS</text>`;
    s += sh(`<circle cx="520" cy="470" r="38" fill="${GREEN}"/>`) + `<path d="M503 471 l12 12 l22 -24" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  })(),
  "run-multiple-brands-one-booking-account": (() => {
    // Three stacked brand cards, each with its own colour.
    let s = "";
    const cards = [[520, 150, SALMON], [460, 230, AMBER], [400, 310, INDIGO]];
    for (const [x, y, f] of cards) {
      s += sh(`<rect x="${x}" y="${y}" width="400" height="230" rx="28" fill="${f}"/>`);
      s += `<circle cx="${x + 70}" cy="${y + 70}" r="34" fill="${CREAM}"/><rect x="${x + 125}" y="${y + 52}" width="200" height="20" rx="10" fill="${NAVY}" fill-opacity="0.75"/><rect x="${x + 125}" y="${y + 88}" width="130" height="18" rx="9" fill="${NAVY}" fill-opacity="0.4"/>`;
    }
    s += person(300, 300, 70, GREEN);
    return s;
  })(),
};

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 696 } });
  for (const [slug, inner] of Object.entries(covers).filter(([s]) => !only.length || only.includes(s))) {
    await p.setContent(`<html><body style="margin:0">${base(inner)}</body></html>`);
    await p.screenshot({ path: `${out}/${slug}.png`, clip: { x: 0, y: 0, width: 1280, height: 696 } });
    console.log("wrote", slug);
  }
  await b.close();
})();
