import "server-only";
import { createHash } from "node:crypto";
import { enabledConnections, hasPro } from "@/lib/access";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { businesses, integrationConnections, type IntegrationConnection } from "@/db/schema";
import { randomToken } from "@/lib/password";
import { recordEventSafe } from "../activity";
import { clientId, clientSecret, integrationsMock, paypalApi, PROVIDERS, type OAuthProvider, type ProviderConfig } from "./providers";
import { seal, unseal } from "./seal";

export const INTEGRATION_COOKIE = "calbuz_integration_oauth";
export const COOKIE_PATH = "/api/integrations";

export class IntegrationError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "IntegrationError";
  }
}

export interface PendingConnect {
  provider: OAuthProvider;
  state: string;
  verifier: string;
  businessId: string;
}

export const callbackUrl = (origin: string, p: ProviderConfig) => `${origin}/api/integrations/${p.slug}/callback`;

/** The provider's consent page (or the local mock of it). */
export function startConnect(origin: string, p: ProviderConfig, businessId: string) {
  const pending: PendingConnect = { provider: p.provider, state: randomToken(24), verifier: randomToken(48), businessId };
  const challenge = createHash("sha256").update(pending.verifier).digest("base64url");
  const params: Record<string, string> = {
    client_id: integrationsMock() ? "mock" : clientId(p),
    redirect_uri: callbackUrl(origin, p),
    response_type: "code",
    state: pending.state,
    ...(p.pkce === false ? {} : { code_challenge: challenge, code_challenge_method: "S256" }),
    ...p.extraAuthParams,
  };
  if (p.scope) params.scope = p.scope;
  const url = new URL(integrationsMock() ? `${origin}/api/integrations/mock/authorize` : p.authUrl);
  url.search = new URLSearchParams(params).toString();
  return { url: url.toString(), pending };
}

interface TokenSet {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  id_token?: string;
}

async function tokenRequest(p: ProviderConfig, body: Record<string, string>): Promise<TokenSet> {
  if (integrationsMock()) {
    return { access_token: `mock-access-${randomToken(8)}`, refresh_token: `mock-refresh-${randomToken(8)}`, expires_in: 3600, scope: p.scope };
  }
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded" };
  const form = new URLSearchParams(body);
  if (p.basicAuth) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId(p)}:${clientSecret(p)}`).toString("base64")}`;
  } else {
    form.set("client_id", clientId(p));
    form.set("client_secret", clientSecret(p));
  }
  const res = await fetch(p.tokenUrl, { method: "POST", headers, body: form, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as TokenSet & { error?: string; reason?: string };
  if (!res.ok || !json.access_token) {
    throw new IntegrationError(typeof json.error === "string" ? json.error.slice(0, 60) : `http_${res.status}`, `${p.name} token request failed (${res.status})`);
  }
  return json;
}

function idTokenClaims(idToken: string | undefined): Record<string, unknown> {
  if (!idToken) return {};
  try {
    return JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8"));
  } catch {
    return {};
  }
}

/** Who the connected account is: a stable id and an email or name to show. */
async function accountOf(p: ProviderConfig, tokens: TokenSet): Promise<{ id: string; label: string }> {
  if (integrationsMock()) return { id: p.provider === "paypal" ? "MOCKPAYPALMERCHANT" : `mock-${p.slug}-account`, label: `owner@${p.slug}.test` };
  if (p.provider === "zoom") {
    const res = await fetch("https://api.zoom.us/v2/users/me", { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: "no-store" });
    const me = (await res.json().catch(() => ({}))) as { id?: string; email?: string };
    if (!res.ok || !me.id) throw new IntegrationError("profile", "Couldn't read the Zoom account");
    return { id: me.id, label: me.email ?? me.id };
  }
  if (p.provider === "paypal") {
    // payer_id is the account's merchant ID, which orders name as the payee.
    const res = await fetch(`${paypalApi()}/v1/identity/oauth2/userinfo?schema=paypalv1.1`, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
      cache: "no-store",
    });
    const me = (await res.json().catch(() => ({}))) as { payer_id?: string; emails?: { value: string; primary?: boolean }[] };
    if (!res.ok || !me.payer_id) throw new IntegrationError("profile", "Couldn't read the PayPal account");
    const email = me.emails?.find((e) => e.primary)?.value ?? me.emails?.[0]?.value;
    return { id: me.payer_id, label: email ?? me.payer_id };
  }
  // Google and Microsoft: the ID token straight from the token endpoint (TLS) names the account.
  const c = idTokenClaims(tokens.id_token);
  const id = (c.oid ?? c.sub) as string | undefined;
  const label = (c.email ?? c.preferred_username) as string | undefined;
  if (!id) throw new IntegrationError("profile", `Couldn't read the ${p.name} account`);
  return { id, label: label ?? id };
}

