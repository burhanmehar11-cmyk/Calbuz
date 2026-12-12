import Image from "next/image";

/**
 * Portrait photos (public/faces) used across the marketing pages. Example
 * people only: never shown as customers or with testimonials.
 */
const PHOTOS = {
  aisha: "/faces/aisha.webp",
  claire: "/faces/claire.webp",
  james: "/faces/james.webp",
  nadia: "/faces/nadia.webp",
  sophie: "/faces/sophie.webp",
} as const;

export type PhotoName = keyof typeof PHOTOS;

/**
 * Illustrated people for the marketing pages: flat SVG, no photos.
 * Each preset varies skin tone, hair and background so groups look diverse.
 */

type Hair = "short" | "long" | "bun" | "curly" | "hijab" | "bald" | "fade" | "bob";

interface Face {
  bg: string;
  skin: string;
  hair: string;
  style: Hair;
  shirt: string;
  beard?: boolean;
  glasses?: boolean;
}

export const FACES = {
  sara: { bg: "#ECEBFF", skin: "#F1C7A5", hair: "#3B2416", style: "long", shirt: "#3B35E1" },
  lucas: { bg: "#FFF3D6", skin: "#E8B48F", hair: "#6B4226", style: "short", shirt: "#0E0F17", beard: true },
  amara: { bg: "#E3F6EE", skin: "#7A4A2C", hair: "#1B1210", style: "curly", shirt: "#FFB020" },
  hira: { bg: "#F3E8FF", skin: "#D9A27E", hair: "#2B1A12", style: "hijab", shirt: "#7C3AED" },
  kenji: { bg: "#E0F2FE", skin: "#EFC9A0", hair: "#111111", style: "fade", shirt: "#12805C", glasses: true },
  maya: { bg: "#FFE4E6", skin: "#C98B63", hair: "#4A2B1A", style: "bun", shirt: "#DB2777" },
  omar: { bg: "#ECEBFF", skin: "#B97A55", hair: "#1F1410", style: "short", shirt: "#2C26C4", beard: true },
  lena: { bg: "#FEF9C3", skin: "#F6D2B8", hair: "#C9A15A", style: "bob", shirt: "#0E0F17", glasses: true },
  david: { bg: "#E3F6EE", skin: "#8D5A3B", hair: "#0F0B09", style: "bald", shirt: "#3B35E1", beard: true },
} satisfies Record<string, Face>;

export type FaceName = keyof typeof FACES | PhotoName;

function HairBack({ f }: { f: Face }) {
  switch (f.style) {
    case "long":
      return <path d="M14 30c0-12 7-19 18-19s18 7 18 19v20H14z" fill={f.hair} />;
    case "curly":
      return (
        <g fill={f.hair}>
          {[
            [18, 22], [24, 15], [32, 12], [40, 15], [46, 22], [48, 31], [16, 31], [20, 39], [44, 39],
          ].map(([cx, cy]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={7} />
          ))}
        </g>
      );
    case "hijab":
      return <path d="M12 34c0-13 9-22 20-22s20 9 20 22v18H12z" fill={f.hair} />;
    case "bob":
      return <path d="M15 31c0-11 7-18 17-18s17 7 17 18v8c0 2-2 3-4 3H19c-2 0-4-1-4-3z" fill={f.hair} />;
    default:
      return null;
  }
}

function HairFront({ f }: { f: Face }) {
  switch (f.style) {
    case "short":
      return <path d="M20 26c1-8 6-12 12-12s11 4 12 12c-3-3-7-5-12-5s-9 2-12 5z" fill={f.hair} />;
    case "fade":
      return <path d="M20 25c1-7 6-11 12-11s11 4 12 11c-2-1-6-3-12-3s-10 2-12 3z" fill={f.hair} />;
    case "long":
    case "bob":
      return <path d="M19 28c1-9 6-14 13-14s12 5 13 14c-5-1-9-5-11-9-3 5-9 8-15 9z" fill={f.hair} />;
    case "bun":
      return (
        <g fill={f.hair}>
          <circle cx="32" cy="10" r="6" />
          <path d="M20 27c1-8 6-13 12-13s11 5 12 13c-3-3-7-5-12-5s-9 2-12 5z" />
        </g>
      );
    case "hijab":
      return <path d="M19 30c0-9 6-15 13-15s13 6 13 15c-2-4-7-7-13-7s-11 3-13 7z" fill={f.hair} opacity="0.92" />;
    default:
      return null;
  }
}

export function Avatar({
  name,
  size = 48,
  ring = false,
  className = "",
}: {
  name: FaceName;
  size?: number;
  ring?: boolean;
  className?: string;
}) {
  if (name in PHOTOS) {
    return (
      <Image
        src={PHOTOS[name as PhotoName]}
        alt=""
        width={size}
        height={size}
        sizes={`${size}px`}
        className={`shrink-0 rounded-full bg-tint object-cover ${ring ? "ring-2 ring-white" : ""} ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  const f: Face = FACES[name as keyof typeof FACES];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={`Illustration of ${name}`}
      className={`shrink-0 rounded-full ${ring ? "ring-2 ring-white" : ""} ${className}`}
    >
      <circle cx="32" cy="32" r="32" fill={f.bg} />
      <HairBack f={f} />
      {/* shoulders */}
      <path d="M10 64c2-11 11-17 22-17s20 6 22 17z" fill={f.shirt} />
      {/* neck */}
      <rect x="27" y="38" width="10" height="10" rx="4" fill={f.skin} />
      {/* head */}
      <ellipse cx="32" cy="30" rx="12" ry="13.5" fill={f.skin} />
      {f.style === "hijab" ? <path d="M18 34c2 9 7 14 14 14s12-5 14-14l3 14H15z" fill={f.hair} /> : null}
      {f.beard ? <path d="M21 31c1 9 5 13 11 13s10-4 11-13c-2 4-6 6-11 6s-9-2-11-6z" fill={f.hair} /> : null}
      {/* face */}
      <circle cx="27.5" cy="30" r="1.4" fill="#1F2937" />
      <circle cx="36.5" cy="30" r="1.4" fill="#1F2937" />
      <path d="M28 36c2 2 6 2 8 0" stroke="#1F2937" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      <ellipse cx="24.5" cy="34" rx="2" ry="1.2" fill="#F87171" opacity="0.25" />
      <ellipse cx="39.5" cy="34" rx="2" ry="1.2" fill="#F87171" opacity="0.25" />
      {f.glasses ? (
        <g stroke="#1F2937" strokeWidth="1.3" fill="none">
          <circle cx="27.5" cy="30" r="3.6" />
          <circle cx="36.5" cy="30" r="3.6" />
          <path d="M31.1 30h1.8" />
        </g>
      ) : null}
      <HairFront f={f} />
    </svg>
  );
}

export function AvatarStack({ names, size = 32 }: { names: FaceName[]; size?: number }) {
  return (
    <span className="flex shrink-0 -space-x-2">
      {names.map((n) => (
        <Avatar key={n} name={n} size={size} ring />
      ))}
    </span>
  );
}
