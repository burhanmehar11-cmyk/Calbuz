"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { FormStatus } from "@/components/form-status";
import { SubmitButton } from "@/components/submit-button";
import { upgradeUrl } from "@/lib/access";
import {
  EMAIL_TAGS,
  FOLLOW_UP_CHOICES,
  formatLead,
  MAX_REMINDERS,
  REMINDER_CHOICES,
  type EmailReminder,
  type FollowUpEmail,
} from "@/lib/email-reminders";
import { saveEmailReminders } from "./actions";

type Row = { minutesBefore: string; subject: string; message: string };

const toRow = (r?: EmailReminder): Row => ({
  minutesBefore: r ? String(r.minutesBefore) : "off",
  subject: r?.subject ?? "",
  message: r?.message ?? "",
});

export function EmailRemindersForm({
  reminders,
  followUp,
  pro,
}: {
  reminders: EmailReminder[];
  followUp: FollowUpEmail | null;
  pro: boolean;
}) {
  const [state, action] = useActionState(saveEmailReminders, undefined);
  const slots = pro ? MAX_REMINDERS : 1;
  const [rows, setRows] = useState<Row[]>(() => Array.from({ length: slots }, (_, i) => toRow(reminders[i])));
  const [after, setAfter] = useState(followUp ? String(followUp.minutesAfter) : "off");
  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const tags = (
    <span className="text-xs text-muted">
      Tags:{" "}
      {EMAIL_TAGS.map((t) => (
        <code key={t} className="mr-1 rounded bg-canvas px-1 py-0.5">
          [{t}]
        </code>
      ))}
    </span>
  );

  return (
    <form action={action} className="space-y-4" data-testid="email-reminders">
      <div className="space-y-3">
        {rows.map((row, i) => (
          <fieldset key={i} className="rounded-xl border border-line p-4" data-testid={`reminder-${i + 1}`}>
            <legend className="px-1 text-sm font-bold">Reminder {i + 1}</legend>
            <label className="label" htmlFor={`minutesBefore-${i}`}>
              Send
            </label>
            <select
              id={`minutesBefore-${i}`}
              name="minutesBefore"
              className="field"
              value={row.minutesBefore}
              onChange={(e) => set(i, { minutesBefore: e.target.value })}
            >
              <option value="off">Off</option>
              {REMINDER_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {formatLead(m)} before
                </option>
              ))}
            </select>
            {pro && row.minutesBefore !== "off" ? (
              <div className="mt-3 space-y-2">
                <label className="label">
                  Subject <span className="font-normal text-muted">(optional)</span>
                  <input
                    className="field"
                    name="subject"
                    maxLength={150}
                    value={row.subject}
                    onChange={(e) => set(i, { subject: e.target.value })}
                    placeholder="Reminder: [service], [date] [time]"
                  />
                </label>
                <label className="label">
                  Message <span className="font-normal text-muted">(optional, above the booking details)</span>
                  <textarea
                    className="field min-h-20"
                    name="message"
                    maxLength={2000}
                    value={row.message}
                    onChange={(e) => set(i, { message: e.target.value })}
                    placeholder="Hi [name], see you [date] at [time]. Please bring your reports."
                  />
                </label>
              </div>
            ) : (
              <>
                <input type="hidden" name="subject" value="" />
                <input type="hidden" name="message" value="" />
              </>
            )}
          </fieldset>
        ))}
        {pro ? tags : null}
      </div>

      <fieldset className="rounded-xl border border-line p-4" data-testid="follow-up-email">
        <legend className="px-1 text-sm font-bold">Follow-up after the visit {pro ? null : <span className="font-normal text-muted">· Pro</span>}</legend>
        {pro ? (
          <>
            <label className="label" htmlFor="followUpAfter">
              Send
            </label>
            <select id="followUpAfter" name="followUpAfter" className="field" value={after} onChange={(e) => setAfter(e.target.value)}>
              <option value="off">Off</option>
              {FOLLOW_UP_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {formatLead(m)} after
                </option>
              ))}
            </select>
            {after !== "off" ? (
              <div className="mt-3 space-y-2">
                <label className="label">
                  Subject <span className="font-normal text-muted">(optional)</span>
                  <input className="field" name="followUpSubject" maxLength={150} defaultValue={followUp?.subject ?? ""} placeholder="Thank you from [business]" />
                </label>
                <label className="label">
                  Message
                  <textarea
                    className="field min-h-20"
                    name="followUpMessage"
                    maxLength={2000}
                    defaultValue={followUp?.message ?? ""}
                    placeholder="Thanks for visiting, [name]! Leave us a review: https://…"
                  />
                </label>
                <p className="hint">Sent with a “Book again” button. Clients marked as no-shows don’t get it.</p>
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted">
            Thank clients, ask for a review and invite them back.{" "}
            <Link className="font-semibold text-brand" href={upgradeUrl("pro")}>
              Upgrade to Pro
            </Link>{" "}
            for up to {MAX_REMINDERS} reminders, your own wording and follow-ups.
          </p>
        )}
      </fieldset>

      <SubmitButton>Save emails</SubmitButton>
      <FormStatus state={state} />
    </form>
  );
}
