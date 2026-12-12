import { redirect } from "next/navigation";
import { safeNext } from "@/lib/safe-next";
import { getCurrentUser } from "@/server/auth";

/** Someone already signed in who lands on log in or sign up goes on to where they were heading. */
export async function SignedInRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, sp] = await Promise.all([getCurrentUser(), searchParams]);
  // With an error to show (say, the admin console asking for Google sign-in), stay: redirecting could loop.
  if (user && !sp.error) redirect(safeNext(typeof sp.next === "string" ? sp.next : null) ?? "/app");
  return null;
}
