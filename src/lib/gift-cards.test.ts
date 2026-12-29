import { describe, expect, it } from "vitest";
import { cleanGiftCode, GIFT_LETTERS, giftOffered, giftPart, giftSplit, giftState, hasWebAddress, monthsLabel, monthsLater, readGiftAmount, readGiftSettings, suggestAmounts, withGift, withoutGift } from "./gift-cards";

const money = (paymentStatus: "none" | "due" | "pay_at_visit" | "deposit_paid" | "paid", amountDueMinor: number, amountPaidMinor = 0, giftMinor = 0) => ({ paymentStatus, amountDueMinor, amountPaidMinor, giftMinor });
const form = (values: [string, string][]) => {
  const fd = new FormData();
  for (const [k, v] of values) fd.append(k, v);
  return fd;
};

describe("a code", () => {
  it("is read however it's typed", () => {
    expect(cleanGiftCode(" abcd efgh–jkmn ")).toBe("ABCD-EFGH-JKMN");
    expect(cleanGiftCode("ABCDEFGHJKMN")).toBe("ABCD-EFGH-JKMN");
    expect(cleanGiftCode("ABCD-EFGH-JKM")).toBeNull();
    expect(cleanGiftCode("ABCD-EFGH-JKM0")).toBeNull();
    expect(cleanGiftCode(null)).toBeNull();
  });
  it("has nothing that looks like something else", () => {
    expect(GIFT_LETTERS).toHaveLength(31);
    expect(GIFT_LETTERS).not.toMatch(/[01ILO]/);
  });
});

describe("what a card is", () => {
  const card = { status: "active" as const, balanceMinor: 500, endsOn: "2027-03-31" };
  it("works to the end of its last day", () => {
    expect(giftState(card, "2027-03-31")).toBe("active");
    expect(giftState(card, "2027-04-01")).toBe("over");
    expect(giftState({ ...card, endsOn: null }, "2099-01-01")).toBe("active");
    expect(giftState({ ...card, balanceMinor: 0 }, "2099-01-01")).toBe("used");
    expect(giftState({ ...card, status: "ordered", balanceMinor: 0 }, "2027-01-01")).toBe("ordered");
  });
  it("ends on the same day of a later month", () => {
    expect(monthsLater("2026-12-28", 12)).toBe("2027-12-28");
    expect(monthsLater("2026-08-31", 6)).toBe("2027-02-28");
    expect(monthsLater("2026-10-15", 24)).toBe("2028-10-15");
    expect(monthsLater("2027-08-31", 6)).toBe("2028-02-29");
    expect([6, 12, 24].map((m) => monthsLabel(m))).toEqual(["6 months", "1 year", "2 years"]);
  });
});

describe("paying with a card", () => {
  it("takes no more than the booking costs or the card holds", () => {
    expect(giftPart(5000, 8000)).toBe(5000);
    expect(giftPart(5000, 3000)).toBe(3000);
    expect(giftPart(5000, 8000, 6000)).toBe(2000);
    expect(giftPart(5000, 8000, 9000)).toBe(0);
  });
  it("covers everything", () => {
    expect(withGift(money("due", 8000), 8000, 8000)).toEqual({ paymentStatus: "paid", amountPaidMinor: 8000, giftMinor: 8000 });
    expect(withGift(money("pay_at_visit", 8000), 8000, 8000).paymentStatus).toBe("paid");
    // A deposit was asked for, and the card covers the whole price.
    expect(withGift(money("due", 2000), 8000, 8000).paymentStatus).toBe("paid");
  });
  it("covers a part", () => {
    expect(withGift(money("due", 8000), 8000, 5000)).toEqual({ paymentStatus: "due", amountPaidMinor: 5000, giftMinor: 5000 });
    expect(withGift(money("pay_at_visit", 8000), 8000, 5000).paymentStatus).toBe("pay_at_visit");
    expect(withGift(money("due", 2000), 8000, 5000).paymentStatus).toBe("deposit_paid");
    expect(withGift(money("due", 2000), 8000, 1500).paymentStatus).toBe("due");
  });
  it("pays the rest after a deposit, and adds up over two cards", () => {
    const one = withGift(money("deposit_paid", 2000, 2000), 8000, 1000);
    expect(one).toEqual({ paymentStatus: "deposit_paid", amountPaidMinor: 3000, giftMinor: 1000 });
    expect(withGift({ ...one, amountDueMinor: 2000 }, 8000, 5000)).toEqual({ paymentStatus: "paid", amountPaidMinor: 8000, giftMinor: 6000 });
  });
  it("leaves a booking without payments alone", () => {
    expect(withGift(money("none", 0), 8000, 8000)).toEqual({ paymentStatus: "none", amountPaidMinor: 8000, giftMinor: 8000 });
    expect(withoutGift(money("none", 0, 8000, 8000), 8000, false)).toEqual({ paymentStatus: "none", amountPaidMinor: 0, giftMinor: 0 });
  });
});

