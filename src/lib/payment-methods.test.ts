import { describe, expect, it } from "vitest";
import { cleanMethod, copyValue, displayValue, kindsFor, payUrl, sniffImage } from "./payment-methods";

const ok = (r: ReturnType<typeof cleanMethod>) => {
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("cleanMethod", () => {
  it("reads PayPal.me links and names", () => {
    expect(ok(cleanMethod({ kind: "paypal_me", value: "https://www.paypal.me/SanaSalon" })).value).toBe("SanaSalon");
    expect(ok(cleanMethod({ kind: "paypal_me", value: "paypal.me/sana-salon/" })).value).toBe("sana-salon");
    expect(ok(cleanMethod({ kind: "paypal_me", value: "SanaSalon" })).label).toBe("PayPal.me");
    expect(cleanMethod({ kind: "paypal_me", value: "https://evil.example/x" })).toHaveProperty("error");
  });

  it("takes only Stripe Payment Links, without their query", () => {
    expect(ok(cleanMethod({ kind: "stripe_link", value: "https://buy.stripe.com/test_abc123?foo=1" })).value).toBe(
      "https://buy.stripe.com/test_abc123",
    );
    expect(cleanMethod({ kind: "stripe_link", value: "https://buy.stripe.com.evil.io/x" })).toHaveProperty("error");
    expect(cleanMethod({ kind: "stripe_link", value: "http://buy.stripe.com/x" })).toHaveProperty("error");
  });

  it("stores wallet numbers in E.164 and needs the account name", () => {
    expect(ok(cleanMethod({ kind: "jazzcash", value: "0300 1234567", accountName: "Sana Malik" })).value).toBe("+923001234567");
    expect(cleanMethod({ kind: "jazzcash", value: "0300 1234567" })).toHaveProperty("error");
    expect(cleanMethod({ kind: "easypaisa", value: "042 1234567", accountName: "Sana" })).toHaveProperty("error");
    expect(ok(cleanMethod({ kind: "nayapay", value: "Sana@NayaPay", accountName: "Sana" })).value).toBe("sana@nayapay");
  });

  it("groups IBANs and keeps plain account numbers", () => {
    const iban = ok(cleanMethod({ kind: "bank", label: "Meezan Bank", value: "pk36scbl0000001123456702", accountName: "Sana" }));
    expect(iban.value).toBe("PK36 SCBL 0000 0011 2345 6702");
    expect(iban.label).toBe("Meezan Bank");
    expect(cleanMethod({ kind: "bank", value: "123", accountName: "Sana" })).toHaveProperty("error");
    expect(ok(cleanMethod({ kind: "raast", value: "PK36 SCBL 0000 0011 2345 6702", accountName: "Sana" })).value).toBe(
      "PK36SCBL0000001123456702",
    );
  });

  it("needs https and a label for other links", () => {
    expect(cleanMethod({ kind: "link", value: "https://wise.com/pay/me/sana" })).toHaveProperty("error");
    expect(ok(cleanMethod({ kind: "link", label: "Pay with Wise", value: "https://wise.com/pay/me/sana" })).label).toBe("Pay with Wise");
    expect(cleanMethod({ kind: "link", label: "x", value: "javascript:alert(1)" })).toHaveProperty("error");
    expect(cleanMethod({ kind: "nope", value: "x" })).toHaveProperty("error");
  });
});

describe("pay links", () => {
  const opts = { amountMinor: 2550, currency: "USD", bookingCode: 4821, email: "a@b.co" };
  it("adds the amount to PayPal.me only in currencies PayPal takes", () => {
    expect(payUrl("paypal_me", "sana", opts)).toBe("https://paypal.me/sana/25.5USD");
    expect(payUrl("paypal_me", "sana", { ...opts, currency: "PKR", amountMinor: 50000 })).toBe("https://paypal.me/sana");
  });
  it("tags Stripe links with the booking code", () => {
    const u = new URL(payUrl("stripe_link", "https://buy.stripe.com/abc", opts)!);
    expect(u.searchParams.get("client_reference_id")).toBe("calbuz-4821");
    expect(u.searchParams.get("prefilled_email")).toBe("a@b.co");
  });
  it("has no link for wallets and shows local numbers", () => {
    expect(payUrl("jazzcash", "+923001234567", opts)).toBeNull();
    expect(displayValue("jazzcash", "+923001234567")).toBe("0300 1234567");
    expect(copyValue("jazzcash", "+923001234567")).toBe("03001234567");
    expect(copyValue("bank", "PK36 SCBL 0000 0011 2345 6702")).toBe("PK36SCBL0000001123456702");
  });
  it("lists local wallets first for Pakistan only", () => {
    expect(kindsFor("PK")[0]).toBe("jazzcash");
    expect(kindsFor("GB")).not.toContain("jazzcash");
  });
});

describe("sniffImage", () => {
  it("knows images by their bytes", () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffImage(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
});
