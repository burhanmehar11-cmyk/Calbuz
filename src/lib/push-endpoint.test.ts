import { describe, expect, it } from "vitest";
import { isPushEndpoint } from "./push-endpoint";

describe("isPushEndpoint", () => {
  it("accepts the browsers' notification services", () => {
    for (const url of [
      "https://fcm.googleapis.com/fcm/send/abc:APA91b",
      "https://fcm.googleapis.com/wp/abc:APA91b",
      "https://updates.push.services.mozilla.com/wpush/v2/gAAA",
      "https://web.push.apple.com/QMFe",
      "https://wns2-par02p.notify.windows.com/w/?token=BQYAAAB",
    ])
      expect(isPushEndpoint(url), url).toBe(true);
  });
  it("refuses anything else the server could be made to call", () => {
    for (const url of [
      "",
      "fcm.googleapis.com/fcm/send/abc",
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com:8443/fcm/send/abc",
      "https://user:pass@fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.evil.example/fcm/send/abc",
      "https://evil.example/?https://web.push.apple.com/",
      "https://evilpush.apple.com.example/",
      "https://push.apple.com/abc",
      "https://notify.windows.com/w/",
      "https://169.254.169.254/latest/meta-data",
      "https://localhost/",
      `https://fcm.googleapis.com/${"a".repeat(1000)}`,
    ])
      expect(isPushEndpoint(url), url).toBe(false);
  });
});
