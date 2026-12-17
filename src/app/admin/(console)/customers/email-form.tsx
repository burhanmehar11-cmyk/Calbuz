"use client";

import { useState, useTransition } from "react";
import { FormStatus } from "@/components/form-status";
import { emailCustomer, type CustomerEmailState } from "./email-actions";

const TEMPLATES = {
  blank: { label: "Blank", subject: "", heading: "", body: "" },
  pro_month: {
    label: "Free Pro month",
    subject: "Your CalBuz account is now on Pro, free for a month",
    heading: "You're on Pro, {first_name}!",
    body: [
      "Thanks for trying CalBuz! As a thank-you for testing it, we've upgraded your account to the Pro plan, free for one month. There's nothing you need to do: Pro is already switched on.",
      "Pro adds things like:\n• Premium booking page templates, your own colours and fonts, and no CalBuz badge\n• Automatic WhatsApp reminders the day before\n• Multiple calendars and Zoom\n• Routing forms, Slack, HubSpot and Mailchimp\n• Analytics and website embeds",
      "Please keep testing and tell us what you think: what works, what's confusing and what's missing. Just reply to this email, or use Help & support in your dashboard. A real person reads every message.",
      "Enjoy!\nThe CalBuz team",
    ].join("\n\n"),
  },
  feedback: {
    label: "Ask for feedback",
    subject: "Quick question about CalBuz",
    heading: "How's CalBuz working for you, {first_name}?",
    body: [
      "You've been using CalBuz for a little while, and we'd love to hear how it's going.",
      "What's working well, what's confusing, and what's the one thing you wish it did? Just reply to this email. A real person reads every message.",
      "Thanks!\nThe CalBuz team",
    ].join("\n\n"),
  },
} as const;
type TemplateId = keyof typeof TEMPLATES;

/** Staff write a one-off email to this account holder. Controlled inputs, so the text stays put after sending. */
export function CustomerEmailForm({ userId, to }: { userId: string; to: string }) {
  const [template, setTemplate] = useState<TemplateId>("blank");
  const [subject, setSubject] = useState("");
  const [heading, setHeading] = useState("");
  const [body, setBody] = useState("");
  const [button, setButton] = useState(true);
  const [state, setState] = useState<CustomerEmailState>(undefined);
  const [pending, start] = useTransition();

  const pick = (id: TemplateId) => {
    setTemplate(id);
    setSubject(TEMPLATES[id].subject);
    setHeading(TEMPLATES[id].heading);
    setBody(TEMPLATES[id].body);
    setState(undefined);
  };

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!window.confirm(`Send “${subject}” to ${to}?`)) return;
        start(async () => setState(await emailCustomer({ userId, subject, heading, body, button })));
      }}
    >
      <FormStatus state={state} />
      <p className="text-sm text-muted">
        Sent from the CalBuz team address to <span className="font-semibold text-ink">{to}</span>. Replies come back to that address. Use{" "}
        <code>{"{first_name}"}</code> for their first name; a blank line starts a new paragraph, and lines starting with “• ” become a list.
      </p>
      <div>
        <label className="label" htmlFor="ce-template">Start from</label>
        <select id="ce-template" className="field" value={template} onChange={(e) => pick(e.target.value as TemplateId)}>
          {Object.entries(TEMPLATES).map(([id, t]) => (
            <option key={id} value={id}>{t.label}</option>
          ))}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="ce-subject">Subject</label>
        <input id="ce-subject" className="field" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={160} required />
      </div>
      <div>
        <label className="label" htmlFor="ce-heading">Heading <span className="font-normal text-muted">(optional, defaults to the subject)</span></label>
        <input id="ce-heading" className="field" value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={120} />
      </div>
      <div>
        <label className="label" htmlFor="ce-body">Message</label>
        <textarea id="ce-body" className="field" rows={10} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} required />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-brand" checked={button} onChange={(e) => setButton(e.target.checked)} />
        Add an “Open CalBuz” button
      </label>
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "Sending…" : "Send email"}
      </button>
    </form>
  );
}
