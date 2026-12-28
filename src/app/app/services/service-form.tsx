"use client";

import { hasPro, hasTeam, PACKAGE_LIMIT, upgradeUrl } from "@/lib/access";
import { useActionState, useState } from "react";
import Link from "next/link";
import { saveService } from "../actions";
import { FormError } from "@/components/form-error";
import { keepFields } from "@/components/keep-fields";
import { NeedPills } from "@/components/need-pills";
import { SubmitButton } from "@/components/submit-button";
import type { BookingQuestion, Business, ServiceExtra, TaxSettings } from "@/db/schema";
import { extraInputs } from "@/lib/extras";
import { currencySymbol } from "@/lib/money";
import { taxLabel, taxNames } from "@/lib/tax";
import { ExtrasEditor } from "./extras-editor";
import { QuestionsEditor } from "./questions-editor";
import { WriteWithAi } from "./write-with-ai";

export interface ServiceFormValues {
  id?: string;
  name: string;
  description: string;
  kind: "one_on_one" | "group" | "package";
  sessionsCount: number;
  allowRecurring: boolean;
  collective: boolean;
  couponCode: string;
  couponPercent: string;
  membersOnly: boolean;
  memberDiscountPercent: string;
  memberFreePerQuarter: string;
  durationMinutes: number;
  price: string;
  taxFree: boolean;
  deposit: string;
  capacity: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  maxPerDay: string;
  maxPerWeek: string;
  /** Hours, empty = the business default. */
  minNoticeHours: string;
  /** Days, empty = the business default. */
  bookingWindowDays: string;
  /** Extra lengths clients may pick, comma separated. */
  durationOptions: string;
  requiresApproval: boolean;
  waitlist: boolean;
  active: boolean;
  locationKind: "in_person" | "google_meet" | "zoom" | "teams" | "phone" | "custom";
  locationDetail: string;
  redirectUrl: string;
  redirectWithDetails: boolean;
  color: string;
  staffIds: string[];
  /** Rooms and equipment a visit takes up. */
  needs: { roomId: string; needed: number }[];
  questions: BookingQuestion[];
  extras: ServiceExtra[];
  /** Days after a completed visit to send the follow-up; null = off. */
  followUpDays: number | null;
}

const LENGTHS = [15, 30, 45, 60, 90];
const COLORS = ["#3B35E1", "#0284C7", "#DB2777", "#F97316", "#FFB020", "#12805C", "#0E0F17"];

const KINDS = [
  { id: "one_on_one", title: "1:1", diagram: "You → 1 client", example: "Haircut, consultation, tuition" },
  { id: "group", title: "Group", diagram: "You → many clients", example: "Classes, workshops" },
  { id: "package", title: "Package", diagram: "Several sessions, one price", example: "Coaching, lesson packs" },
] as const;