describe("giving the money back", () => {
  it("undoes what the card paid", () => {
    expect(withoutGift(money("paid", 8000, 8000, 8000), 8000, false)).toEqual({ paymentStatus: "due", amountPaidMinor: 0, giftMinor: 0 });
    expect(withoutGift(money("paid", 8000, 8000, 8000), 8000, true).paymentStatus).toBe("pay_at_visit");
    expect(withoutGift(money("deposit_paid", 2000, 5000, 5000), 8000, true).paymentStatus).toBe("due");
  });
  it("keeps other money", () => {
    // 50 by card, 30 in cash.
    expect(withoutGift(money("paid", 8000, 8000, 5000), 8000, false)).toEqual({ paymentStatus: "due", amountPaidMinor: 3000, giftMinor: 0 });
    // The deposit came by bank, the rest from a card.
    expect(withoutGift(money("paid", 2000, 8000, 6000), 8000, false)).toEqual({ paymentStatus: "deposit_paid", amountPaidMinor: 2000, giftMinor: 0 });
  });
});

describe("the owner's choices", () => {
  it("reads amounts in the currency", () => {
    expect(readGiftAmount("25", "GBP")).toBe(2500);
    expect(readGiftAmount("2,500", "JPY")).toBe(2500);
    expect(readGiftAmount("0", "GBP")).toBeNull();
    expect(readGiftAmount("ten", "GBP")).toBeNull();
    expect(readGiftAmount("99999999999", "GBP")).toBeNull();
  });
  it("sorts them, drops doubles and empty ones", () => {
    const fd = form([["amount", "100"], ["amount", ""], ["amount", "25"], ["amount", "25.00"], ["other", "on"], ["months", "12"], ["note", "  One card  per visit "]]);
    expect(readGiftSettings(fd, "GBP")).toEqual({ amounts: [2500, 10000], other: true, months: 12, note: "One card per visit" });
    expect(readGiftSettings(form([["amount", "50"], ["months", "7"]]), "GBP")).toEqual({ amounts: [5000], other: false, months: null, note: null });
  });
  it("says what's wrong", () => {
    expect(readGiftSettings(form([["amount", ""]]), "GBP")).toEqual({ error: "Enter at least one amount." });
    expect(readGiftSettings(form([["amount", "50"], ["amount", "abc"]]), "GBP")).toEqual({ error: "“abc” isn’t an amount. Enter a number, like 50." });
  });
  it("suggests round amounts near the usual price", () => {
    expect(suggestAmounts([3500, 0, 2000, 9000], "GBP")).toEqual([5000, 10000, 20000]);
    expect(suggestAmounts([2000], "USD")).toEqual([2000, 5000, 10000]);
    expect(suggestAmounts([250000], "PKR")).toEqual([500000, 1000000, 2000000]);
    expect(suggestAmounts([3000], "JPY")).toEqual([5000, 10000, 20000]);
    expect(suggestAmounts([0], "GBP")).toEqual([]);
  });
  it("offers its amounts, and others in between if it wants", () => {
    const s = { amounts: [2500, 5000], other: false };
    expect(giftOffered(s, 5000)).toBe(true);
    expect(giftOffered(s, 3000)).toBe(false);
    expect(giftOffered({ ...s, other: true }, 3000)).toBe(true);
    expect(giftOffered({ ...s, other: true }, 1000)).toBe(false);
    expect(giftOffered({ ...s, other: true }, 60000)).toBe(false);
  });
});

describe("what the client is told before booking", () => {
  it("adds up for one visit", () => {
    expect(giftSplit(5000, 8000)).toEqual({ credit: 5000, toPay: 3000, due: 0 });
    expect(giftSplit(9000, 8000)).toEqual({ credit: 8000, toPay: 0, due: 0 });
    expect(giftSplit(0, 8000, 2000)).toEqual({ credit: 0, toPay: 8000, due: 2000 });
  });
  it("pays deposits first, visit by visit", () => {
    expect(giftSplit(1500, 8000, 2000)).toEqual({ credit: 1500, toPay: 6500, due: 500 });
    expect(giftSplit(5000, 8000, 2000)).toEqual({ credit: 5000, toPay: 3000, due: 0 });
    // Three visits of 80 with a deposit of 20 each: the card pays the first and 20 of the second.
    expect(giftSplit(10000, 8000, 2000, 3)).toEqual({ credit: 10000, toPay: 14000, due: 2000 });
  });
  it("matches what each visit then says", () => {
    let left = 10000;
    const visits = Array.from({ length: 3 }, () => {
      const part = giftPart(left, 8000);
      left -= part;
      return withGift(money("due", 2000), 8000, part);
    });
    expect(visits.map((v) => v.paymentStatus)).toEqual(["paid", "deposit_paid", "due"]);
    const split = giftSplit(10000, 8000, 2000, 3);
    expect(visits.reduce((sum, v) => sum + v.amountPaidMinor, 0)).toBe(split.credit);
    expect(visits.filter((v) => v.paymentStatus === "due").reduce((sum, v) => sum + 2000 - v.amountPaidMinor, 0)).toBe(split.due);
  });
});

describe("words on a card", () => {
  it("may not hold a web address", () => {
    for (const text of ["See https://example.test/x", "go to www.example.test", "visit Example.com now", "bit.ly/abc", "win.xyz!"]) expect(hasWebAddress(text), text).toBe(true);
  });
  it("may hold anything else", () => {
    for (const text of ["Happy birthday, Sam!", "See you at 5.30. Love, Ann", "Enjoy it...com on, you deserve it", "St. Ives trip", "Dr.Lee says hi", "For Mum.Committed to fun", "10.50 off"]) expect(hasWebAddress(text), text).toBe(false);
  });
});
