"use client";

import { useT } from "./lang";

/** A plain select of IANA time zones, grouped by region. */
export function TimeZoneSelect({
  zones,
  id,
  name,
  value,
  defaultValue,
  onChange,
  className = "field",
}: {
  zones: string[];
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (tz: string) => void;
  className?: string;
}) {
  const t = useT();
  const groups = new Map<string, string[]>();
  for (const z of zones) {
    const region = z.includes("/") ? z.split("/")[0] : "Other";
    groups.set(region, [...(groups.get(region) ?? []), z]);
  }
  return (
    <select
      className={className}
      id={id}
      name={name}
      value={value}
      defaultValue={defaultValue}
      onChange={onChange ? (e) => onChange(e.target.value) : undefined}
    >
      {[...groups].map(([region, list]) => (
        <optgroup key={region} label={region === "Other" ? t("Other") : region}>
          {list.map((z) => (
            <option key={z} value={z}>
              {z.slice(z.indexOf("/") + 1).replace(/_/g, " ").replace(/\//g, " / ")}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