export function ServiceForm({
  initial,
  plan,
  staff,
  rooms,
  currency,
  tax,
  clinicQueue = false,
  ai = false,
}: {
  initial: ServiceFormValues;
  plan: Business["plan"];
  staff: { id: string; name: string }[];
  rooms: { id: string; name: string; quantity: number }[];
  currency: string;
  /** The tax the business charges, if it has set one up. */
  tax: TaxSettings | null;
  /** The clinic queue is on: offer the WhatsApp follow-up interval. */
  clinicQueue?: boolean;
  /** The AI features are set up: offer "Write with AI" (Pro). */
  ai?: boolean;
}) {
  const [state, action, pending] = useActionState(saveService, undefined);
  const pro = hasPro({ plan });
  const [kind, setKind] = useState(initial.kind);
  const [length, setLength] = useState(initial.durationMinutes);
  const [custom, setCustom] = useState(!LENGTHS.includes(initial.durationMinutes));
  const [color, setColor] = useState(initial.color);
  const [questions, setQuestions] = useState(initial.questions);
  const [extras, setExtras] = useState(() => extraInputs(initial.extras, currency));
  const [description, setDescription] = useState(initial.description);
  const symbol = currencySymbol(currency);
  const presetFollowUp =
    initial.followUpDays === null ? "off" : [3, 7, 14, 30].includes(initial.followUpDays) ? String(initial.followUpDays) : "custom";
  const [followUp, setFollowUp] = useState(presetFollowUp);

  return (
    <form action={action} onSubmit={keepFields(action)} className="space-y-5">
      {initial.id ? <input type="hidden" name="id" value={initial.id} /> : null}
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="durationMinutes" value={length} />
      <input type="hidden" name="color" value={color} />

      <section className="card space-y-4 p-5">
        <fieldset>
          <legend className="label">Type</legend>
          <div className="grid grid-cols-3 gap-2">
            {KINDS.map((k) => {
              const active = kind === k.id;
              const disabled = k.id === "package" && !pro;
              return (
                <button
                  key={k.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => setKind(k.id)}
                  aria-pressed={active}
                  className={`rounded-[12px] border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                    active ? "border-brand bg-tint" : "border-line bg-surface hover:border-brand"
                  }`}
                >
                  <span className="block font-bold">{k.title}</span>
                  <span className="mt-0.5 block text-xs font-semibold text-brand">{k.diagram}</span>
                  <span className="mt-1 block text-xs text-muted">{disabled ? "Locked · Pro" : k.example}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div>
          <label className="label" htmlFor="name">Name</label>
          <input className="field" id="name" name="name" required defaultValue={initial.name} placeholder="e.g. Haircut & blow-dry" />
        </div>

        <fieldset>
          <legend className="label">{kind === "package" ? "Length per session" : "Length"}</legend>
          <div className="flex flex-wrap gap-2">
            {LENGTHS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setLength(m);
                  setCustom(false);
                }}
                className={`btn-sm btn ${!custom && length === m ? "bg-brand text-on-brand" : "border border-line bg-surface"}`}
              >
                {m} min
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCustom(true)}
              className={`btn-sm btn ${custom ? "bg-brand text-on-brand" : "border border-line bg-surface"}`}
            >
              Custom
            </button>
          </div>
          {custom ? (
            <div className="mt-2 flex items-center gap-2">
              <input
                className="field w-28"
                type="number"
                min={5}
                max={720}
                step={5}
                value={length}
                onChange={(e) => setLength(Number(e.target.value))}
                aria-label="Length in minutes"
              />
              <span className="text-muted">minutes</span>
            </div>
          ) : null}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="price">{kind === "package" ? "Total package price" : "Price"} ({symbol})</label>
            <input className="field" id="price" name="price" inputMode="decimal" defaultValue={initial.price} required={kind === "package"} placeholder={kind === "package" ? "e.g. 200" : "0 for free"} />
          </div>
          {kind === "package" ? (
            <div>
              <label className="label" htmlFor="sessionsCount">Sessions per package</label>
              <input className="field" type="number" id="sessionsCount" name="sessionsCount" min={2} max={PACKAGE_LIMIT} required defaultValue={initial.sessionsCount} />
            </div>
          ) : pro ? <div>
            <label className="label" htmlFor="deposit">Deposit ({symbol}) <span className="font-normal text-muted">(optional)</span></label>
            <input className="field" id="deposit" name="deposit" inputMode="decimal" defaultValue={initial.deposit} placeholder="e.g. 500" />
            <p className="hint">Clients are asked to pay it after booking.</p>
          </div> : <Link href={upgradeUrl()} className="self-center text-sm font-semibold text-brand">Unlock packages, deposits, weekly visits, discount codes and Zoom with Pro →</Link>}
        </div>
        {tax ? (
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-brand" name="taxFree" defaultChecked={initial.taxFree} />
            <span>
              <strong>No {taxNames(tax)} on this service</strong>
              <span className="block text-sm text-muted">Otherwise {tax.lines.map(taxLabel).join(" and ")} {tax.lines.length > 1 ? "are" : "is"} {tax.included ? "in the price already." : "added to the price when someone books."}</span>
            </span>
          </label>
        ) : null}
        {kind === "package" && (
          <p className="rounded-xl bg-tint p-4 text-sm">Clients book the first session and pay once for the whole package. After you confirm payment, they can schedule the remaining sessions from their private booking link.</p>
        )}

        {pro && kind !== "package" && (
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-brand" name="allowRecurring" defaultChecked={initial.allowRecurring} />
            <span><strong>Allow weekly appointments</strong><span className="block text-sm text-muted">Up to four visits at the same local time. Clients pay for each visit separately.</span></span>
          </label>
        )}
        {pro && <details open={!!initial.couponCode}>
          <summary className="cursor-pointer font-semibold">Discount code</summary>
          <p className="hint">Applies to each weekly visit or to the total package price, not to extras. Leave the deposit empty. Clear the code to stop accepting it.</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="label">Code<input className="field" name="couponCode" maxLength={30} defaultValue={initial.couponCode} placeholder="WELCOME" /></label>
            <label className="label">Percent off<input className="field" name="couponPercent" type="number" min={1} max={99} defaultValue={initial.couponPercent} placeholder="15" /></label>
          </div>
        </details>}
        {pro && kind !== "package" && <details open={initial.membersOnly || !!initial.memberDiscountPercent || !!initial.memberFreePerQuarter} data-testid="member-perks">
          <summary className="cursor-pointer font-semibold">Member perks</summary>
          <p className="hint">For people on your Members list. They get these when they book from their personal member link.</p>
          <label className="mt-3 flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 accent-brand" name="membersOnly" defaultChecked={initial.membersOnly} />
            <span><strong>Members only</strong><span className="block text-sm text-muted">Hidden from your public page. Only members can see and book it.</span></span>
          </label>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="label">Free bookings per member each quarter<input className="field" name="memberFreePerQuarter" type="number" min={0} max={50} defaultValue={initial.memberFreePerQuarter} placeholder="0" /></label>
            <label className="label">Member discount (% off)<input className="field" name="memberDiscountPercent" type="number" min={0} max={100} defaultValue={initial.memberDiscountPercent} placeholder="0" /></label>
          </div>
          <p className="hint">Free bookings are used first, then the discount. Quarters are January–March, April–June, July–September and October–December.</p>
        </details>}
        {kind === "group" ? (
          <div>
            <label className="label" htmlFor="capacity">Seats per time</label>
            <input className="field w-28" id="capacity" name="capacity" type="number" min={2} max={500} defaultValue={Math.max(initial.capacity, 2)} />
          </div>
        ) : null}

        <div>
          <label className="label" htmlFor="description">Description <span className="font-normal text-muted">(optional)</span></label>
          <textarea className="field min-h-20 field-sizing-content" id="description" name="description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
          {ai && pro ? (
            <WriteWithAi description={description} onDescription={setDescription} questions={questions} onQuestion={(q) => setQuestions([...questions, q])} />
          ) : ai ? (
            <Link href={upgradeUrl()} className="mt-2 inline-block text-sm font-semibold text-brand">Let AI write it with Pro →</Link>
          ) : null}
        </div>
      </section>

      <details className="card group p-5" open={!!initial.id}>
        <summary className="cursor-pointer list-none font-bold">
          More options <span className="text-sm font-normal text-muted">location, rules, staff, colour</span>
        </summary>
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="locationKind">Location</label>
              <select className="field" id="locationKind" name="locationKind" defaultValue={initial.locationKind}>
                <option value="in_person">At your place</option>
                <option value="phone">Phone call</option>
                <option value="google_meet">Google Meet</option>
                <option value="teams">Microsoft Teams</option>
                <option disabled={!pro} value="zoom">Zoom{!pro && " · Pro"}</option>
                <option value="custom">Other</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="locationDetail">Location details <span className="font-normal text-muted">(optional)</span></label>
              <input className="field" id="locationDetail" name="locationDetail" defaultValue={initial.locationDetail} />
            </div>
          </div>
          <p className="hint -mt-2">
            Each booking gets a unique link when you connect Zoom, or enable adding bookings to Google Calendar (Meet) or Outlook
            Calendar (Teams, work or school accounts) in{" "}
            <Link className="font-semibold text-brand" href="/app/integrations">Integrations</Link>. For Meet or Teams you can paste one
            fixed link under details instead.
          </p>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label" htmlFor="bufferBeforeMinutes">Gap before</label>
              <input className="field" id="bufferBeforeMinutes" name="bufferBeforeMinutes" type="number" min={0} max={240} step={5} defaultValue={initial.bufferBeforeMinutes} />
            </div>
            <div>
              <label className="label" htmlFor="bufferAfterMinutes">Gap after</label>
              <input className="field" id="bufferAfterMinutes" name="bufferAfterMinutes" type="number" min={0} max={240} step={5} defaultValue={initial.bufferAfterMinutes} />
            </div>
            <div>
              <label className="label" htmlFor="maxPerDay">Max a day</label>
              <input className="field" id="maxPerDay" name="maxPerDay" type="number" min={1} defaultValue={initial.maxPerDay} placeholder="No limit" />
            </div>
          </div>
          <p className="hint -mt-2">Gaps are in minutes, for cleanup or travel.</p>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="label" htmlFor="maxPerWeek">Max a week</label>
              <input className="field" id="maxPerWeek" name="maxPerWeek" type="number" min={1} max={1000} defaultValue={initial.maxPerWeek} placeholder="No limit" />
            </div>
            <div>
              <label className="label" htmlFor="minNoticeHours">Notice (hours)</label>
              <input className="field" id="minNoticeHours" name="minNoticeHours" type="number" min={0} max={2160} step="any" defaultValue={initial.minNoticeHours} placeholder="Default" />
            </div>
            <div>
              <label className="label" htmlFor="bookingWindowDays">Book ahead (days)</label>
              <input className="field" id="bookingWindowDays" name="bookingWindowDays" type="number" min={1} max={730} defaultValue={initial.bookingWindowDays} placeholder="Default" />
            </div>
          </div>
          <p className="hint -mt-2">Weeks start on Monday. Leave notice and book-ahead empty to use your booking page settings.</p>
          {kind === "one_on_one" && (
            <div>
              <label className="label" htmlFor="durationOptions">
                Other lengths clients can pick <span className="font-normal text-muted">(minutes{pro ? "" : " · Pro"})</span>
              </label>
              <input
                className="field"
                id="durationOptions"
                name="durationOptions"
                defaultValue={initial.durationOptions}
                disabled={!pro}
                placeholder="e.g. 30, 90"
                data-testid="duration-options"
              />
              <p className="hint">The price stays the same. Clients choose a length before picking a time.</p>
            </div>
          )}

          <label className="flex items-start gap-3">
            <input type="checkbox" name="requiresApproval" defaultChecked={initial.requiresApproval} className="mt-1 size-5 accent-brand" />
            <span>
              <span className="block font-semibold">Approve each booking</span>
              <span className="text-sm text-muted">Clients send a request; you confirm it.</span>
            </span>
          </label>
          <label className={`flex items-start gap-3 ${pro ? "" : "opacity-60"}`} data-testid="waitlist-switch">
            <input type="checkbox" name="waitlist" defaultChecked={pro && initial.waitlist} disabled={!pro} className="mt-1 size-5 accent-brand" />
            <span>
              <span className="block font-semibold">Waiting list{pro ? "" : " · Pro"}</span>
              <span className="text-sm text-muted">When nothing suits a client{kind === "group" ? " or a class is full" : ""}, they can leave their days and get an email when a time opens.</span>
            </span>
          </label>
          <label className="flex items-start gap-3">
            <input type="checkbox" name="active" defaultChecked={initial.active} className="mt-1 size-5 accent-brand" />
            <span>
              <span className="block font-semibold">Show on my booking page</span>
            </span>
          </label>

          <div data-testid="redirect-settings">
            <label className="label" htmlFor="redirectUrl">
              After booking, send clients to{" "}
              <span className="font-normal text-muted">{pro ? "(optional)" : "· Pro"}</span>
            </label>
            <input
              className="field"
              id="redirectUrl"
              name="redirectUrl"
              type="url"
              inputMode="url"
              maxLength={500}
              disabled={!pro}
              defaultValue={initial.redirectUrl}
              placeholder="https://your-site.com/thank-you"
            />
            <p className="hint">
              {pro ? (
                "They see their confirmation first, then go to this page after a few seconds. Leave blank to stay on the confirmation page."
              ) : (
                <>
                  Send clients to your own thank-you page.{" "}
                  <Link className="font-semibold text-brand" href={upgradeUrl("pro")}>Upgrade to Pro</Link>
                </>
              )}
            </p>
            {pro ? (
              <label className="mt-2 flex items-start gap-3">
                <input type="checkbox" name="redirectWithDetails" defaultChecked={initial.redirectWithDetails} className="mt-1 size-5 accent-brand" />
                <span className="text-sm">
                  <span className="block font-semibold">Add booking details to the link</span>
                  <span className="text-muted">Booking code, times, service, status and the client’s contact details, for your own tracking.</span>
                </span>
              </label>
            ) : null}
          </div>

          {clinicQueue && kind === "one_on_one" ? (
            <div>
              <label className="label" htmlFor="followUp">WhatsApp follow-up</label>
              <div className="flex gap-2">
                <select
                  className="field"
                  id="followUp"
                  name="followUp"
                  value={followUp}
                  onChange={(e) => setFollowUp(e.target.value)}
                >
                  <option value="off">Off</option>
                  <option value="3">3 days after the visit</option>
                  <option value="7">7 days after the visit</option>
                  <option value="14">14 days after the visit</option>
                  <option value="30">30 days after the visit</option>
                  <option value="custom">Custom</option>
                </select>
                {followUp === "custom" ? (
                  <input
                    className="field w-28"
                    name="followUpCustom"
                    type="number"
                    min={1}
                    max={365}
                    aria-label="Days after the visit"
                    defaultValue={initial.followUpDays ?? 7}
                  />
                ) : null}
              </div>
              <p className="hint">One message with a “Book follow-up” button, sent to patients who opted in, in clinic time.</p>
            </div>
          ) : null}

          {staff.length > 0 ? (
            <fieldset>
              <legend className="label">Who does this?</legend>
              <div className="flex flex-wrap gap-2">
                {staff.map((s) => (
                  <label key={s.id}>
                    <input
                      type="checkbox"
                      name="staffIds"
                      value={s.id}
                      defaultChecked={initial.staffIds.length === 0 || initial.staffIds.includes(s.id)}
                      className="peer sr-only"
                    />
                    <span className="btn-sm btn border border-line bg-surface peer-checked:border-brand peer-checked:bg-tint peer-checked:text-brand">
                      {s.name}
                    </span>
                  </label>
                ))}
              </div>
              {kind === "one_on_one" && staff.length > 1 ? (
                <label className="mt-3 flex items-start gap-3">
                  <input type="checkbox" name="collective" defaultChecked={initial.collective} className="mt-1 size-5 accent-brand" />
                  <span>
                    <span className="block font-semibold">Everyone selected hosts together</span>
                    <span className="text-sm text-muted">
                      A collective meeting: clients see only times when all of them are free, and each booking goes on everyone’s schedule and calendar.
                    </span>
                  </span>
                </label>
              ) : null}
            </fieldset>
          ) : !hasTeam({ plan }) ? (
            <Link className="block text-sm font-semibold text-brand" href={upgradeUrl("team")}>Assign staff with Team →</Link>
          ) : null}

          {hasTeam({ plan }) ? (
            <fieldset>
              <legend className="label">Rooms and equipment</legend>
              {rooms.length ? (
                <>
                  <p className="hint">Choose what a visit needs. Clients see only times when enough of it is free.</p>
                  <NeedPills items={rooms.map((r) => ({ id: r.id, name: r.name, max: r.quantity, needed: initial.needs.find((n) => n.roomId === r.id)?.needed }))} />
                </>
              ) : (
                <p className="hint">Share one room or machine between services? <Link className="font-semibold text-brand" href="/app/rooms">Add it once</Link>, and it won’t be booked twice.</p>
              )}
            </fieldset>
          ) : null}

          <fieldset>
            <legend className="label">Colour</legend>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Colour ${c}`}
                  aria-pressed={color === c}
                  className={`size-9 rounded-full ring-offset-2 ${color === c ? "ring-2 ring-ink" : ""}`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </fieldset>
        </div>
      </details>

      {kind === "package" ? null : <ExtrasEditor items={extras} onChange={setExtras} symbol={symbol} group={kind === "group"} pro={pro} />}
      <QuestionsEditor items={questions} onChange={setQuestions} />

      <FormError message={state?.error} />
      <SubmitButton busy={pending}>{initial.id ? "Save changes" : "Add service"}</SubmitButton>
    </form>
  );
}
