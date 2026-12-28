import { describe, expect, it } from "vitest";
import { drawableInitials, drawableName } from "./brand-image";

describe("names in generated images", () => {
  it("keeps Latin names and drops emoji", () => {
    expect(drawableName("Glow & Go Salon ✨")).toBe("Glow & Go Salon");
    expect(drawableName("Café Zoë No. 1")).toBe("Café Zoë No. 1");
    expect(drawableName("Łódź Barbers")).toBe("Łódź Barbers");
  });
  it("leaves out names it can't shape", () => {
    for (const name of ["صالون الجمال", "ग्लो सैलून", "美容室", "Salon جمال", "✨", "  ", "—"]) expect(drawableName(name), name).toBeNull();
  });
  it("takes initials from the first two words", () => {
    expect(drawableInitials("glow salon & spa")).toBe("GS");
    expect(drawableInitials("(Bright) Minds")).toBe("BM");
    expect(drawableInitials("Zoë")).toBe("Z");
    expect(drawableInitials("صالون")).toBeNull();
  });
});
