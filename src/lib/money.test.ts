import { describe, expect, it } from "vitest";
import { formatMoney } from "./money";

describe("formatMoney", () => {
  it("leaves out cents that are nothing", () => {
    expect(formatMoney(5000, "GBP")).toBe("£50");
    expect(formatMoney(5050, "GBP")).toBe("£50.50");
    expect(formatMoney(250000, "PKR")).toBe("Rs 2,500");
  });
  it("keeps them in a column of figures", () => {
    expect(formatMoney(5000, "GBP", true)).toBe("£50.00");
    expect(formatMoney(250000, "PKR", true)).toBe("Rs 2,500.00");
    expect(formatMoney(5000, "JPY", true)).toBe("¥5,000");
  });
});
