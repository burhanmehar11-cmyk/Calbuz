"use client";

import { useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import {
  Check,
  Code2,
  Copy,
  CopyPlus,
  ExternalLink,
  Link2,
  Mail,
  MoreVertical,
  Pencil,
  Search,
  Share2,
} from "lucide-react";
import { Menu, menuItemClass } from "@/components/menu";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { createSingleUseLink, duplicateService, toggleService } from "../actions";

export interface ServiceCardData {
  id: string;
  name: string;
  path: string;
  url: string;
  whatsappShare: string;
  color: string;
  active: boolean;
  meta: string;
  price: string;
  extra: string | null;
}

export function ServiceGrid({ services, origin }: { services: ServiceCardData[]; origin: string }) {
  const [q, setQ] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const shown = services.filter((s) => s.name.toLowerCase().includes(q.trim().toLowerCase()));

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="relative w-full max-w-xs">
          <span className="sr-only">Search services</span>
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search services"
            className="field rounded-full py-2 pl-10"
          />
        </label>
        <p className="text-sm text-muted">
          {services.filter((s) => s.active).length} on your booking page · {services.filter((s) => !s.active).length} hidden
        </p>
      </div>

      {shown.length === 0 ? (
        <p className="rounded-[16px] border border-dashed border-line bg-surface p-8 text-center text-muted">
          No services match &ldquo;{q}&rdquo;.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((s) => (
            <ServiceCard key={s.id} s={s} origin={origin} flash={flash} />
          ))}
        </ul>
      )}

      <div
        role="status"
        aria-live="polite"
        className={`fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2.5 text-sm font-semibold text-canvas shadow-xl transition-all md:bottom-8 ${
          toast ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
        }`}
      >
        <Check size={15} className="mr-1.5 inline text-accent" />
        {toast}
      </div>
    </>
  );
}

function ServiceCard({ s, origin, flash }: { s: ServiceCardData; origin: string; flash: (m: string) => void }) {
  const [active, setActive] = useOptimistic(s.active);
  const [, start] = useTransition();
  const [copying, startCopy] = useTransition();

  const copy = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(msg);
    } catch {
      window.prompt("Copy this link", text);
    }
  };

  const oneTimeLink = () =>
    startCopy(async () => {
      const token = await createSingleUseLink(s.id, "");
      await copy(`${origin}/s/${token}`, "One-time link copied");
    });

  return (
    <li
      className={`group flex flex-col overflow-hidden rounded-[16px] border border-line bg-surface transition-shadow hover:shadow-[0_12px_32px_rgb(14_15_23/0.08)] ${
        active ? "" : "bg-canvas/60"
      }`}
    >
      <div className="h-1.5" style={{ background: active ? s.color : "var(--color-edge)" }} />
      <div className="flex-1 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className={`truncate text-[17px] font-bold ${active ? "text-ink" : "text-muted"}`}>{s.name}</h3>
            <p className="mt-0.5 text-sm text-muted">{s.meta}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              role="switch"
              aria-checked={active}
              aria-label={active ? `Hide ${s.name} from your booking page` : `Show ${s.name} on your booking page`}
              title={active ? "On your booking page" : "Hidden"}
              onClick={() =>
                start(async () => {
                  setActive(!active);
                  await toggleService(s.id, !active);
                })
              }
              className={`relative h-6 w-11 rounded-full transition-colors ${active ? "bg-brand" : "bg-line"}`}
            >
              <span
                className={`absolute top-0.5 size-5 rounded-full bg-surface shadow transition-all ${active ? "left-[22px]" : "left-0.5"}`}
              />
            </button>
            <Menu
              label={`More actions for ${s.name}`}
              align="right"
              triggerClassName="inline-flex size-8 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-ink"
              trigger={<MoreVertical size={18} />}
            >
              {(close) => (
                <>
                  <Link href={`/app/services/${s.id}`} className={menuItemClass}>
                    <Pencil size={16} className="text-muted" /> Edit
                  </Link>
                  <form action={duplicateService.bind(null, s.id)}>
                    <button className={menuItemClass}>
                      <CopyPlus size={16} className="text-muted" /> Duplicate
                    </button>
                  </form>
                  <a href={s.path} target="_blank" className={menuItemClass}>
                    <ExternalLink size={16} className="text-muted" /> Preview booking page
                  </a>
                  <button
                    type="button"
                    className={menuItemClass}
                    onClick={() => {
                      close();
                      oneTimeLink();
                    }}
                  >
                    <Link2 size={16} className="text-muted" /> Copy a one-time link
                  </button>
                </>
              )}
            </Menu>
          </div>
        </div>

        <p className="mt-4 text-[15px] font-bold text-ink">{s.price}</p>
        {s.extra ? <p className="mt-0.5 text-xs text-muted">{s.extra}</p> : null}
        <a
          href={s.path}
          target="_blank"
          className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand hover:underline"
        >
          View booking page
        </a>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-3">
        <button
          type="button"
          onClick={() => copy(s.url, "Link copied")}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-sm font-bold text-brand hover:bg-tint"
        >
          <Copy size={15} /> Copy link
        </button>
        <Menu
          label={`Share ${s.name}`}
          align="right"
          side="top"
          triggerClassName="btn-secondary btn-sm"
          trigger={
            <>
              <Share2 size={15} /> {copying ? "Making link…" : "Share"}
            </>
          }
        >
          {(close) => (
            <>
              <a href={s.whatsappShare} target="_blank" rel="noopener noreferrer" className={menuItemClass}>
                <WhatsAppIcon size={16} /> Share on WhatsApp
              </a>
              <a
                href={`mailto:?subject=${encodeURIComponent(`Book ${s.name}`)}&body=${encodeURIComponent(`Book a time here: ${s.url}`)}`}
                className={menuItemClass}
              >
                <Mail size={16} className="text-muted" /> Send by email
              </a>
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  close();
                  oneTimeLink();
                }}
              >
                <Link2 size={16} className="text-muted" /> One-time link
              </button>
              <Link href="/app/settings/share" className={menuItemClass}>
                <Code2 size={16} className="text-muted" /> Add to your website
              </Link>
            </>
          )}
        </Menu>
      </div>
    </li>
  );
}
