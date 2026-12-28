import { describe, expect, it } from "vitest";
import { canReview, cleanReview, cleanWords, MAX_REVIEW, placeName, publicName, starText } from "./reviews";

const now = new Date("2026-12-28T12:00:00Z");
const on = { plan: "starter" as const, trialEndsAt: null, reviews: { checkFirst: false, ask: true, link: null } };
const visit = (over = {}) => ({ status: "confirmed" as const, attendance: "unknown" as const, source: "online" as const, endAt: new Date("2026-12-27T12:00:00Z"), ...over });

describe("who can review", () => {
  it("is someone whose visit is over", () => {
    expect(canReview(on, visit(), now)).toBe(true);
    expect(canReview(on, visit({ source: "walk_in" }), now)).toBe(true);
    expect(canReview(on, visit({ endAt: new Date("2026-12-28T12:01:00Z") }), now)).toBe(false);
  });
  it("isn't someone who cancelled, didn't come, or was brought over from another tool", () => {
    for (const over of [{ status: "cancelled" }, { status: "pending_approval" }, { attendance: "no_show" }, { source: "imported" }]) expect(canReview(on, visit(over), now), JSON.stringify(over)).toBe(false);
  });
  it("ends 90 days after the visit", () => {
    expect(canReview(on, visit({ endAt: new Date("2026-09-30T12:00:00Z") }), now)).toBe(true);
    expect(canReview(on, visit({ endAt: new Date("2026-09-28T12:00:00Z") }), now)).toBe(false);
  });
  it("needs reviews turned on, and Pro", () => {
    expect(canReview({ ...on, reviews: null }, visit(), now)).toBe(false);
    expect(canReview({ ...on, plan: "free" }, visit(), now)).toBe(false);
    expect(canReview({ ...on, plan: "free", trialEndsAt: new Date(Date.now() + 86_400_000) }, visit(), now)).toBe(true);
  });
});

describe("what they write", () => {
  it("suggests a first name and an initial", () => {
    expect(publicName("Ann Baker")).toBe("Ann B.");
    expect(publicName("  Ann  Mary  baker ")).toBe("Ann B.");
    expect(publicName("Cher")).toBe("Cher");
    expect(publicName("سارہ خان")).toBe("سارہ خ.");
    expect(publicName("x".repeat(100) + " Y").length).toBeLessThanOrEqual(40);
  });
  it("needs stars and a name", () => {
    expect(cleanReview({ rating: "5", body: " Lovely ", name: "Ann B." })).toEqual({ rating: 5, body: "Lovely", name: "Ann B." });
    for (const rating of [null, "", "0", "6", "4.5", "x"]) expect(cleanReview({ rating, body: "", name: "Ann" })).toHaveProperty("error");
    expect(cleanReview({ rating: "3", body: "", name: "  " })).toHaveProperty("error");
  });
  it("keeps line breaks and cuts long text", () => {
    expect(cleanWords("One.  \r\n\r\n\r\n\r\n Two.\t\tThree", 100)).toBe("One.\n\nTwo. Three");
    expect(cleanWords("a".repeat(5000), MAX_REVIEW)).toHaveLength(MAX_REVIEW);
    expect(cleanWords(null, 10)).toBe("");
  });
});

it("writes stars, and names the other place", () => {
  expect(starText(4)).toBe("★★★★☆");
  expect(["https://g.page/r/abc/review", "https://www.google.co.uk/maps", "https://maps.app.goo.gl/x", "https://m.facebook.com/x", "https://www.yelp.com/biz/x"].map(placeName)).toEqual(["Google", "Google", "Google", "Facebook", "Yelp"]);
  expect(placeName("https://www.notgoogle.com/x")).toBe("notgoogle.com");
});
