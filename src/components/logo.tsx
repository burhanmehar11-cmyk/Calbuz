/**
 * CalBuz logo: a rounded calendar tile with two binder rings, one accent
 * "booked" slot, and three short buzz lines. Flat, two colours.
 */
export function LogoMark({ size = 32, onDark = false }: { size?: number; onDark?: boolean }) {
  const tile = onDark ? "#ffffff" : "#0A64F5";
  const inner = onDark ? "#0A64F5" : "#ffffff";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="4" y="9" width="34" height="33" rx="8" fill={tile} />
      <rect x="11" y="5" width="4" height="9" rx="2" fill={onDark ? "#ffffff" : "#0B2545"} />
      <rect x="27" y="5" width="4" height="9" rx="2" fill={onDark ? "#ffffff" : "#0B2545"} />
      <g fill={inner} opacity="0.95">
        <rect x="10" y="19" width="6" height="6" rx="1.5" />
        <rect x="18" y="19" width="6" height="6" rx="1.5" />
        <rect x="10" y="28" width="6" height="6" rx="1.5" />
        <rect x="18" y="28" width="6" height="6" rx="1.5" />
        <rect x="26" y="28" width="6" height="6" rx="1.5" />
      </g>
      <rect x="26" y="19" width="6" height="6" rx="1.5" fill="#FFB020" />
      <g stroke="#FFB020" strokeWidth="2.6" strokeLinecap="round" fill="none">
        <path d="M36.5 5.5 Q37.6 3.4 37.4 1.6" />
        <path d="M40 8 Q42.4 6.2 43.6 4.2" />
        <path d="M41.4 12.6 Q43.8 12.4 45.8 11.2" />
      </g>
    </svg>
  );
}

export function Logo({ size = 28, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" aria-label="CalBuz">
      <LogoMark size={size} onDark={onDark} />
      <span
        className="font-extrabold tracking-[-0.02em]"
        style={{ fontSize: size * 0.72, lineHeight: 1 }}
        aria-hidden="true"
      >
        <span className={onDark ? "text-white" : "text-ink"}>Cal</span>
        <span className={onDark ? "text-accent" : "text-brand"}>Buz</span>
      </span>
    </span>
  );
}
