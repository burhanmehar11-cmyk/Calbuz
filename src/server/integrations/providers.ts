import "server-only";
import type { IntegrationProvider } from "@/db/schema";
import { sealingConfigured } from "./seal";

/**
 * The accounts an owner can connect with OAuth, and what each needs on the
 * server. Redirect URI to register with each provider:
 *   <APP_URL>/api/integrations/<slug>/callback   (slug: google, outlook, zoom, paypal)
 * Stripe connects differently (Connect onboarding), see ../payments/stripe.ts.
 */

export type OAuthProvider = Extract<IntegrationProvider, "google_calendar" | "outlook_calendar" | "zoom" | "paypal">;

export interface ProviderConfig {
  provider: OAuthProvider;
  slug: "google" | "outlook" | "zoom" | "paypal";
  name: string;
  env: [string, string];
  authUrl: string;
  tokenUrl: string;
  /** Empty: the provider takes the scopes set on the app itself (Zoom). */
  scope: string;
  extraAuthParams: Record<string, string>;
  /** Client id and secret go in a Basic header instead of the body (Zoom). */
  basicAuth: boolean;
  kind: "calendar" | "video" | "payment";
  /** Send a PKCE challenge (default yes). */
  pkce?: boolean;
  /** Keep the tokens after connecting (default yes). PayPal only needs to know who the account is. */
  keepTokens?: boolean;
}

/** PayPal's sandbox for testing, or the live site (PAYPAL_ENV=sandbox|live, default live). */
export const paypalSandbox = () => (process.env.PAYPAL_ENV ?? "").trim().toLowerCase() === "sandbox";
export const paypalApi = () => (paypalSandbox() ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com");

export const PROVIDERS: Record<OAuthProvider, ProviderConfig> = {
  google_calendar: {
    provider: "google_calendar",
    slug: "google",
    name: "Google Calendar",
    env: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    scope: "openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly",
    // offline + consent: Google sends a refresh token every time.
    extraAuthParams: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" },
    basicAuth: false,
    kind: "calendar",
  },
  outlook_calendar: {
    provider: "outlook_calendar",
    slug: "outlook",
    name: "Outlook Calendar",
    env: ["MICROSOFT_CLIENT_ID", "MICROSOFT_CLIENT_SECRET"],
    authUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scope: "openid email offline_access User.Read Calendars.ReadWrite",
    extraAuthParams: { response_mode: "query", prompt: "select_account" },
    basicAuth: false,
    kind: "calendar",
  },
  zoom: {
    provider: "zoom",
    slug: "zoom",
    name: "Zoom",
    env: ["ZOOM_CLIENT_ID", "ZOOM_CLIENT_SECRET"],
    authUrl: "https://zoom.us/oauth/authorize",
    tokenUrl: "https://zoom.us/oauth/token",
    scope: "",
    extraAuthParams: {},
    basicAuth: true,
    kind: "video",
  },
  paypal: {
    provider: "paypal",
    slug: "paypal",
    name: "PayPal",
    env: ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET"],
    // Log in with PayPal: proves which PayPal account is the business's, so
    // payments can be sent to it. No access to the account is kept.
    get authUrl() {
      return paypalSandbox() ? "https://www.sandbox.paypal.com/connect" : "https://www.paypal.com/connect";
    },
    get tokenUrl() {
      return `${paypalApi()}/v1/oauth2/token`;
    },
    scope: "openid email https://uri.paypal.com/services/paypalattributes",
    extraAuthParams: { flowEntry: "static" },
    basicAuth: true,
    kind: "payment",
    pkce: false,
    keepTokens: false,
  },
};

export function providerBySlug(slug: string): ProviderConfig | null {
  return Object.values(PROVIDERS).find((p) => p.slug === slug) ?? null;
}

const clean = (v: string | undefined) => (v ?? "").trim().replace(/^["']|["']$/g, "").trim();
export const clientId = (p: ProviderConfig) => clean(process.env[p.env[0]]);
export const clientSecret = (p: ProviderConfig) => clean(process.env[p.env[1]]);

/**
 * Integrations mock: OAuth and the provider APIs are simulated, for development
 * and tests. On by INTEGRATIONS_MOCK=1; never on Vercel production.
 */
export function integrationsMock(): boolean {
  return process.env.INTEGRATIONS_MOCK === "1" && process.env.VERCEL_ENV !== "production";
}

/** What's missing on the server before this provider can be connected (empty = ready). */
export function missingSetup(p: ProviderConfig): string[] {
  const missing: string[] = [];
  if (p.keepTokens !== false && !sealingConfigured()) missing.push("INTEGRATIONS_KEY");
  if (integrationsMock()) return missing;
  if (!clientId(p)) missing.push(p.env[0]);
  if (!clientSecret(p)) missing.push(p.env[1]);
  return missing;
}
