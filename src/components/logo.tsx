/**
 * CalBuz mark: a rounded tile holding an open "C" ring with one accent dot
 * in its opening, the booked moment. Two colours, no detail lost at 16px.
 */
export function LogoMark({ size = 32, onDark = false }: { size?: number; onDark?: boolean }) {
  const id = onDark ? "cb-tile-dark" : "cb-tile";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={onDark ? "#FFFFFF" : "#2F7DFF"} />
          <stop offset="1" stopColor={onDark ? "#EAF1FF" : "#0650CC"} />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill={`url(#${id})`} />
      <path
        d="M31.66 17.57 A10 10 0 1 0 31.66 30.43"
        fill="none"
        stroke={onDark ? "#0A64F5" : "#FFFFFF"}
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      <circle cx="35.6" cy="24" r="3.3" fill="#FFB020" />
    </svg>
  );
}

export function Logo({ size = 28, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label="CalBuz">
      <LogoMark size={size} onDark={onDark} />
      <span
        className={`font-bold tracking-[-0.045em] ${onDark ? "text-white" : "text-ink"}`}
        style={{ fontSize: size * 0.78, lineHeight: 1 }}
        aria-hidden="true"
      >
        calbuz
      </span>
    </span>
  );
}
