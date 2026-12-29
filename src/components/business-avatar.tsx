import Image from "next/image";

export function BusinessAvatar({ name, logoId, size = 56 }: { name: string; logoId?: string | null; size?: number }) {
  if (logoId) return (
    <Image src={`/api/logos/${logoId}`} unoptimized width={size} height={size} alt={name}
      className="shrink-0 rounded-[22%] border border-line bg-white object-contain p-0.5"
      style={{width:size,height:size}}/>
  );
  // From words, not signs: "Glow & Go" is GG.
  const words = name.split(/\s+/).map((w) => w.match(/[\p{L}\p{N}]/u)?.[0]).filter(Boolean);
  const initials = words.slice(0, 2).join("").toUpperCase() || [...name.trim()][0];
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand"
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}
