import { createHash } from "node:crypto";

/** Answered by src/proxy.ts on a booking domain, and asked for by src/server/domains.ts. */
export const DOMAIN_CHECK_PATH = "/api/domain-check";

/** Proves which workspace a domain serves without giving its id away. */
export const domainProof = (businessId: string) => createHash("sha256").update(`booking-domain:${businessId}`).digest("hex");
