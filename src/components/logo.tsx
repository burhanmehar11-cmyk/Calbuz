/**
 * CalBuz logo, drawn from the brand kit artwork (CalBuz-C.svg).
 *
 * The C is 480 × 448 units. Its separate square (144 units, one unit "x")
 * is a booked time: it sits a quarter of its height below the top of the C
 * with a 22-unit gap to the upper arm. Don't redraw or restretch it.
 *
 * Colours follow the brand book: Indigo C with Ink lettering on light
 * surfaces, Iris C with white lettering on dark ones, all white on Indigo.
 */

const C_PATH =
  "M164 0H277C297.4 0 314 16.6 314 37V84C314 104.4 297.4 121 277 121H199C158.7 121 126 153.7 126 194V253C126 293.3 158.7 326 199 326H292C319 326 337.5 311 347 288C351.6 276.8 360 271 372 271H456C470.8 271 481 282.2 480 297C473.8 381.3 402.6 448 316 448H164C73.43 448 0 374.57 0 284V164C0 73.43 73.43 0 164 0Z";

export type LogoTone = "auto" | "light" | "dark" | "reversed" | "mono";

const MARK_FILL: Record<LogoTone, string> = {
  // Follows the page theme: Indigo in light mode, Iris in dark mode.
  auto: "var(--color-brand)",
  light: "#3B35E1", // Indigo
  dark: "#AAA6FF", // Iris
  reversed: "#FFFFFF",
  mono: "#0E0F17", // Ink
};

const WORD_CLASS: Record<LogoTone, string> = {
  auto: "text-ink",
  light: "text-[#0E0F17]",
  dark: "text-white",
  reversed: "text-white",
  mono: "text-[#0E0F17]",
};

/** The standalone C. `size` is its height in px; keep it at 24 or more on screen. */
export function LogoMark({
  size = 32,
  tone = "auto",
  title,
}: {
  size?: number;
  tone?: LogoTone;
  /** Set when the C stands alone with no visible name next to it. */
  title?: string;
}) {
  return (
    <svg
      width={(size * 480) / 448}
      height={size}
      viewBox="0 0 480 448"
      className="shrink-0"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <g fill={MARK_FILL[tone]}>
        <path d={C_PATH} />
        <rect x="336" y="36" width="144" height="144" rx="36" />
      </g>
    </svg>
  );
}

/** "CalBuz" lettering in DM Sans Bold. Always one word, capital C and B. */
export function Wordmark({ size = 24, tone = "auto" }: { size?: number; tone?: LogoTone }) {
  return (
    <span
      className={`font-sans font-bold leading-none tracking-[-0.045em] ${WORD_CLASS[tone]}`}
      style={{ fontSize: size }}
      aria-hidden="true"
    >
      CalBuz
    </span>
  );
}

/**
 * The horizontal logo. `size` is the height of the C; the lettering and the
 * gap scale from it, so the proportions never change.
 */
export function Logo({
  size = 28,
  tone,
  onDark = false,
}: {
  size?: number;
  tone?: LogoTone;
  /** Shorthand for tone="dark", for surfaces that are dark in both themes. */
  onDark?: boolean;
}) {
  const t = tone ?? (onDark ? "dark" : "auto");
  return (
    <span role="img" aria-label="CalBuz" className="inline-flex items-center" style={{ gap: size * 0.15 }}>
      <LogoMark size={size} tone={t} />
      <Wordmark size={size * 1.1} tone={t} />
    </span>
  );
}
