"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { Check, ChevronRight, Clock, LockKeyhole } from "lucide-react";
import { FormStatus } from "@/components/form-status";
import { upgradeUrl } from "@/lib/access";
import {
  CORNERS,
  COVERS,
  FONTS,
  LAYOUTS,
  TEMPLATES,
  normalizeHex,
  readableAccent,
  resolveDesign,
  skinProps,
  templateById,
  tierAllows,
  type BookingDesign,
  type DesignOptions,
  type PlanTier,
  type ResolvedDesign,
  type TemplateId,
} from "@/lib/booking-design";
import { saveDesign } from "./actions";

export type PreviewService = { id: string; name: string; color: string; meta: string; description: string | null };

type Props = {
  tier: PlanTier;
  name: string;
  slug: string;
  headline: string;
  color: string;
  saved: BookingDesign | null;
  presets: string[];
  services: PreviewService[];
  team: string[];
};

const initials = (n: string) =>
  n
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

/** A small, non-interactive copy of the public booking page, drawn with the same skin. */
function Mock({
  design,
  color,
  name,
  headline,
  services,
  team,
  mini = false,
}: {
  design: ResolvedDesign;
  color: string | null;
  name: string;
  headline: string;
  services: PreviewService[];
  team: string[];
  mini?: boolean;
}) {
  const skin = skinProps(design, color);
  const grid = design.layout === "grid";
  const list = services.slice(0, mini ? 2 : 4);
  const header = (
    <>
      {design.cover !== "none" ? (
        <div className={`skin-cover ${mini ? "mb-2 !min-h-8" : "mb-4"}`} data-cover={design.cover} />
      ) : null}
      <div className="flex items-center gap-2.5">
        <span
          className={`inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-bold text-on-brand ${mini ? "size-6 text-[9px]" : "size-11 text-sm"}`}
        >
          {initials(name)}
        </span>
        <span className="min-w-0">
          <span className={`block truncate font-bold ${mini ? "text-[11px]" : "text-lg"}`}>{name}</span>
          {headline && !mini ? <span className="block text-xs font-semibold text-brand">{headline}</span> : null}
        </span>
      </div>
    </>
  );
  const items = (
    <>
      <p className={`skin-title font-bold ${mini ? "mt-2 mb-1.5 text-[10px]" : "mt-6 mb-2.5"}`}>Pick a service</p>
      <ul className={grid ? `grid ${mini ? "grid-cols-2 gap-1.5" : "gap-2.5 sm:grid-cols-2"}` : mini ? "space-y-1.5" : "space-y-2.5"}>
        {list.map((s) => (
          <li
            key={s.id}
            className={`card flex gap-2 ${mini ? "p-1.5" : "p-3"} ${grid ? "flex-col" : "items-center"}`}
          >
            <span
              className={grid ? `shrink-0 rounded-full ${mini ? "h-0.5 w-5" : "h-1.5 w-10"}` : `shrink-0 rounded-full ${mini ? "h-4 w-0.5" : "h-10 w-1.5"}`}
              style={{ background: s.color }}
            />
            <span className="min-w-0 flex-1">
              <span className={`block truncate font-bold ${mini ? "text-[8px]" : "text-sm"}`}>{s.name}</span>
              {!mini ? (
                <span className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                  <Clock size={12} /> {s.meta}
                </span>
              ) : null}
            </span>
            {!mini && !grid ? <ChevronRight size={16} className="text-muted" /> : null}
            {!mini && grid ? <span className="text-xs font-bold text-brand">Book →</span> : null}
          </li>
        ))}
      </ul>
    </>
  );
  const teamBlock =
    design.showTeam && team.length > 0 && !mini ? (
      <div className="mt-5">
        <p className="mb-2 text-sm font-bold">Meet the team</p>
        <div className="grid grid-cols-2 gap-2">
          {team.slice(0, 4).map((t) => (
            <span key={t} className="card flex items-center gap-2 p-2 text-xs font-semibold">
              <span className="inline-flex size-6 items-center justify-center rounded-full bg-brand text-[9px] font-bold text-on-brand">
                {initials(t)}
              </span>
              <span className="truncate">{t}</span>
            </span>
          ))}
        </div>
      </div>
    ) : null;

  return (
    <div
      {...skin}
      className={`${skin.className} relative isolate h-full overflow-hidden [transform:translateZ(0)] ${mini ? "p-2.5" : "p-5"}`}
    >
      <div className="booking-skin-bg" aria-hidden="true" />
      {/* The preview panel is phone-width, so Studio's two columns show stacked, as on a phone. */}
      {header}
      {items}
      {teamBlock}
      {!mini ? (
        <div className="mt-5">
          <span className="btn-primary btn-sm pointer-events-none">Confirm booking</span>
        </div>
      ) : null}
    </div>
  );
}