/** Finishes the connection: swaps the code for tokens and stores them sealed. */
export async function finishConnect(origin: string, pending: PendingConnect, code: string): Promise<IntegrationConnection> {
  const p = PROVIDERS[pending.provider];
  const tokens = await tokenRequest(p, {
    grant_type: "authorization_code",
    code,
    redirect_uri: callbackUrl(origin, p),
    ...(p.pkce === false ? {} : { code_verifier: pending.verifier }),
  });
  const account = await accountOf(p, tokens);
  const keep = p.keepTokens !== false;
  const values = {
    accountLabel: account.label,
    accessTokenEnc: keep ? seal(tokens.access_token) : null,
    refreshTokenEnc: keep && tokens.refresh_token ? seal(tokens.refresh_token) : null,
    expiresAt: keep && tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
    scopes: tokens.scope ?? p.scope,
    status: "active",
    lastError: null,
    updatedAt: new Date(),
  };
  const row = await db.transaction(async (tx) => {
    // An owner can finish two consent screens concurrently. Recheck under a workspace lock.
    const [owner] = await tx.select().from(businesses).where(eq(businesses.id, pending.businessId)).for("update");
    if (!owner) throw new IntegrationError("missing", "Workspace unavailable.");
    if (!hasPro(owner)) {
      const accounts = await tx.select().from(integrationConnections).where(eq(integrationConnections.businessId, owner.id));
      const [current] = enabledConnections(owner, accounts);
      const prior = accounts.find((c) => c.provider === p.provider && c.externalAccountId === account.id);
      if (p.kind !== "calendar" || prior?.staffId || (current && prior?.id !== current.id)) {
        throw new IntegrationError("calendar_limit", "Free includes one calendar.");
      }
    }
    const [saved] = await tx
    .insert(integrationConnections)
    .values({ businessId: pending.businessId, provider: p.provider, externalAccountId: account.id, ...values })
    .onConflictDoUpdate({
      target: [integrationConnections.businessId, integrationConnections.provider, integrationConnections.externalAccountId],
      set: values,
    })
    .returning();
    return saved;
  });
  await recordEventSafe({
    key: "integration.connected",
    category: "customer",
    businessId: pending.businessId,
    actor: { type: "user" },
    target: { type: "integration", id: row.id },
    channel: "web",
    result: "ok",
    metadata: { provider: p.provider },
  });
  return row;
}

/** A usable access token, refreshed when it is about to expire. Marks the connection broken if refresh is refused. */
export async function accessToken(conn: IntegrationConnection): Promise<string> {
  if (!conn.accessTokenEnc) throw new IntegrationError("no_token", "Not connected");
  const fresh = !conn.expiresAt || conn.expiresAt.getTime() - Date.now() > 60_000;
  if (fresh) return unseal(conn.accessTokenEnc);
  if (!conn.refreshTokenEnc) {
    await markBroken(conn, "expired");
    throw new IntegrationError("expired", "Access expired; connect again");
  }
  const p = PROVIDERS[conn.provider as OAuthProvider];
  try {
    const t = await tokenRequest(p, {
      grant_type: "refresh_token",
      refresh_token: unseal(conn.refreshTokenEnc),
      ...(p.provider === "outlook_calendar" ? { scope: p.scope } : {}),
    });
    const update = {
      accessTokenEnc: seal(t.access_token),
      // Google keeps the old refresh token; Microsoft and Zoom send a new one.
      refreshTokenEnc: t.refresh_token ? seal(t.refresh_token) : conn.refreshTokenEnc,
      expiresAt: t.expires_in ? new Date(Date.now() + t.expires_in * 1000) : null,
      updatedAt: new Date(),
    };
    await db.update(integrationConnections).set(update).where(eq(integrationConnections.id, conn.id));
    Object.assign(conn, update);
    return t.access_token;
  } catch (err) {
    const code = err instanceof IntegrationError ? err.code : "refresh_failed";
    if (code === "invalid_grant" || code === "invalid_client" || code === "unauthorized_client") await markBroken(conn, code);
    throw err;
  }
}

export async function markBroken(conn: Pick<IntegrationConnection, "id" | "businessId" | "provider">, reason: string) {
  await db
    .update(integrationConnections)
    .set({ status: "error", lastError: reason.slice(0, 80), updatedAt: new Date() })
    .where(and(eq(integrationConnections.id, conn.id), eq(integrationConnections.businessId, conn.businessId)));
  await recordEventSafe({
    key: "integration.broken",
    category: "system",
    businessId: conn.businessId,
    actor: { type: "worker", id: "integrations" },
    target: { type: "integration", id: conn.id },
    channel: "job",
    result: "failed",
    reasonCode: reason.slice(0, 60),
    metadata: { provider: conn.provider },
  });
}

/** Asks Google to drop the grant on disconnect (others expire on their own). Best effort. */
export async function revoke(conn: IntegrationConnection) {
  if (integrationsMock() || conn.provider !== "google_calendar") return;
  const token = conn.refreshTokenEnc ?? conn.accessTokenEnc;
  if (!token) return;
  try {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: unseal(token) }),
    });
  } catch {
    // The grant can also be removed from the Google account page.
  }
}
