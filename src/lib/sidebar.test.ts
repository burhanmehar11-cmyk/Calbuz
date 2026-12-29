import { expect, it } from "vitest";
import { navCookie, openGroups } from "./sidebar";

it("remembers which categories of the menu were left open", () => {
  expect(navCookie(["sales", "tools"])).toMatch(/^calbuz_nav=tools\.sales;/);
  expect(openGroups("tools.sales")).toEqual(["tools", "sales"]);
  expect(openGroups("")).toEqual([]);
  expect(openGroups(undefined)).toEqual([]);
  expect(openGroups("nothing.<script>.care")).toEqual(["care"]);
});