function Choice<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  disabled,
  render,
}: {
  legend: string;
  name: string;
  value: T;
  options: { id: T; name: string }[];
  onChange: (v: T) => void;
  disabled?: boolean;
  render?: (o: { id: T; name: string }) => React.ReactNode;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.id} className="cursor-pointer">
            <input
              type="radio"
              name={name}
              value={o.id}
              checked={value === o.id}
              onChange={() => onChange(o.id)}
              className="peer sr-only"
            />
            <span className="inline-flex min-h-9 items-center rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-ink peer-checked:border-brand peer-checked:bg-tint peer-checked:text-brand peer-focus-visible:outline peer-disabled:opacity-50">
              {render ? render(o) : o.name}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DesignEditor(props: Props) {
  const { tier, presets } = props;
  const locked = tier === "free";
  const start = resolveDesign(props.saved, tier === "free" ? "team" : tier);
  const [template, setTemplate] = useState<TemplateId>(locked ? "classic" : start.template.id);
  const [opts, setOpts] = useState<DesignOptions>({
    font: start.font,
    corners: start.corners,
    layout: start.layout,
    cover: start.cover,
  });
  const [showTeam, setShowTeam] = useState(!!props.saved?.showTeam);
  const [color, setColor] = useState(props.color);
  const [headline, setHeadline] = useState(props.headline);
  const [state, submit, pending] = useActionState(saveDesign, undefined);

  const set = <K extends keyof DesignOptions>(k: K) => (v: DesignOptions[K]) => setOpts((o) => ({ ...o, [k]: v }));
  const pickTemplate = (id: TemplateId) => {
    setTemplate(id);
    setOpts({ ...templateById(id).defaults });
  };

  const hex = normalizeHex(color);
  const readable = !!hex && readableAccent(hex);
  // Preview what the business would get on the plan that includes the template.
  const previewTier: PlanTier = tierAllows(tier, templateById(template).plan) ? (tier === "free" ? "pro" : tier) : templateById(template).plan;
  const design = resolveDesign({ template, ...opts, showTeam }, previewTier);
  const templateLocked = !tierAllows(tier, templateById(template).plan) || (locked && template !== "classic");

  return (
    <form
      // Submitted by hand: React's automatic reset after a form action would put
      // these controlled fields back to their first option on screen.
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => submit(fd));
      }} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]" data-testid="design-editor">
      <div className="space-y-6">
        <section className="card space-y-4 p-5">
          <div>
            <h2 className="font-bold">Template</h2>
            <p className="text-sm text-muted">Start from a template, then make it yours below.</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Template">
            {TEMPLATES.map((t) => {
              const allowed = tierAllows(tier, t.plan) && !(locked && t.id !== "classic");
              const d = resolveDesign({ template: t.id }, t.plan === "free" ? "pro" : t.plan);
              return (
                <label key={t.id} className="group cursor-pointer" data-testid={`template-${t.id}`}>
                  <input
                    type="radio"
                    name="template"
                    value={t.id}
                    checked={template === t.id}
                    onChange={() => pickTemplate(t.id)}
                    className="peer sr-only"
                  />
                  <span className="block overflow-hidden rounded-[14px] border-2 border-line transition-colors peer-checked:border-brand peer-focus-visible:outline group-hover:border-edge">
                    <span className="pointer-events-none block h-28" aria-hidden="true">
                      <Mock design={d} color={null} name={props.name} headline="" services={props.services} team={[]} mini />
                    </span>
                  </span>
                  <span className="mt-1.5 flex items-center gap-1.5 text-sm font-bold text-ink">
                    {template === t.id ? <Check size={14} className="text-brand" /> : null}
                    {t.name}
                    {!allowed ? (
                      <span className="badge ml-auto bg-tint text-brand">
                        <LockKeyhole size={11} /> {t.plan === "team" ? "Team" : "Pro"}
                      </span>
                    ) : t.plan !== "free" ? (
                      <span className="badge ml-auto bg-accent/20 text-ink">Premium</span>
                    ) : null}
                  </span>
                  <span className="block text-xs text-muted">{t.blurb}</span>
                </label>
              );
            })}
          </div>
          {templateLocked ? (
            <div className="flex flex-wrap items-center gap-3 rounded-[12px] bg-tint p-3.5 text-sm" data-testid="template-locked">
              <span className="flex-1 font-semibold text-ink">
                {templateById(template).name} is on {templateById(template).plan === "team" ? "Team" : "Pro and Team"}. You&apos;re
                seeing a preview.
              </span>
              <Link className="btn-primary btn-sm" href={upgradeUrl(templateById(template).plan === "team" ? "team" : "pro")}>
                Upgrade to use it
              </Link>
            </div>
          ) : null}
        </section>

        <section className="card space-y-5 p-5">
          <div>
            <h2 className="font-bold">Customise</h2>
            <p className="text-sm text-muted">
              {locked ? "Colours, fonts and layout are on Pro and Team." : "Changes show in the preview straight away. Save to publish them."}
            </p>
          </div>
          <fieldset disabled={locked} className="space-y-5">
            <label className="label block">
              Welcome line
              <input
                className="field mt-1.5"
                name="headline"
                maxLength={90}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Let’s plan your first session"
              />
            </label>
            <div>
              <p className="label">Accent colour</p>
              <div className="flex flex-wrap items-center gap-3">
                {presets.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Use ${c}`}
                    aria-pressed={hex === c}
                    onClick={() => setColor(c)}
                    className="size-8 rounded-full aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2"
                    style={{ background: c }}
                  />
                ))}
                <label className="inline-flex items-center gap-2 text-sm font-semibold">
                  <input
                    type="color"
                    aria-label="Custom colour"
                    value={hex ?? "#3B35E1"}
                    onChange={(e) => setColor(e.target.value.toUpperCase())}
                    className="size-8 cursor-pointer rounded-full border border-line bg-surface p-0.5"
                  />
                  Custom
                </label>
                <input
                  name="color"
                  aria-label="Colour code"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="field w-28 py-1.5 font-mono text-sm"
                  maxLength={7}
                />
              </div>
              {hex && !readable ? (
                <p className="hint text-alert" role="alert">
                  White text is hard to read on this colour. Pick a darker shade.
                </p>
              ) : null}
            </div>
            <Choice legend="Font" name="font" value={opts.font} options={FONTS} onChange={set("font")}
              render={(o) => <span style={{ fontFamily: FONTS.find((f) => f.id === o.id)!.css }}>{o.name}</span>} />
            <Choice legend="Corners" name="corners" value={opts.corners} options={CORNERS} onChange={set("corners")} />
            <Choice legend="Services layout" name="layout" value={opts.layout} options={LAYOUTS} onChange={set("layout")} />
            <Choice legend="Cover" name="cover" value={opts.cover} options={COVERS} onChange={set("cover")} />
            <label className={`flex items-start gap-3 text-sm ${tier !== "team" ? "opacity-60" : ""}`}>
              <input
                type="checkbox"
                name="showTeam"
                checked={showTeam || template === "studio"}
                disabled={tier !== "team" || template === "studio"}
                onChange={(e) => setShowTeam(e.target.checked)}
                className="mt-1 size-4 accent-[var(--color-brand)]"
              />
              <span>
                <span className="font-semibold text-ink">Show your team on the page</span>
                <span className="block text-muted">
                  {tier === "team" ? "Lists the people clients can book with." : "Team plan."}
                </span>
              </span>
            </label>
          </fieldset>
        </section>
      </div>

      <div className="space-y-3 lg:sticky lg:top-6 lg:self-start">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Preview</h2>
          <a className="text-sm font-semibold text-brand" href={`/${props.slug}`} target="_blank" rel="noopener">
            Open live page ↗
          </a>
        </div>
        <div className="h-[34rem] overflow-hidden rounded-[18px] border border-line shadow-soft" data-testid="design-preview">
          <Mock
            design={design}
            color={hex && readable ? hex : null}
            name={props.name}
            headline={headline}
            services={props.services}
            team={props.team}
          />
        </div>
        {!locked ? (
          <button className="btn-primary w-full" disabled={pending || templateLocked || !readable}>
            {pending ? "Saving…" : "Save design"}
          </button>
        ) : (
          <Link className="btn-primary w-full" href={upgradeUrl("pro")}>
            Unlock templates with Pro
          </Link>
        )}
        <FormStatus state={state} />
      </div>
    </form>
  );
}
