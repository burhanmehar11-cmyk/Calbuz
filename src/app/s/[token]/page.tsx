import type { Metadata } from "next";
import { Suspense } from "react";
import { LinkIcon } from "lucide-react";
import { en } from "@/lib/i18n";
import { clientMetadata } from "@/server/client-metadata";
import { mainLanguage, pageLanguage, pageWords } from "@/server/page-language";
import { getLinkBusiness, getOpenSingleUseLink } from "@/server/public";
import { BookingPage } from "../../[slug]/[service]/booking-page";
import { BookingThemeFooter } from "@/components/booking-footer";

export async function generateMetadata({ params }: PageProps<"/s/[token]">): Promise<Metadata> {
  // Used links too: they still say whose they are.
  const business = await getLinkBusiness((await params).token);
  const page = { title: business ? pageWords(mainLanguage(business))("Book") : "Book", robots: { index: false } };
  return business ? clientMetadata(business, page) : page;
}

async function SingleUse({ params }: { params: PageProps<"/s/[token]">["params"] }) {
  const { token } = await params;
  const target = await getOpenSingleUseLink(token);
  if (!target) {
    const business = await getLinkBusiness(token);
    const t = business ? await pageLanguage(business) : en;
    return (
      <div className="card p-6 text-center" lang={t.lang} dir={t.dir}>
        <LinkIcon className="mx-auto mb-3 text-muted" />
        <h1 className="text-xl font-bold">{t("This link has been used")}</h1>
        <p className="mt-2 text-muted">{t("Single-use booking links work once. Ask the business for a new one.")}</p>
      </div>
    );
  }
  return <BookingPage target={target} />;
}

export default function Page({ params }: PageProps<"/s/[token]">) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-[12px] bg-surface/60" />}>
        <SingleUse params={params} />
      </Suspense>
      <BookingThemeFooter />
    </main>
  );
}
