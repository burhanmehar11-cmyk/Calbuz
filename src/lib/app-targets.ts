/** Checks for URLs and keys businesses paste to connect apps (no network). */

/** Which chat app an incoming-webhook URL belongs to; null when it isn't one CalBuz posts to. */
export function chatTarget(raw: string): { url: URL; chat: "slack" | "teams" | "google_chat" } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.hash) return null;
  if (u.hostname === "hooks.slack.com" && !u.port && !u.search && /^\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[A-Za-z0-9]+$/.test(u.pathname)) {
    return { url: u, chat: "slack" };
  }
  if (u.hostname === "chat.googleapis.com" && !u.port && /^\/v1\/spaces\/[\w-]+\/messages$/.test(u.pathname)) {
    return { url: u, chat: "google_chat" };
  }
  // Teams "Post to a channel when a webhook request is received" workflow.
  const teamsHost = /^[a-z0-9-]+\.[a-z0-9-]+\.logic\.azure\.com$/.test(u.hostname) || /^[a-z0-9.-]+\.api\.powerplatform\.com$/.test(u.hostname);
  if (teamsHost && (!u.port || u.port === "443") && /\/(workflows|powerautomate)\//.test(u.pathname)) return { url: u, chat: "teams" };
  return null;
}

/** The data centre is the API key's suffix ("…-us21"). */
export function mailchimpBase(key: string): string | null {
  const m = /^[0-9a-f]{32}-([a-z]{2}\d{1,3})$/.exec(key.trim());
  return m ? `https://${m[1]}.api.mailchimp.com/3.0` : null;
}

