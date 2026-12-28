import { describe, expect, it } from "vitest";
import { cleanRoom, readNeeds } from "./rooms";

const form = (entries: [string, string][]) => {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
};

describe("rooms and equipment", () => {
  it("needs a name and how many there are", () => {
    expect(cleanRoom({ name: "  Treatment   room ", quantity: "2" })).toEqual({ name: "Treatment room", quantity: 2 });
    expect(cleanRoom({ name: " ", quantity: "1" })).toHaveProperty("error");
    for (const quantity of ["", "0", "100", "1.5", "x", null]) expect(cleanRoom({ name: "Room", quantity })).toHaveProperty("error");
  });

  it("reads what was ticked, and how many", () => {
    const offered = [{ id: "a", max: 1 }, { id: "b", max: 3 }, { id: "c", max: 3 }];
    expect(readNeeds(offered, form([["needs", "a"], ["needed:a", "9"], ["needs", "b"], ["needed:b", "2"], ["needs", "gone"], ["needed:c", "3"]]))).toEqual({ needs: [{ id: "a", needed: 1 }, { id: "b", needed: 2 }], wrong: undefined });
    expect(readNeeds(offered, form([["needs", "b"]])).needs).toEqual([{ id: "b", needed: 1 }]);
    for (const n of ["4", "0.5", "-1", "x"]) expect(readNeeds(offered, form([["needs", "b"], ["needed:b", n]])).wrong?.id).toBe("b");
  });
});
