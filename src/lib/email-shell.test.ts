import { describe, expect, it } from "vitest";
import { emailShell } from "./email-shell";

describe("emailShell", () => {
  const out = emailShell({
    origin: "https://www.calbuz.com",
    badge: { label: "Booking confirmed", tone: "good" },
    business: { name: "Glow <Salon>", logoUrl: null },
    heading: "You're booked",
    paragraphs: ["Steps:\n• One\n• Two"],
    rows: [["When", "Tue 3 PM"]],
    button: { label: "Manage", url: "https://www.calbuz.com/b/x?a=1&b=2" },
    note: "Calendar file attached.",
    footer: "Sent for Glow Salon by CalBuz.",
  });
  it("carries the CalBuz logo from the site", () => {
    expect(out.html).toContain('src="https://www.calbuz.com/brand/email-logo-white.png"');
    expect(out.html).toContain('src="https://www.calbuz.com/brand/email-logo.png"');
  });
  it("escapes what people typed", () => {
    expect(out.html).toContain("Glow &lt;Salon&gt;");
    expect(out.html).not.toContain("Glow <Salon>");
    expect(out.html).toContain("?a=1&amp;b=2");
  });
  it("shows the badge, rows, bullets and note", () => {
    for (const t of ["Booking confirmed", "Tue 3 PM", "One", "Two", "Calendar file attached."]) expect(out.html).toContain(t);
    expect(out.html).not.toContain("• One");
  });
  it("is the business's own on white label", () => {
    const own = emailShell({
      origin: "https://www.calbuz.com",
      brand: { name: "Glow <Salon>", color: "#0E7490", logoUrl: "https://www.calbuz.com/api/logos/1?format=png", url: "https://book.glow.example", address: "1 High St" },
      badge: { label: "Booking confirmed", tone: "good" },
      heading: "You're booked",
      paragraphs: ["See you soon."],
      button: { label: "Manage", url: "https://book.glow.example/b/x" },
      footer: "You're getting this because of a booking with Glow.",
    });
    for (const version of [own.html.replace(/https:\/\/www\.calbuz\.com\/api\/logos\/[^"]+/g, ""), own.text]) expect(version.toLowerCase()).not.toContain("calbuz");
    expect(own.html).toContain("Glow &lt;Salon&gt;");
    expect(own.html).toContain("https://book.glow.example");
    expect(own.html.toUpperCase()).toContain("#0E7490");
    expect(own.text).toContain("Manage: https://book.glow.example/b/x");
  });
  it("has a plain-text version", () => {
    expect(out.text).toContain("You're booked");
    expect(out.text).toContain("When: Tue 3 PM");
    expect(out.text).toContain("Manage: https://www.calbuz.com/b/x?a=1&b=2");
  });
});
