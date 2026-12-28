import { describe, expect, it } from "vitest";
import { deviceName, platformOf } from "./device";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const TABLET = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
const SAMSUNG = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36";

describe("device names", () => {
  it("tells phones, tablets and computers apart", () => {
    expect(platformOf(IPHONE, 5)).toBe("iphone");
    expect(platformOf(ANDROID, 5)).toBe("android");
    expect(platformOf(EDGE)).toBe("windows");
    expect(platformOf("Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) Chrome/143.0.0.0 Safari/537.36")).toBe("chromebook");
    expect(platformOf("")).toBe("unknown");
  });
  it("knows an iPad that calls itself a Mac by its touch screen", () => {
    expect(platformOf(MAC, 5)).toBe("ipad");
    expect(platformOf(MAC, 0)).toBe("mac");
    expect(deviceName(MAC, 5)).toBe("iPad");
  });
  it("names the browser where it matters", () => {
    expect(deviceName(IPHONE, 5)).toBe("iPhone");
    expect(deviceName(ANDROID, 5)).toBe("Android phone (Chrome)");
    expect(deviceName(TABLET, 5)).toBe("Android tablet (Chrome)");
    expect(deviceName(SAMSUNG, 5)).toBe("Android phone (Samsung Internet)");
    expect(deviceName(EDGE)).toBe("Windows computer (Edge)");
    expect(deviceName(MAC)).toBe("Mac (Safari)");
    expect(deviceName("curl/8")).toBe("Unknown device");
  });
});
