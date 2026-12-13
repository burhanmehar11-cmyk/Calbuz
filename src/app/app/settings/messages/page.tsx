import { hasPro } from "@/lib/access";
import { PlanLock } from "@/components/plan-lock";
import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { PageSkeleton } from "@/components/page-header";
import { languageEnum, templateKeyEnum, type Language } from "@/db/schema";
import { formatMoney } from "@/lib/money";
import {
  LANGUAGE_LABELS,
  TEMPLATE_LABELS,
  TEMPLATE_TAGS,
  renderTemplate,
  resolveTemplate,
} from "@/lib/whatsapp";
import { requireBusiness } from "@/server/auth";
import { bookingPageUrl, loadTemplates } from "@/server/messages";
import { TemplateForm } from "./template-form";

export const metadata: Metadata = { title: "WhatsApp messages" };

async function Messages({ searchParams }: { searchParams: PageProps<"/app/settings/messages">["searchParams"] }) {
  const { business } = await requireBusiness();
  if (!hasPro(business)) return <PlanLock feature="Custom message templates" />;
  const sp = await searchParams;
  const language: Language = (languageEnum.enumValues as readonly string[]).includes(String(sp.lang))
    ? (sp.lang as Language)
    : business.defaultLanguage;
  const saved = await loadTemplates(business);
  const sample = {
    name: "Hira",
    business: business.name,
    service: "Haircut",
    date: "Tue, 15 Dec",
    time: "3:00 PM",
    code: "1024",
    link: bookingPageUrl(business),
    amount: formatMoney(50_000, business.currency),
    payment_link: business.paymentInstructions ?? "[payment_link]",
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {languageEnum.enumValues.map((l) => (
          <Link
            key={l}
            href={`/app/settings/messages?lang=${l}`}
            className={`btn-sm btn ${l === language ? "bg-brand text-on-brand" : "border border-line bg-surface"}`}
          >
            {LANGUAGE_LABELS[l]}
          </Link>
        ))}
      </div>
      <p className="mb-5 text-sm text-muted">
        These open in WhatsApp already typed; you or your client tap send. Tags you can use:{" "}
        {TEMPLATE_TAGS.map((t) => (
          <code key={t} className="mr-1 rounded bg-surface px-1.5 py-0.5 text-xs">
            [{t}]
          </code>
        ))}
        . Clients get messages in your default language, set under Business.
      </p>
      <div className="space-y-4">
        {templateKeyEnum.enumValues.map((key) => {
          const body = resolveTemplate(key, language, saved);
          return (
            <TemplateForm
              key={`${key}-${language}`}
              templateKey={key}
              language={language}
              body={body}
              isCustom={saved.some((t) => t.key === key && t.language === language)}
              label={TEMPLATE_LABELS[key].label}
              who={TEMPLATE_LABELS[key].who}
              preview={renderTemplate(body, sample)}
            />
          );
        })}
      </div>
    </>
  );
}

export default function MessagesPage(props: PageProps<"/app/settings/messages">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Messages searchParams={props.searchParams} />
    </Suspense>
  );
}
