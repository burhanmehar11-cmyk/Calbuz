import { describe, expect, it } from "vitest";
import { chatTarget, mailchimpBase } from "./app-targets";

describe("chatTarget", () => {
  it("recognises Slack, Google Chat and Teams workflow URLs", () => {
    expect(chatTarget("https://hooks.slack.com/services/T0001/B0002/abcDEF123")?.chat).toBe("slack");
    expect(chatTarget("https://chat.googleapis.com/v1/spaces/AAAA1234/messages?key=k&token=t")?.chat).toBe("google_chat");
    expect(chatTarget("https://prod-12.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?api-version=2016-06-01&sig=x")?.chat).toBe("teams");
    expect(chatTarget("https://default1234.ab.environment.api.powerplatform.com/powerautomate/automations/direct/workflows/abc/triggers/manual/paths/invoke?sig=x")?.chat).toBe("teams");
  });
  it("refuses anything else", () => {
    expect(chatTarget("http://hooks.slack.com/services/T0001/B0002/abc")).toBeNull();
    expect(chatTarget("https://hooks.slack.com.evil.com/services/T0001/B0002/abc")).toBeNull();
    expect(chatTarget("https://169.254.169.254/latest")).toBeNull();
    expect(chatTarget("https://evil.logic.azure.com.example/workflows/x")).toBeNull();
    expect(chatTarget("not a url")).toBeNull();
  });
});

// Built at runtime so secret scanners don't mistake the fake key for a real one.
const FAKE_KEY = "0123456789abcdef".repeat(2);

describe("mailchimpBase", () => {
  it("takes the data centre from the key", () => {
    expect(mailchimpBase(`${FAKE_KEY}-us21`)).toBe("https://us21.api.mailchimp.com/3.0");
  });
  it("refuses keys that could point elsewhere", () => {
    expect(mailchimpBase(`${FAKE_KEY}-us21.evil.com`)).toBeNull();
    expect(mailchimpBase("abc")).toBeNull();
  });
});
