import { describe, expect, it } from "vitest";
import { COLORS } from "@/app/app/settings/tools/colors";
import { normalizeHex, parseDesign, readableAccent, resolveDesign } from "./booking-design";

const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};

describe("resolveDesign", () => {
  it("draws Classic on Free whatever was saved", () => {
    expect(resolveDesign({ template: "bold", font: "serif" }, "free").template.id).toBe("classic");
  });
  it("uses the template's defaults where nothing was chosen", () => {
    const d = resolveDesign({ template: "editorial" }, "pro");
    expect([d.font, d.corners, d.layout, d.cover]).toEqual(["serif", "sharp", "list", "none"]);
  });
  it("keeps chosen options and ignores unknown ones", () => {
    const d = resolveDesign({ template: "bold", font: "rounded", cover: "lasers" as never }, "pro");
    expect(d.font).toBe("rounded");
    expect(d.cover).toBe("gradient");
  });
  it("falls back from Studio after Team ends, and only Team shows the team", () => {
    expect(resolveDesign({ template: "studio" }, "pro").template.id).toBe("classic");
    expect(resolveDesign({ template: "studio" }, "team").showTeam).toBe(true);
    expect(resolveDesign({ template: "bold", showTeam: true }, "pro").showTeam).toBe(false);
  });
});

describe("parseDesign", () => {
  it("refuses a template the plan doesn't include", () => {
    expect(parseDesign(form({ template: "studio" }), "pro")).toEqual({ error: "The Studio template needs the Team plan." });
    expect(parseDesign(form({ template: "nope" }), "team")).toEqual({ error: "Choose a template." });
  });
  it("reads options and drops bad values", () => {
    const r = parseDesign(form({ template: "soft", font: "serif", corners: "wobbly", showTeam: "on" }), "pro");
    expect(r).toEqual({ design: { template: "soft", font: "serif", corners: undefined, layout: undefined, cover: undefined, showTeam: false } });
  });
});

describe("colour", () => {
  it("normalises hex codes", () => {
    expect(normalizeHex("3b35e1")).toBe("#3B35E1");
    expect(normalizeHex("#fff")).toBeNull();
    expect(normalizeHex("red")).toBeNull();
  });
  it("keeps white text readable", () => {
    for (const c of COLORS) expect(readableAccent(c)).toBe(true);
    expect(readableAccent("#FFE066")).toBe(false);
  });
});
