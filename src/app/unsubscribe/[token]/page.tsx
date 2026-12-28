import { Suspense } from "react";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { Logo } from "@/components/logo";
import { setProductEmails } from "@/server/announcements";

export const metadata = { title: "Email preferences · CalBuz", robots: { index: false, follow: false } };

const valid = (t: string) => /^[0-9a-f-]{36}$/i.test(t);

async function update(fd: FormData) {
  "use server";
  const token = String(fd.get("token") ?? "");
  const on = fd.get("on") === "1";
  await setProductEmails(token, on);
  redirect(`/unsubscribe/${encodeURIComponent(token)}?done=${on ? "on" : "off"}`);
}

async function Prefs({ params, searchParams }: PageProps<"/unsubscribe/[token]">) {
  const { token } = await params;
  const { done } = await searchParams;
  const user = valid(token)
    ? await db.query.users.findFirst({ where: eq(users.emailToken, token), columns: { productEmails: true } })
    : undefined;
  if (!user)
    return (
      <p className="text-muted" data-testid="unsub-invalid">
        This link isn&apos;t valid any more. Sign in and contact support to change your email preferences.
      </p>
    );
  const on = user.productEmails;
  return (
    <div data-testid="unsub-state" data-on={on ? "1" : "0"}>
      <h1 className="text-[28px] font-bold tracking-tight">{on ? "Unsubscribe from product news?" : "You're unsubscribed"}</h1>
      <p className="mt-2 text-muted">
        {on
          ? "You'll stop getting emails about new CalBuz features. Booking, billing and account emails still arrive."
          : done === "off"
            ? "Done. You won't get product news emails from CalBuz any more. New features still show up in the app's notifications."
            : "You don't get product news emails. Booking, billing and account emails still arrive."}
      </p>
      {done === "on" ? <p className="mt-3 text-sm font-bold text-success">You&apos;re subscribed again.</p> : null}
      <form action={update} className="mt-6">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="on" value={on ? "0" : "1"} />
        <button type="submit" className={on ? "btn-primary" : "btn-secondary"}>
          {on ? "Unsubscribe" : "Subscribe again"}
        </button>
      </form>
    </div>
  );
}

export default function Page(props: PageProps<"/unsubscribe/[token]">) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-[520px] flex-col justify-center px-6 py-16">
      {/* A private link, so no tags here, and not a Link to a page that has them. See booking-tags.tsx. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="mb-8 inline-block" aria-label="CalBuz home">
        <Logo />
      </a>
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <Prefs {...props} />
      </Suspense>
    </main>
  );
}
