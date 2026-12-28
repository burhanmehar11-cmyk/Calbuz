import { describe, expect, it } from "vitest";
import { googleTag, normalizeGaId, normalizePixelId, normalizeRedirectUrl, redirectTarget, withoutDetails } from "./after-booking";

describe("normalizeGaId", () => {
  it("accepts GA4 and Ads tags", () => {
    expect(normalizeGaId(" g-abc123xyz ")).toBe("G-ABC123XYZ");
    expect(normalizeGaId("AW-123456789")).toBe("AW-123456789");
    expect(normalizeGaId("aw-123456789/AbC_d-Ef")).toBe("AW-123456789/AbC_d-Ef");
    expect(googleTag("AW-123456789/AbC_d-Ef")).toEqual({ tag: "AW-123456789", sendTo: "AW-123456789/AbC_d-Ef" });
    expect(googleTag("G-ABC123")).toEqual({ tag: "G-ABC123", sendTo: null });
    expect(normalizeGaId("")).toBeNull();
  });
  it("rejects anything else", () => {
    expect(normalizeGaId("UA-1234-1")).toBe("invalid");
    expect(normalizeGaId("G-1\"><script>")).toBe("invalid");
  });
});

describe("normalizeRedirectUrl", () => {
  it("accepts public https pages", () => {
    expect(normalizeRedirectUrl("https://example.com/thanks")).toBe("https://example.com/thanks");
    expect(normalizeRedirectUrl("  ")).toBeNull();
  });
  it("rejects other schemes, local hosts and credentials", () => {
    for (const bad of ["http://example.com", "javascript:alert(1)", "https://localhost/x", "https://10.0.0.1/", "https://a:b@example.com", "nope"]) {
      expect(normalizeRedirectUrl(bad)).toBe("invalid");
    }
  });
});

describe("redirectTarget", () => {
  const d = {
    code: "AB12",
    startAt: new Date("2026-12-20T10:00:00Z"),
    endAt: new Date("2026-12-20T10:30:00Z"),
    service: "Haircut",
    status: "confirmed",
    clientName: "Sara",
    clientEmail: null,
  };
  it("keeps the URL as is without details", () => {
    expect(redirectTarget("https://example.com/t?x=1", false, d)).toBe("https://example.com/t?x=1");
  });
  it("adds the booking's details", () => {
    const url = new URL(redirectTarget("https://example.com/t?x=1", true, d));
    expect(url.searchParams.get("x")).toBe("1");
    expect(url.searchParams.get("booking_code")).toBe("AB12");
    expect(url.searchParams.get("start")).toBe("2026-12-20T10:00:00.000Z");
    expect(url.searchParams.get("name")).toBe("Sara");
    expect(url.searchParams.has("email")).toBe(false);
  });
});

describe("normalizePixelId", () => {
  it("accepts a pixel ID with spaces", () => expect(normalizePixelId(" 1234 5678 9012 345 ")).toBe("123456789012345"));
  it("turns it off when empty", () => expect(normalizePixelId("  ")).toBeNull());
  it("refuses anything else", () => {
    expect(normalizePixelId("fbq('init')")).toBe("invalid");
    expect(normalizePixelId("12345")).toBe("invalid");
  });
});

describe("withoutDetails", () => {
  const page = "https://www.calbuz.com/studio/intro";
  it("takes a name and email out of an address and keeps the rest", () => {
    expect(withoutDetails(`${page}?utm_source=news&name=Ada+Quill&email=ada%40example.com&staff=7#times`)).toBe(`${page}?utm_source=news&staff=7#times`);
    expect(withoutDetails(`${page}?name=Ada`)).toBe(page);
  });
  it("takes out an email address under any other name", () => {
    expect(withoutDetails(`${page}?ref=ada%40example.com&utm_campaign=winter`)).toBe(`${page}?utm_campaign=winter`);
    expect(withoutDetails(`${page}?utm_content=for+ada%40example.com&utm_content=b`)).toBe(page);
  });
  it("says when there is nothing to take out", () => {
    for (const a of [page, `${page}?gclid=abc&start=2026-12-28T10%3A00%3A00.000Z`, `${page}?firstname=x`, `${page}?at=@`]) expect(withoutDetails(a)).toBeNull();
  });
});
