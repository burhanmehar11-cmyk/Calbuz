import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { Suspense } from "react";
import { CopyButton } from "@/components/copy-button";
import { PageSkeleton } from "@/components/page-header";
import { hasPro } from "@/lib/access";
import { LANG_ENGLISH } from "@/lib/i18n";
import { LANG_PARAM } from "@/lib/i18n/cookie";
import { requireBusiness } from "@/server/auth";
import { bookingPageUrl } from "@/server/messages";
import { languagesOf } from "@/server/page-language";
import { LanguagesForm } from "./form";

export const metadata: Metadata = { title: "Languages" };

async function Languages() {
  const { business } = await requireBusiness();
  await io();
  const languages = languagesOf(business);
  const link = (lang: string) => {
    const url = new URL(bookingPageUrl(business));
    url.searchParams.set(LANG_PARAM, lang);
    return url.toString();
  };
  return (
    <div className="space-y-6">
      <section className="card p-5">
        <h2 className="font-bold">Languages for your clients</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Your booking page, your clients’ private pages and the emails they get can be in any of these languages. Emails go out in the language
          a client booked in. Your dashboard and your own emails stay in English.
        </p>
        <LanguagesForm languages={languages} pro={hasPro(business)} />
      </section>
      {languages.length > 1 ? (
        <section className="card p-0">
          <div className="border-b border-line px-5 py-4">
            <h2 className="font-bold">A link for each language</h2>
            <p className="mt-1 text-sm text-muted">These open your page in one language, for example from a post in Spanish.</p>
          </div>
          <ul className="divide-y divide-line" data-testid="language-links">
            {languages.map((l) => (
              <li key={l} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                <span className="w-28 font-bold">{LANG_ENGLISH[l]}</span>
                <span className="min-w-48 flex-1 text-sm text-muted wrap-anywhere">{link(l)}</span>
                <CopyButton text={link(l)} what={`link to your page in ${LANG_ENGLISH[l]}`} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="card p-5 text-sm">
        <h2 className="text-base font-bold">What isn’t translated</h2>
        <ul className="mt-2 max-w-2xl list-disc space-y-1.5 ps-5 text-muted">
          <li>What you wrote yourself: service names, descriptions, questions, your policy and your follow-up email. Write those in the language most of your clients read.</li>
          <li>WhatsApp messages, which have <Link className="font-semibold text-brand underline" href="/app/settings#defaultLanguage">their own language</Link>.</li>
        </ul>
        <p className="mt-3 max-w-2xl text-muted">
          Does something read wrong in your language? <Link className="font-semibold text-brand underline" href="/app/support">Tell us</Link> and we’ll fix it.
        </p>
      </section>
    </div>
  );
}

export default function LanguagesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Languages />
    </Suspense>
  );
}
