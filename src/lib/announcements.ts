import type { FounderLetter } from "./founder-letter";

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
  /** Who it comes from: the founder's own address (FOUNDER_FROM) instead of hello@. */
  sender?: "founder";
  /**
   * A personal letter instead of the product-update layout: `heading` is the greeting
   * and `paragraphs` the letter. Links starting with "/" point into CalBuz.
   */
  letter?: Omit<FounderLetter, "greeting" | "paragraphs">;
};

export const ANNOUNCEMENTS: Announcement[] = [
  {
    key: "2026-12-nine-new-features",
    subject: "New in CalBuz: waiting list, gift cards, reviews, eight languages and more",
    heading: "Nine new features",
    paragraphs: [
      "This is our biggest update so far. Fill cancelled times, sell gift cards, show reviews and take bookings in your clients’ language. All of it is live in your account now.",
      "Nothing changes on your booking page until you turn it on. Features marked Pro are on Pro and Team.",
    ],
    sections: [
      {
        title: "Waiting list (Pro).",
        body: "When you’re full, clients say which days suit them. If a time opens, everyone it suits gets an email, and the first to book gets it.",
        button: { label: "Turn on the waiting list", path: "/app/waitlist" },
      },
      {
        title: "Gift cards (Pro).",
        body: "Sell gift cards on your booking page. You’re paid directly, we take no commission, and the code pays for visits online or at your desk.",
        button: { label: "Set up gift cards", path: "/app/gift-cards" },
      },
      {
        title: "Ratings and reviews (Pro).",
        body: "Clients are asked after their visit, and their stars show on your booking page. Only people who had a booking can leave a review.",
        button: { label: "Turn on reviews", path: "/app/reviews" },
      },
      {
        title: "Booking pages in eight languages (all plans).",
        body: "English, Spanish, French, German, Portuguese, Italian, Arabic or Urdu, with client emails to match. On Pro, offer several and let visitors choose.",
        button: { label: "Choose a language", path: "/app/settings/languages" },
      },
      {
        title: "Service extras (Pro).",
        body: "Let clients add extras when they book, each with its own price and minutes. They only see times that are long enough.",
        button: { label: "Add extras to a service", path: "/app/services" },
      },
      {
        title: "Invoices with tax (Pro).",
        body: "Set your own taxes and turn a booking into a numbered invoice in one press, or let CalBuz send it when the booking is paid.",
        button: { label: "Set up invoices", path: "/app/settings/invoices" },
      },
      {
        title: "Copies for a colleague (Pro).",
        body: "Your receptionist or partner can get your booking emails without your password.",
        button: { label: "Add a colleague", path: "/app/settings/copies" },
      },
      {
        title: "Rooms and equipment (Team).",
        body: "Say how many rooms or machines you have, and the same one is never booked twice.",
        button: { label: "Add a room", path: "/app/rooms" },
      },
      {
        title: "Staff commission (Team).",
        body: "Give each person a rate and see what their visits come to for any week or month.",
        button: { label: "Set a rate", path: "/app/commission" },
      },
      {
        title: "Your brand, not ours.",
        body: "On Pro and Team, your booking pages and client emails now show only your brand. On Team, your dashboard can too: your logo, name and colour in place of ours.",
        button: { label: "Add your brand", path: "/app/settings/white-label" },
      },
      {
        title: "A shorter menu.",
        body: "The pages you use every day stay in sight. The rest is in three categories: Booking tools, Client care and Sales. Press one to open it, and we remember which ones you leave open.",
        button: { label: "Open your dashboard", path: "/app" },
      },
      {
        title: "One more you may have missed.",
        body: "On every plan you can ask clients nine kinds of questions when they book.",
        button: { label: "See all features", path: "/features" },
      },
    ],
    notification: {
      title: "Nine new features: waiting list, gift cards, reviews and more",
      body: "Also new: booking pages in eight languages, service extras, invoices with tax, rooms, staff commission and copies for colleagues.",
      href: "/features",
    },
  },
  {
    key: "2026-12-founder-hello",
    sender: "founder",
    subject: "You're awesome",
    heading: "Howdy",
    paragraphs: [
      "Welcome to CalBuz.",
      "Quick story time…",
      "I started CalBuz in 2026 because:\n1. Booking a haircut, a lesson or a check-up still meant endless back-and-forth messages\n2. The big scheduling tools felt made for offices, not for salons, clinics, tutors and coaches\n3. Clients answer WhatsApp much faster than they read email",
      "So CalBuz gives you a booking page that takes appointments day and night, reminders your clients actually see, and a free plan with no time limit.",
      "If anything is confusing or missing, just hit reply. It comes straight to me, and I read every message.",
    ],
    letter: {
      closing: { text: "Now it's yours too.", link: { label: "Set up your booking page.", url: "/app" } },
      signature: {
        name: "Burhan",
        role: "Founder, CalBuz",
        avatar: "/brand/founder-dance-2.gif",
        links: [
          { label: "calbuz.com", url: "/" },
          { label: "Product Hunt", url: "https://www.producthunt.com/products/calbuz" },
        ],
      },
      worksWith: ["Google Calendar", "Outlook", "Zoom", "Google Meet", "WhatsApp", "Slack", "HubSpot", "PayPal"],
      promo: {
        tag: "Free for 30 days",
        title: "Ready to fill your calendar?",
        body: "Try Pro free for a month: automatic WhatsApp reminders, your own colours and templates, routing forms and more. No card needed, and you go back to Free on your own if you don't upgrade.",
        button: { label: "Start my free month", url: "/app/settings/billing" },
      },
      promisesTitle: "We've got your back",
      promises: [
        { icon: "🎁", title: "Free plan, no time limit" },
        { icon: "💬", title: "WhatsApp reminders on every plan" },
        { icon: "🙋", title: "A real person replies" },
      ],
    },
    notification: {
      title: "A hello from Burhan, CalBuz's founder",
      body: "Thanks for being here. Reply to his email any time: it goes straight to him.",
      href: "/app",
    },
  },
  {
    key: "2026-12-brands-sender-members",
    subject: "New in CalBuz: several brands, your own email sender, and member perks",
    heading: "Built from your feedback",
    paragraphs: [
      "Some of you run more than one business, want clients to get emails from your own address, or sell memberships. Until now CalBuz couldn't do those things. After hearing from you, we built them, and they're live now:",
    ],
    sections: [
      {
        title: "Several brands under one login (Team).",
        body: "Run up to 5 brands, each with its own booking page, services, hours and clients, and switch between them from your account menu. One Team plan covers them all.",
        button: { label: "Add a brand", path: "/app/settings/brands" },
      },
      {
        title: "Send emails from your own address (Team).",
        body: "Confirmations and reminders can come from an address at your own domain, like hello@yourstudio.com, and replies come straight to you. Add a few DNS records and CalBuz checks them for you.",
        button: { label: "Set up my sender", path: "/app/settings/email" },
      },
      {
        title: "Members and member perks (Pro).",
        body: "Give each member a personal booking link with free sessions every quarter, a member discount or members-only services. On Team, keep members in sync with your own system through the Members API.",
        button: { label: "Open Members", path: "/app/members" },
      },
      {
        title: "Download all your data (all plans).",
        body: "Get your services, hours, staff, clients and bookings as one file whenever you like, from Settings.",
        button: { label: "Open Settings", path: "/app/settings" },
      },
    ],
    notification: {
      title: "New: several brands, your own email sender, member perks",
      body: "Run up to 5 brands from one login, send emails from your own address, and give members free sessions and discounts.",
      href: "/features",
    },
  },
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
