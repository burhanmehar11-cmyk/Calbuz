import { requireBusiness } from "@/server/auth";
import { claimProof } from "@/server/payments/manual";

/** The client's payment screenshot, for the business that owns the booking only. */
export async function GET(_: Request, ctx: RouteContext<"/app/payments/proof/[id]">) {
  const { business } = await requireBusiness();
  const { id } = await ctx.params;
  const proof = await claimProof(business.id, id);
  if (!proof) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(proof.bytes), {
    headers: {
      "Content-Type": proof.type,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      "Content-Disposition": "inline",
    },
  });
}
