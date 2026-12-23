/** Instant answers on Help & support: the questions owners ask most, each with a link to where it's done. */
export type Answer = { q: string; a: string; link?: { label: string; href: string }; keywords?: string };
export type AnswerGroup = { title: string; answers: Answer[] };

export const SUPPORT_ANSWERS: AnswerGroup[] = [
  {
    title: "Getting started",
    answers: [
      {
        q: "How do I share my booking page?",
        a: "Open Scheduling and use the copy button next to your booking page link, then paste it in WhatsApp, Instagram or your email signature. Settings → Share & embed also has the code to put the page on your website (WordPress, Wix, Squarespace or Shopify).",
        link: { label: "Share & embed", href: "/app/settings/share" },
        keywords: "link url website embed instagram",
      },
      {
        q: "How do I set my working hours and days off?",
        a: "Go to Availability to set your weekly hours. Add holidays or change the hours of a single day there too. You can also use Create → Time off in the top bar to close a day quickly.",
        link: { label: "Availability", href: "/app/settings/hours" },
        keywords: "hours schedule holiday vacation closed",
      },
      {
        q: "How do I add or change a service?",
        a: "Open Scheduling and choose New service, or click a service to edit it. Set its name, length and price; under More options you'll find the location (in person, phone, Google Meet, Teams or Zoom), gaps before and after, and colour.",
        link: { label: "Scheduling", href: "/app/services" },
        keywords: "event type appointment price duration",
      },
      {
        q: "How do I change my business name, logo or time zone?",
        a: "Settings → Business has your name, short description, logo, WhatsApp number, address, country, time zone and currency. Booking page design (templates, colours and fonts) is under Settings → Booking page.",
        link: { label: "Business settings", href: "/app/settings" },
        keywords: "logo currency timezone description profile",
      },
    ],
  },
  {
    title: "Bookings",
    answers: [
      {
        q: "Why can't clients see some times?",
        a: "A time is hidden when it's outside your hours, on a holiday, already booked, inside the minimum notice or beyond how far ahead clients can book (both in Settings → Business, or set per service), over a service's daily or weekly limit, blocked by a gap before or after a service, a team member's daily cap, or busy in a connected calendar.",
        link: { label: "Check availability", href: "/app/settings/hours" },
        keywords: "slots missing not showing unavailable times empty",
      },
      {
        q: "Can clients reschedule or cancel by themselves?",
        a: "Yes. Every confirmation has a link to change or cancel the booking. Choose how late they can do it and how many times under Settings → Business → Cancellations and changes.",
        link: { label: "Cancellation rules", href: "/app/settings" },
        keywords: "reschedule cancel policy change",
      },
      {
        q: "How do I add a walk-in or phone booking?",
        a: "On the Team plan, use Create → Booking in the top bar to book a client yourself. You can also mark clients as arrived, late or no-show.",
        link: { label: "New booking", href: "/app/bookings/new" },
        keywords: "walk in phone manual front desk",
      },
      {
        q: "Can clients choose how long, or bring other people?",
        a: "Yes. On Pro, add other lengths to a 1:1 service under More options (for example 30, 60 and 90 minutes) and clients pick one before choosing a time. Clients can also invite up to 10 guests by email: guests get the invitation with a calendar file, reminders, and a note if the booking moves or is cancelled.",
        link: { label: "Services", href: "/app/services" },
        keywords: "duration length longer shorter guests invite attendees add people",
      },
      {
        q: "How does team assignment and round robin work?",
        a: "On Team, under Team choose who gets “Anyone available” bookings: the least busy that day, round robin taking turns, or round robin evening out the week. Give people high, normal or low priority, a daily cap, and their own booking link (yourpage/with/name).",
        link: { label: "Team", href: "/app/team" },
        keywords: "round robin team staff assign priority cap personal link member",
      },
      {
        q: "How do I export my bookings or clients?",
        a: "Open Bookings and click Export to download a spreadsheet (CSV) of your bookings. Your client list is under Clients.",
        link: { label: "Bookings", href: "/app/bookings" },
        keywords: "csv excel download export",
      },
    ],
  },
  {
    title: "Reminders and messages",
    answers: [
      {
        q: "How do reminders work?",
        a: "Clients who give an email get confirmations and reminders automatically. For WhatsApp, open Reminders and tap Send: WhatsApp opens with the message ready, with no message fees. On Pro, CalBuz can send WhatsApp reminders for you the day before.",
        link: { label: "Reminders", href: "/app/reminders" },
        keywords: "whatsapp email reminder no-show message",
      },
      {
        q: "My clients aren't getting emails",
        a: "Ask them to check spam or promotions, and check the client entered an email when booking. Settings → Business → \"Clients get confirmations by\" chooses whether clients are contacted by WhatsApp, email or both.",
        link: { label: "Business settings", href: "/app/settings" },
        keywords: "email spam not received confirmation",
      },
    ],
  },
  {
    title: "Calendars and video",
    answers: [
      {
        q: "How do I connect Google Calendar or Outlook?",
        a: "Go to Integrations → Calendars and video and click Connect. Free includes one calendar; Pro adds more calendars and Zoom. For Google Meet links, connect Google Calendar and set the service's location to Google Meet.",
        link: { label: "Integrations", href: "/app/integrations" },
        keywords: "google outlook microsoft calendar sync meet zoom teams",
      },
      {
        q: "My calendar events aren't blocking times",
        a: "In Integrations, check \"Busy times block booking slots\" is ticked for that calendar. Events marked as Free (not Busy) in your calendar don't block times.",
        link: { label: "Integrations", href: "/app/integrations" },
        keywords: "double booking busy conflict calendar",
      },
    ],
  },
  {
    title: "Plans and billing",
    answers: [
      {
        q: "What's the difference between Free, Pro and Team?",
        a: "Free covers unlimited services and bookings for one person. Pro adds branding with no CalBuz badge, deposits, automatic WhatsApp reminders, more calendars, Zoom, routing forms and integrations. Team adds up to 5 staff (more on request), round robin, walk-ins, the clinic queue, up to 5 brands under one login, sending from your own email address and the Members API.",
        link: { label: "Compare plans", href: "/pricing" },
        keywords: "price pricing plan upgrade pro team free",
      },
      {
        q: "How do I upgrade, cancel or get a refund?",
        a: "Settings → Plan & billing to upgrade. New accounts get Pro free for their first month, and you return to Free automatically unless you subscribe. To cancel, use Manage billing on the same page: you keep your plan until the end of the period. Every payment can be refunded in full within 14 days.",
        link: { label: "Plan & billing", href: "/app/settings/billing" },
        keywords: "cancel refund subscription invoice payment",
      },
      {
        q: "What happens when my free Pro or trial ends?",
        a: "You move to Free automatically, with no charge. Your bookings, clients and services stay, and your Pro settings are saved for when you upgrade.",
        link: { label: "Plan & billing", href: "/app/settings/billing" },
        keywords: "trial expire ends downgrade",
      },
      {
        q: "How do I add staff?",
        a: "Staff are on the Team plan (up to 5 people). Open Team to add someone, choose their services and hours, and give them access to their own schedule or the front desk.",
        link: { label: "Team", href: "/app/team" },
        keywords: "staff employee team member",
      },
    ],
  },
];

/** Does an answer match the search text? Every word must appear in the question, answer or keywords. */
export function answerMatches(x: Answer, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${x.q} ${x.a} ${x.keywords ?? ""}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}
