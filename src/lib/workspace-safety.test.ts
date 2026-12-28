import { describe, expect, it } from "vitest";
import { assessIdentity } from "./workspace-safety";
import { roleCan } from "./staff-roles";

describe("booking identity screening", () => {
  it.each([
    "AdobeForms", "ad\u200bоbe", "Ｍｉｃｒｏｓｏｆｔ", "Pay-Pal", "d0cu-sign",
    "Office 365", "Open a shared document here.",
    "verify-your-account", "Invoice", "view your document", "secure login",
  ])("blocks public workspace impersonation and prompts in %s", (name) => {
    expect(assessIdentity("workspace", ["Consulting", name])).toMatchObject({ block: true });
  });
  it("flags signup and legitimate branded class names for review", () => {
    expect(assessIdentity("signup", ["Verify your account"])).toMatchObject({ block: false });
    expect(assessIdentity("service", ["Microsoft Excel training", "Invoice basics"])).toMatchObject({ block: false });
    expect(assessIdentity("service", ["Microsoft Excel training", "Unpaid invoice"])).toMatchObject({ block: true });
    expect(assessIdentity("service", ["PayPal invoice"])).toMatchObject({ block: true });
  });
  it("permits ordinary scheduling and document services", () => {
    for (const name of ["Sam’s hair studio", "Document editing", "Accountancy", "Acme Invoicing", "Yoga 365"]) {
      expect(assessIdentity("workspace", [name])).toBeNull();
    }
  });
  it("lets invoices speak of invoices, and stops prompts on them", () => {
    for (const text of ["Please pay this invoice within 14 days", "Unpaid invoices cost 2% a month", "Pay by PayPal: hello@glow.example", "12 High Street\nLondon"]) {
      expect(assessIdentity("invoice", [text])).toBeNull();
    }
    expect(assessIdentity("invoice", ["Verify your account to pay"])).toMatchObject({ block: true });
    expect(assessIdentity("invoice", ["Microsoft renewal"])).toMatchObject({ block: false });
  });
  it("limits suspension and restoration to platform owners", () => {
    expect(roleCan("owner", "customers.suspend")).toBe(true);
    for (const role of ["support", "finance", "operations", "analyst", null] as const) {
      expect(roleCan(role, "customers.suspend")).toBe(false);
    }
  });
});
