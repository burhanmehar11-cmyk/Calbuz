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
  "phone-app": (() => {
    // A phone with today's bookings, a new booking popping up, and the app's icon with a count.
    const text = (x, y, size, t, fill = NAVY) => `<text x="${x}" y="${y}" font-family="Arial, sans-serif" font-weight="800" font-size="${size}" fill="${fill}">${t}</text>`;
    let s = sh(`<rect x="475" y="95" width="300" height="520" rx="50" fill="${INDIGO}"/>`);
    s += `<rect x="493" y="113" width="264" height="484" rx="36" fill="${CREAM}"/><rect x="575" y="130" width="100" height="18" rx="9" fill="${NAVY}"/>`;
    [[AMBER, 330], [SALMON, 415], [GREEN, 500]].forEach(([f, y], i) => {
      s += `<rect x="511" y="${y}" width="228" height="70" rx="18" fill="#fff"/><rect x="511" y="${y}" width="14" height="70" rx="7" fill="${f}"/>`;
      s += `<rect x="543" y="${y + 18}" width="${150 - i * 22}" height="14" rx="7" fill="${NAVY}" fill-opacity="0.8"/><rect x="543" y="${y + 41}" width="${92 + i * 14}" height="12" rx="6" fill="${NAVY}" fill-opacity="0.35"/>`;
    });
    s += text(513, 306, 32, "Today");
    s += sh(`<rect x="600" y="175" width="400" height="92" rx="30" fill="#fff"/>`) + `<circle cx="650" cy="221" r="29" fill="${AMBER}"/>`;
    s += `<path d="M650 203 c-9 0 -13 7 -13 14 v7 l-5 7 h36 l-5 -7 v-7 c0 -7 -4 -14 -13 -14 z" fill="${NAVY}"/><circle cx="650" cy="236" r="4.5" fill="${NAVY}"/>`;
    s += text(696, 215, 28, "New booking") + `<rect x="696" y="231" width="210" height="14" rx="7" fill="${NAVY}" fill-opacity="0.35"/>`;
    s += sh(`<rect x="250" y="300" width="150" height="150" rx="38" fill="${INDIGO}"/>`);
    s += `<path d="M356 351 a43 43 0 1 0 0 48" stroke="#fff" stroke-width="19" fill="none" stroke-linecap="round"/><rect x="346" y="327" width="26" height="26" rx="8" fill="${AMBER}"/>`;
    s += sh(`<circle cx="398" cy="302" r="34" fill="${SALMON}"/>`) + `<text x="398" y="316" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="38" fill="${NAVY}">3</text>`;
    return s;
  })(),
  "white-label": (() => {
    // A booking page at the business's own address, and a label with the business's star on it.
    let s = sh(`<rect x="310" y="140" width="560" height="410" rx="30" fill="#fff"/>`);
    s += `<path d="M310 170 a30 30 0 0 1 30 -30 h500 a30 30 0 0 1 30 30 v48 h-560 z" fill="${INDIGO}"/>`;
    [345, 373, 401].forEach((x) => { s += `<circle cx="${x}" cy="179" r="8" fill="#fff" fill-opacity="0.55"/>`; });
    s += `<rect x="432" y="158" width="400" height="42" rx="21" fill="#fff"/><text x="632" y="188" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="25" fill="${NAVY}">book.yourstudio.com</text>`;
    s += `<circle cx="395" cy="290" r="38" fill="${SALMON}"/><rect x="455" y="264" width="210" height="22" rx="11" fill="${NAVY}" fill-opacity="0.85"/><rect x="455" y="302" width="140" height="16" rx="8" fill="${NAVY}" fill-opacity="0.35"/>`;
    [0, 1, 2].forEach((i) => { s += `<rect x="${357 + i * 158}" y="370" width="142" height="54" rx="27" fill="${i === 1 ? SALMON : "none"}" stroke="${SALMON}" stroke-width="6"/>`; });
    s += `<rect x="357" y="456" width="458" height="60" rx="30" fill="${NAVY}"/><rect x="516" y="478" width="140" height="16" rx="8" fill="#fff" fill-opacity="0.85"/>`;
    s += sh(`<path d="M800 385 l86 -86 h110 a28 28 0 0 1 28 28 v110 l-86 86 a28 28 0 0 1 -40 0 l-98 -98 a28 28 0 0 1 0 -40 z" fill="${AMBER}"/>`);
    s += `<circle cx="976" cy="347" r="15" fill="${BG}" stroke="${NAVY}" stroke-width="7"/><path d="M897 372 l12 25 27 4 -20 19 5 27 -24 -13 -24 13 5 -27 -20 -19 27 -4 z" fill="${NAVY}"/>`;
    return s;
  })(),
  "ai-assistant": (() => {
    // A client's question, and an answer with times to tap.
    const star = (x, y, r, f) => `<path d="M${x} ${y - r} q${r * 0.18} ${r * 0.82} ${r} ${r} q${-r * 0.82} ${r * 0.18} ${-r} ${r} q${-r * 0.18} ${-r * 0.82} ${-r} ${-r} q${r * 0.82} ${-r * 0.18} ${r} ${-r} z" fill="${f}"/>`;
    let s = sh(`<path d="M480 130 h400 a38 38 0 0 1 38 38 v52 a38 38 0 0 1 -38 38 h-322 l-78 42 22 -42 h-22 a38 38 0 0 1 -38 -38 v-52 a38 38 0 0 1 38 -38 z" fill="#fff"/>`);
    s += `<text x="680" y="207" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="36" fill="${NAVY}">Any time on Friday?</text>`;
    s += sh(`<path d="M398 320 h470 a38 38 0 0 1 38 38 v150 a38 38 0 0 1 -38 38 h-22 l22 44 -78 -44 h-392 a38 38 0 0 1 -38 -38 v-150 a38 38 0 0 1 38 -38 z" fill="${INDIGO}"/>`);
    s += `<rect x="404" y="360" width="330" height="20" rx="10" fill="#fff" fill-opacity="0.9"/><rect x="404" y="396" width="220" height="20" rx="10" fill="#fff" fill-opacity="0.5"/>`;
    ["10:00", "14:30", "16:00"].forEach((t, i) => {
      const x = 404 + i * 160;
      s += `<rect x="${x}" y="444" width="144" height="64" rx="32" fill="${i === 1 ? AMBER : "#fff"}"/><text x="${x + 72}" y="488" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="34" fill="${NAVY}">${t}</text>`;
    });
    s += person(330, 200, 66, SALMON);
    s += sh(star(945, 380, 74, AMBER)) + star(1026, 300, 32, NAVY) + star(1030, 452, 24, NAVY);
    return s;
  })(),
  "booking-form-questions": (() => {
    // A form with a written answer, a choice of one and a ticked box.
    let s = sh(`<rect x="400" y="100" width="480" height="500" rx="32" fill="#fff"/>`);
    s += `<rect x="440" y="142" width="210" height="20" rx="10" fill="${NAVY}" fill-opacity="0.85"/><rect x="440" y="180" width="400" height="66" rx="18" fill="${CREAM}" stroke="${NAVY}" stroke-width="6"/><rect x="464" y="204" width="180" height="18" rx="9" fill="${NAVY}" fill-opacity="0.45"/>`;
    s += `<rect x="440" y="284" width="260" height="20" rx="10" fill="${NAVY}" fill-opacity="0.85"/>`;
    [0, 1, 2].forEach((i) => {
      const y = 342 + i * 48;
      s += `<circle cx="457" cy="${y}" r="15" fill="${i === 1 ? INDIGO : "#fff"}" stroke="${i === 1 ? INDIGO : NAVY}" stroke-width="6"/>${i === 1 ? `<circle cx="457" cy="${y}" r="6" fill="#fff"/>` : ""}<rect x="490" y="${y - 9}" width="${[170, 230, 130][i]}" height="18" rx="9" fill="${NAVY}" fill-opacity="${i === 1 ? 0.85 : 0.35}"/>`;
    });
    s += `<rect x="440" y="498" width="44" height="44" rx="12" fill="${GREEN}"/><path d="M451 520 l9 9 l15 -18" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round" stroke-linejoin="round"/><rect x="504" y="511" width="250" height="18" rx="9" fill="${NAVY}" fill-opacity="0.6"/>`;
    s += sh(`<circle cx="340" cy="215" r="78" fill="${AMBER}"/>`) + `<text x="340" y="250" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="98" fill="${NAVY}">?</text>`;
    s += sh(`<path d="M870 340 l118 -118 a22 22 0 0 1 31 0 l27 27 a22 22 0 0 1 0 31 l-118 118 -74 16 z" fill="${SALMON}"/>`) + `<path d="M870 340 l58 58 -74 16 z" fill="${CREAM}"/>`;
    return s;
  })(),
  "appointment-waiting-list": (() => {
    // A full day with one time that has just opened, and people waiting for it.
    let s = calendar(330, 170, 450, 360, { "0,0": SALMON, "0,1": SALMON, "0,2": SALMON, "0,3": SALMON, "0,4": SALMON, "1,0": SALMON, "1,1": SALMON, "1,2": GREEN, "1,3": SALMON, "1,4": SALMON, "2,0": SALMON, "2,1": SALMON, "2,2": SALMON, "2,3": SALMON, "2,4": SALMON });
    s += person(870, 420, 62, AMBER) + person(975, 420, 62, GREEN) + person(1080, 420, 62, SALMON);
    s += sh(`<circle cx="870" cy="270" r="58" fill="${GREEN}"/>`) + `<path d="M846 272 l16 16 l32 -36" stroke="#fff" stroke-width="13" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  })(),
  "sell-gift-cards-online": (() => {
    // A gift card with a bow, a code and an amount.
    let s = sh(`<rect x="360" y="190" width="520" height="320" rx="34" fill="${INDIGO}"/>`);
    s += `<rect x="455" y="190" width="44" height="320" fill="${AMBER}"/><rect x="360" y="300" width="520" height="40" fill="${AMBER}"/>`;
    s += `<path d="M477 318 c-70 -90 -130 -50 -100 0 c16 22 60 14 100 0 z M477 318 c70 -90 130 -50 100 0 c-16 22 -60 14 -100 0 z" fill="${SALMON}" stroke="${NAVY}" stroke-width="7" stroke-linejoin="round"/><circle cx="477" cy="318" r="20" fill="${NAVY}"/>`;
    s += `<rect x="600" y="400" width="230" height="58" rx="29" fill="#fff"/><rect x="630" y="421" width="50" height="16" rx="8" fill="${NAVY}"/><rect x="692" y="421" width="50" height="16" rx="8" fill="${NAVY}"/><rect x="754" y="421" width="46" height="16" rx="8" fill="${NAVY}"/>`;
    s += sh(`<circle cx="890" cy="210" r="78" fill="${GREEN}"/>`) + `<text x="890" y="230" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="56" fill="#fff">50</text>`;
    return s;
  })(),
  "ask-clients-for-reviews": (() => {
    // A review card with stars, and a reply under it.
    const star = (x, y, k, f) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0 -30 L8.8 -9.3 L31 -7.3 L14.2 7.4 L19.3 29.3 L0 17.7 L-19.3 29.3 L-14.2 7.4 L-31 -7.3 L-8.8 -9.3 z" fill="${f}" stroke="${f}" stroke-width="5" stroke-linejoin="round"/>`;
    let s = sh(`<rect x="370" y="140" width="520" height="260" rx="34" fill="#fff"/>`);
    [0, 1, 2, 3, 4].forEach((i) => { s += star(445 + i * 92, 220, 1.15, i < 4 ? AMBER : "#E4E2F2"); });
    s += `<rect x="415" y="292" width="420" height="20" rx="10" fill="${NAVY}" fill-opacity="0.8"/><rect x="415" y="330" width="290" height="20" rx="10" fill="${NAVY}" fill-opacity="0.35"/>`;
    s += sh(`<path d="M520 440 h400 a34 34 0 0 1 34 34 v56 a34 34 0 0 1 -34 34 h-400 a34 34 0 0 1 -34 -34 v-56 a34 34 0 0 1 34 -34 z" fill="${INDIGO}"/>`);
    s += `<rect x="530" y="476" width="330" height="18" rx="9" fill="#fff" fill-opacity="0.9"/><rect x="530" y="510" width="220" height="18" rx="9" fill="#fff" fill-opacity="0.5"/>`;
    s += person(330, 330, 76, SALMON);
    return s;
  })(),
  "multilingual-booking-page": (() => {
    // Hello in three languages around a booking button.
    const bubble = (x, y, w, f, t, c, font = "Arial, sans-serif") => sh(`<path d="M${x + 34} ${y} h${w - 68} a34 34 0 0 1 34 34 v52 a34 34 0 0 1 -34 34 h${-(w - 150)} l-46 40 v-40 h-36 a34 34 0 0 1 -34 -34 v-52 a34 34 0 0 1 34 -34 z" fill="${f}"/>`) + `<text x="${x + w / 2}" y="${y + 80}" text-anchor="middle" font-family="${font}" font-weight="800" font-size="54" fill="${c}">${t}</text>`;
    let s = bubble(300, 130, 280, INDIGO, "¡Hola!", "#fff") + bubble(660, 110, 300, AMBER, "Bonjour", NAVY) + bubble(330, 370, 260, "#fff", "Hello", NAVY) + bubble(690, 350, 270, SALMON, "مرحبا", NAVY, "Noto Sans Arabic, DejaVu Sans, Arial, sans-serif");
    s += sh(`<circle cx="640" cy="318" r="70" fill="${GREEN}"/>`) + `<g stroke="#fff" stroke-width="9" fill="none"><circle cx="640" cy="318" r="42"/><ellipse cx="640" cy="318" rx="18" ry="42"/><path d="M598 318 H682"/></g>`;
    return s;
  })(),
  "service-add-ons": (() => {
    // A service with two extras joining it.
    const plus = (x, y, r) => `<path d="M${x} ${y - r} V${y + r} M${x - r} ${y} H${x + r}" stroke="${NAVY}" stroke-width="13" stroke-linecap="round"/>`;
    let s = sh(`<rect x="330" y="150" width="440" height="150" rx="32" fill="${INDIGO}"/>`);
    s += `<circle cx="405" cy="225" r="38" fill="${CREAM}"/><rect x="470" y="198" width="220" height="22" rx="11" fill="#fff" fill-opacity="0.9"/><rect x="470" y="236" width="140" height="18" rx="9" fill="#fff" fill-opacity="0.5"/>`;
    [[420, 340, AMBER, "+10 min"], [510, 465, SALMON, "+20 min"]].forEach(([x, y, f, t]) => {
      s += sh(`<rect x="${x}" y="${y}" width="440" height="104" rx="30" fill="#fff"/>`) + `<circle cx="${x + 60}" cy="${y + 52}" r="32" fill="${f}"/>` + plus(x + 60, y + 52, 15);
      s += `<rect x="${x + 112}" y="${y + 42}" width="120" height="20" rx="10" fill="${NAVY}" fill-opacity="0.8"/><text x="${x + 335}" y="${y + 65}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="36" fill="${NAVY}">${t}</text>`;
    });
    s += sh(`<circle cx="860" cy="215" r="82" fill="${AMBER}"/>`) + `<circle cx="860" cy="215" r="60" fill="${CREAM}"/><path d="M860 215 V178 M860 215 L888 232" stroke="${NAVY}" stroke-width="12" stroke-linecap="round"/>`;
    return s;
  })(),
  "invoices-for-appointments": (() => {
    // An invoice with lines, a tax line and a total.
    let s = sh(`<path d="M430 95 h330 l90 90 v385 a28 28 0 0 1 -28 28 h-392 a28 28 0 0 1 -28 -28 v-447 a28 28 0 0 1 28 -28 z" fill="#fff"/>`) + `<path d="M760 95 v62 a28 28 0 0 0 28 28 h62 z" fill="${BLOB}"/>`;
    s += `<rect x="445" y="140" width="150" height="26" rx="13" fill="${INDIGO}"/><rect x="445" y="182" width="230" height="16" rx="8" fill="${NAVY}" fill-opacity="0.35"/>`;
    [250, 300, 350].forEach((y, i) => { s += `<rect x="445" y="${y}" width="${[210, 160, 190][i]}" height="18" rx="9" fill="${NAVY}" fill-opacity="0.75"/><rect x="${805 - [70, 54, 62][i]}" y="${y}" width="${[70, 54, 62][i]}" height="18" rx="9" fill="${NAVY}" fill-opacity="0.75"/>`; });
    s += `<path d="M445 405 H805" stroke="${NAVY}" stroke-width="6" stroke-linecap="round"/><rect x="445" y="432" width="110" height="18" rx="9" fill="${NAVY}" fill-opacity="0.4"/><rect x="755" y="432" width="50" height="18" rx="9" fill="${NAVY}" fill-opacity="0.4"/>`;
    s += `<rect x="445" y="485" width="360" height="66" rx="20" fill="${INDIGO}"/><rect x="475" y="508" width="90" height="20" rx="10" fill="#fff"/><rect x="685" y="506" width="90" height="24" rx="12" fill="${AMBER}"/>`;
    s += sh(`<circle cx="330" cy="280" r="84" fill="${SALMON}"/>`) + `<text x="330" y="304" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="66" fill="${NAVY}">%</text>`;
    s += sh(`<circle cx="905" cy="470" r="62" fill="${GREEN}"/>`) + `<path d="M879 472 l17 17 l34 -37" stroke="#fff" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  })(),
  "room-and-equipment-scheduling": (() => {
    // Three doors: two rooms in use, one free.
    let s = "";
    [[340, INDIGO, SALMON], [545, INDIGO, SALMON], [750, AMBER, GREEN]].forEach(([x, f, sign], i) => {
      s += sh(`<path d="M${x} 540 v-330 a28 28 0 0 1 28 -28 h114 a28 28 0 0 1 28 28 v330 z" fill="${f}"/>`);
      s += `<rect x="${x + 26}" y="212" width="118" height="110" rx="16" fill="${i === 2 ? CREAM : "#fff"}" fill-opacity="${i === 2 ? 1 : 0.28}"/><circle cx="${x + 140}" cy="395" r="11" fill="${NAVY}"/>`;
      s += sh(`<circle cx="${x + 85}" cy="150" r="42" fill="${sign}"/>`);
      s += i === 2 ? `<path d="M${x + 67} 151 l12 12 l24 -26" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>` : `<path d="M${x + 67} 150 h36" stroke="${NAVY}" stroke-width="11" stroke-linecap="round"/>`;
    });
    s += `<path d="M300 545 H970" stroke="${NAVY}" stroke-width="10" stroke-linecap="round"/>`;
    return s;
  })(),
  "white-label-scheduling-software": (() => {
    // A dashboard with the business's own star and colour in its menu.
    const star = (x, y, k, f) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0 -32 l10 21 23 3 -17 16 4 23 -20 -11 -20 11 4 -23 -17 -16 23 -3 z" fill="${f}"/>`;
    let s = sh(`<rect x="270" y="135" width="660" height="430" rx="32" fill="#fff"/>`);
    s += `<path d="M270 167 a32 32 0 0 1 32 -32 h168 v430 h-168 a32 32 0 0 1 -32 -32 z" fill="${INDIGO}"/>`;
    s += `<circle cx="318" cy="190" r="26" fill="${AMBER}"/>` + star(318, 192, 0.55, NAVY) + `<rect x="356" y="180" width="88" height="20" rx="10" fill="#fff"/>`;
    [0, 1, 2, 3, 4].forEach((i) => { s += i === 1 ? `<rect x="288" y="${248 + i * 56}" width="164" height="42" rx="21" fill="#fff" fill-opacity="0.25"/>` : ""; s += `<circle cx="314" cy="${269 + i * 56}" r="10" fill="#fff" fill-opacity="0.85"/><rect x="336" y="${261 + i * 56}" width="${[80, 96, 70, 90, 62][i]}" height="16" rx="8" fill="#fff" fill-opacity="0.85"/>`; });
    s += `<rect x="506" y="178" width="150" height="26" rx="13" fill="${NAVY}"/><rect x="770" y="168" width="124" height="46" rx="23" fill="${AMBER}"/>`;
    [[506, SALMON], [642, GREEN], [778, AMBER]].forEach(([x, f]) => { s += `<rect x="${x}" y="244" width="116" height="92" rx="18" fill="${BG}"/><circle cx="${x + 30}" cy="274" r="13" fill="${f}"/><rect x="${x + 18}" y="302" width="70" height="14" rx="7" fill="${NAVY}" fill-opacity="0.5"/>`; });
    [0, 1, 2].forEach((i) => { s += `<rect x="506" y="${368 + i * 58}" width="388" height="42" rx="14" fill="${NAVY}" fill-opacity="0.08"/><rect x="506" y="${368 + i * 58}" width="10" height="42" rx="5" fill="${INDIGO}"/><rect x="536" y="${381 + i * 58}" width="${[190, 150, 215][i]}" height="16" rx="8" fill="${NAVY}" fill-opacity="0.6"/>`; });
    s += sh(`<circle cx="262" cy="180" r="74" fill="${AMBER}"/>`) + star(262, 184, 1.45, NAVY);
    return s;
  })(),
  "salon-staff-commission": (() => {
    // Three people with what each one's visits come to.
    let s = sh(`<rect x="380" y="130" width="520" height="430" rx="34" fill="#fff"/>`);
    [[AMBER, 230, "40%"], [SALMON, 160, "35%"], [GREEN, 110, "£5"]].forEach(([f, w, t], i) => {
      const y = 215 + i * 130;
      s += person(460, y, 46, f) + `<rect x="535" y="${y - 22}" width="230" height="44" rx="22" fill="${NAVY}" fill-opacity="0.1"/><rect x="535" y="${y - 22}" width="${w}" height="44" rx="22" fill="${INDIGO}"/>`;
      s += `<text x="830" y="${y + 14}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="38" fill="${NAVY}">${t}</text>`;
    });
    s += sh(`<circle cx="320" cy="250" r="80" fill="${INDIGO}"/>`) + `<text x="320" y="274" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="64" fill="#fff">%</text>`;
    s += sh(`<circle cx="940" cy="500" r="52" fill="${AMBER}"/>`) + `<path d="M918 502 l15 15 l30 -33" stroke="${NAVY}" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  })(),
  "share-booking-notifications-with-team": (() => {
    // One booking email, and copies on their way to two colleagues.
    const mail = (x, y, w, h, f) => sh(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="24" fill="${f}"/>`) + `<path d="M${x + 20} ${y + 22} L${x + w / 2} ${y + h * 0.56} L${x + w - 20} ${y + 22}" stroke="${f === INDIGO ? "#fff" : NAVY}" stroke-opacity="0.6" stroke-width="12" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    let s = `<g stroke="${NAVY}" stroke-width="9" stroke-dasharray="4 22" stroke-linecap="round" fill="none"><path d="M600 300 C700 260 740 220 810 215"/><path d="M600 400 C700 440 740 470 810 475"/></g>`;
    s += mail(280, 230, 330, 230, INDIGO) + mail(690, 150, 150, 104, "#fff") + mail(690, 440, 150, 104, "#fff");
    s += person(925, 235, 72, AMBER) + person(935, 485, 78, SALMON);
    s += sh(`<circle cx="605" cy="235" r="46" fill="${GREEN}"/>`) + `<path d="M585 237 l14 14 l27 -30" stroke="#fff" stroke-width="11" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  })(),
  "google-analytics": (() => {
    // Visits as bars, with the ones that became bookings marked.
    let s = sh(`<rect x="340" y="130" width="600" height="430" rx="32" fill="#fff"/>`);
    s += `<path d="M390 500 H890" stroke="${NAVY}" stroke-width="8" stroke-linecap="round"/>`;
    [[405, 90, SALMON], [505, 150, INDIGO], [605, 125, SALMON], [705, 215, INDIGO], [805, 285, AMBER]].forEach(([x, h, f]) => { s += `<path d="M${x} 496 v${-h + 16} a16 16 0 0 1 16 -16 h38 a16 16 0 0 1 16 16 v${h - 16} z" fill="${f}"/>`; });
    s += `<path d="M440 350 L540 285 L640 315 L750 225" stroke="${NAVY}" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    [[440, 350], [540, 285], [640, 315], [750, 225]].forEach(([x, y]) => { s += `<circle cx="${x}" cy="${y}" r="13" fill="#fff" stroke="${NAVY}" stroke-width="8"/>`; });
    s += sh(`<circle cx="840" cy="165" r="60" fill="${GREEN}"/>`) + `<path d="M815 167 l17 17 l34 -37" stroke="#fff" stroke-width="14" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
    s += sh(`<path d="M260 300 l118 46 -48 20 34 48 -28 20 -34 -48 -32 42 z" fill="${AMBER}"/>`);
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
