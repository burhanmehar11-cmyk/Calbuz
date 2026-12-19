/** Product news sent once to every account, by email (unless they opted out) and in the app's bell. */
export type Announcement = {
  key: string;
  subject: string;
  heading: string;
  paragraphs: string[];
  /** The main button under the paragraphs. Leave out when every section has its own. */
  button?: { label: string; path: string };
  /** Numbered tips under the paragraphs, each with its own button. */
  sections?: { title: string; body: string; button: { label: string; path: string } }[];
  /** The pill above the heading. Defaults to "Product update". */
  badge?: string;
  notification: { title: string; body: string; href: string };
  /** Shown to staff above the Send button. */
  note?: string;
};

export const ANNOUNCEMENTS: Announcement[] = [
  {
    key: "2026-12-booking-team-upgrades",
    subject: "New in CalBuz: clients choose the length, invite guests, and smarter team bookings",
    heading: "Bookings that fit how you work",
    paragraphs: [
      "We've just upgraded how booking and team scheduling work in CalBuz. Here's what's new:",
    ],
    sections: [
      {
        title: "Clients choose how long (Pro).",
        body: "Offer 30, 60 or 90 minutes on one service. Clients pick a length, then see only the times that fit. Add lengths under More options on any 1:1 service.",
        button: { label: "Edit my services", path: "/app/services" },
      },
      {
        title: "Guests and better limits (all plans).",
        body: "Clients can invite up to 10 people. Guests get the invite, calendar file, reminders and any change. Each service can also have its own notice, booking window and weekly limit.",
        button: { label: "Set service limits", path: "/app/services" },
      },
      {
        title: "Smarter team scheduling (Team).",
        body: "Choose how “Anyone available” is shared: least busy, take turns, or even out the week. Set each person's priority and daily cap, and share their own booking link.",
        button: { label: "Open Team", path: "/app/team" },
      },
    ],
    notification: {
      title: "New: choose the length, invite guests, smarter teams",
      body: "Clients can pick a length and invite guests. Set limits per service, and share bookings fairly across your team.",
      href: "/app/services",
    },
  },
  {
    key: "2026-12-make-it-yours",
    badge: "Tips",
    subject: "Make your booking page look like you",
    heading: "Make your booking page look like you",
    paragraphs: [
      "People decide whether to book you in a few seconds. A page with your logo, a short description and your colours looks like a business. A blank default looks like a test.",
      "Two quick upgrades:",
    ],
    sections: [
      {
        title: "Make the page yours.",
        body: "Add your logo and a one-line description in Business settings, on every plan. On Pro, choose a template and your own colours, fonts and cover photo.",
        button: { label: "Customise my page", path: "/app/settings" },
      },
      {
        title: "Never get double-booked.",
        body: "Connect Google Calendar or Outlook, on every plan. Times you're already busy disappear from your booking page, and every new booking lands in your calendar, with a Google Meet link if you want one.",
        button: { label: "Connect my calendar", path: "/app/integrations" },
      },
    ],
    notification: {
      title: "Make your booking page look like you",
      body: "Add your logo, a short description and your colours, and connect your calendar so you're never double-booked.",
      href: "/app/settings",
    },
  },
  {
    key: "2026-12-new-features",
    subject: "New in CalBuz: WhatsApp reminders, routing forms, booking page templates and more",
    heading: "New in CalBuz this week",
    paragraphs: [
      "We've just shipped some of the features you've asked for most. Here's what's new and which plan includes each one:",
      "• WhatsApp reminders (all plans): a ready-made reminder for every booking in your client's language, sent in one tap from your own WhatsApp with no fees. On Pro, CalBuz sends them for you the day before\n• Routing forms (Pro): ask a few questions first, then send each client to the right service, teammate, website or message\n• Booking page templates: Classic stays free; Minimal, Bold, Soft, Editorial and Midnight on Pro, and Studio with your team on Team\n• Your own colours, fonts, corners, layout and cover, with a live preview (Pro)\n• Slack, Microsoft Teams and Google Chat alerts for every booking (Pro)\n• HubSpot contacts and meetings, and Mailchimp audiences, from your bookings (Pro)\n• Meta Pixel and Google Analytics conversion tracking (Pro)\n• Filter your bookings by event type (all plans)",
      "On Free? Try Pro free for 14 days from Plan & billing, with no card needed.",
    ],
    button: { label: "See what's new", path: "/features" },
    notification: {
      title: "New: WhatsApp reminders, routing forms and more",
      body: "Remind clients on WhatsApp, route clients to the right service, design your booking page, and connect Slack, HubSpot and Mailchimp.",
      href: "/features",
    },
  },
  {
    key: "2026-12-whatsapp-reminders",
    note: "Only for accounts that already got “New in CalBuz this week” before WhatsApp reminders were added to it. If you haven't sent that one yet, send it instead: it already includes WhatsApp reminders.",
    subject: "WhatsApp reminders in CalBuz: fewer no-shows, no message fees",
    heading: "Remind clients on WhatsApp",
    paragraphs: [
      "Your clients read WhatsApp faster than email. CalBuz now makes WhatsApp reminders part of your day:",
      "• One-tap reminders (all plans): open Reminders, tap Send and press send in WhatsApp. No message fees\n• Ready-made messages in English, Spanish, French, Arabic, Urdu and Roman Urdu\n• Your own wording for every template (Pro)\n• Automatic reminders the day before, for clients who opt in when they book (Pro)\n• Clinic queue tickets and “your turn” alerts (Team)",
      "Clients can reply STOP at any time, and email reminders keep covering everyone else.",
    ],
    button: { label: "See how it works", path: "/features/whatsapp-reminders" },
    notification: {
      title: "New: WhatsApp appointment reminders",
      body: "Send each reminder in one tap with no fees, or let CalBuz send them the day before on Pro.",
      href: "/features/whatsapp-reminders",
    },
  },
];

export const announcementByKey = (key: string) => ANNOUNCEMENTS.find((a) => a.key === key);
