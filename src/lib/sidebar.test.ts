import { expect, it } from "vitest";
import { navCookie, openGroups } from "./sidebar";

it("remembers which categories of the menu were left open", () => {
  expect(navCookie(["money", "setup"])).toMatch(/^calbuz_nav=setup\.money;/);
  expect(openGroups("setup.money")).toEqual(["setup", "money"]);
  expect(openGroups("")).toEqual([]);
  expect(openGroups(undefined)).toEqual([]);
  expect(openGroups("nothing.<script>.grow")).toEqual(["grow"]);
});
