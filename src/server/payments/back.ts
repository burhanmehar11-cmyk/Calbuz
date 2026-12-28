/**
 * Back to the client's booking page with how the payment went. Relative, so they stay on the address
 * they came from: CalBuz's or the business's own booking domain.
 */
export function backToBooking(manageToken: string, state: string) {
  return new Response(null, { status: 303, headers: { Location: `/b/${manageToken}?pay=${encodeURIComponent(state)}`, "Cache-Control": "no-store" } });
}
