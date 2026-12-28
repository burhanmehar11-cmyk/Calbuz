import type { Metadata } from "next";
import { Suspense } from "react";
import { LinkIcon } from "lucide-react";
import { clientMetadata } from "@/server/client-metadata";
import { getLinkBusiness, getOpenSingleUseLink } from "@/server/public";
import { BookingPage } from "../../[slug]/[service]/booking-page";
import { BookingThemeFooter } from "@/components/booking-footer";

export async function generateMetadata({ params }: PageProps<"/s/[token]">): Promise<Metadata> {
  // Used links too: they still say whose they are.
  const business = await getLinkBusiness((await params).token);
  const page = { title: "Book", robots: { index: false } };
  return business ? clientMetadata(business, page) : page;
}

async function SingleUse({ params }: { params: PageProps<"/s/[token]">["params"] }) {
  const { token } = await params;
  const target = await getOpenSingleUseLink(token);
  if (!target) {
    return (
      <div className="card p-6 text-center">
        <LinkIcon className="mx-auto mb-3 text-muted" />
        <h1 className="text-xl font-bold">This link has been used</h1>
        <p className="mt-2 text-muted">Single-use booking links work once. Ask the business for a new one.</p>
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
