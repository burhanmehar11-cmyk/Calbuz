/** Instant answers on Help & support: the questions owners ask most, each with a link to where it's done. */
export type Answer = {
  q: string;
  a: string;
  link?: { label: string; href: string };
  keywords?: string;
  /** Shown only once AI is switched on: see liveAnswers in src/server/site-content.ts. */
  needs?: "ai";
};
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
      {
        q: "How do I get the app on my phone?",
        a: "Open CalBuz in Safari on an iPhone, or in Chrome on Android, and go to Settings → Phone app. The steps there put CalBuz on your home screen with its own icon. You won't find it in the App Store or Google Play. It's on every plan.",
        link: { label: "Phone app", href: "/app/settings/phone" },
        keywords: "install download mobile iphone ipad android ios app store google play home screen icon",
      },
      {
        q: "Can my booking page be in another language?",
        a: "Yes. Settings → Languages has English, Spanish, French, German, Portuguese, Italian, Arabic and Urdu. Every plan can choose one; on Pro and Team you can offer several with a menu. Clients' emails come in the language they booked in. Your service names and your own texts stay as you wrote them.",
        link: { label: "Languages", href: "/app/settings/languages" },
        keywords: "translate translation spanish french german portuguese italian arabic urdu multilingual rtl",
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
        q: "Can several clients book the same time?",
        a: "Yes, on every plan. Choose Group as the type of service and set the seats per time. Clients see how many seats are left, and the time closes when the last one is taken. Everyone in an online class gets the same video link.",
        link: { label: "Scheduling", href: "/app/services" },
        keywords: "group class workshop seats capacity spots webinar",
      },
      {
        q: "Can I ask clients my own questions?",
        a: "Yes, on every plan. Open a service under Scheduling and choose Add a question, up to 10 per service. Clients can answer with text, one or several choices, a tick box, a number, a date, a phone number or a web link. The answers show with the booking.",
        link: { label: "Scheduling", href: "/app/services" },
        keywords: "custom field fields form intake consent checkbox required",
      },
      {
        q: "Can clients join a waiting list when I'm full?",
        a: "Yes, on Pro and Team. Open Waiting list and turn it on for your services. Clients choose the days and times that suit them, and get an email when one opens. It goes to whoever books first. Changes in a connected calendar are noticed once a day.",
        link: { label: "Waiting list", href: "/app/waitlist" },
        keywords: "waitlist full fully booked cancellation class no seats",
      },
      {
        q: "Can clients add extras to a service?",
        a: "Yes, on Pro and Team. Open a service and find Extras: up to 12, each with a name, a price or none, and the minutes it takes. Clients choose them first and then see only the times that are long enough.",
        link: { label: "Scheduling", href: "/app/services" },
        keywords: "add-on addon addons upsell option price time",
      },
      {
        q: "How do reviews work?",
        a: "On Pro and Team, open Reviews and press Turn on reviews. Clients are asked by email after their visit, and only people who had a booking can leave one. You can check reviews first, reply or hide one. The average counts hidden reviews too.",
        link: { label: "Reviews", href: "/app/reviews" },
        keywords: "rating ratings stars testimonials feedback google",
      },
      {
        q: "How do I stop a room or machine being booked twice?",
        a: "On Team, open Rooms, add the room or machine and how many you have, and tick the services that need it. Clients then only see times when one is free.",
        link: { label: "Rooms", href: "/app/rooms" },
        keywords: "resource resources equipment chair double booked",
      },
      {
        q: "What can the AI assistant do on my booking page?",
        a: "It answers clients' questions from your services, hours, rules and the notes you give it, and shows open times they can tap. It never books, moves or cancels anything itself. Turn it on under Settings → AI assistant, on Pro and Team. The same page shows how many replies are left this month.",
        link: { label: "AI assistant", href: "/app/settings/assistant" },
        keywords: "chatbot chat bot artificial intelligence automatic answers",
        needs: "ai",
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
        q: "Can a colleague get my booking emails too?",
        a: "Yes, on Pro and Team, for up to 10 people. Add their address under Settings → Email copies and choose all bookings or only some services. They get an email asking if they want the copies, and don't need an account.",
        link: { label: "Email copies", href: "/app/settings/copies" },
        keywords: "cc copy receptionist partner forward notification staff",
      },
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
      {
        q: "How do I get notifications on my phone?",
        a: "On that phone, go to Settings → Phone app and tap Turn on notifications. On an iPhone or iPad, add CalBuz to your home screen first and open it from there (iOS 16.4 or later). You'll hear when a client books, moves, cancels or pays, and when we answer you.",
        link: { label: "Phone app", href: "/app/settings/phone" },
        keywords: "push alert sound new booking mobile iphone android",
      },
      {
        q: "Notifications don't arrive on my phone",
        a: "On that phone, go to Settings → Phone app and tap Send a test. If nothing arrives, check that the phone's own settings allow notifications from CalBuz, and that Do Not Disturb or a Focus isn't on. If you logged out, log in and turn notifications on again.",
        link: { label: "Phone app", href: "/app/settings/phone" },
        keywords: "push alert missing not received blocked off",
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
    title: "Your account",
    answers: [
      {
        q: "How do I change my password, or set a new one?",
        a: "Settings → Business has “How you log in” near the bottom. Press Change password and we'll email you a link that works for an hour. If you can't log in, use “Forgot password?” on the log in page. Setting a new password logs you out on your other devices.",
        link: { label: "Business settings", href: "/app/settings" },
        keywords: "forgot reset password login log in locked out security",
      },
      {
        q: "Can I log in with Google and with a password?",
        a: "Yes, when both use the same email address. If your account was made with a password before we checked that the address is yours, the first time you use Continue with Google that password is removed to keep your account safe. You can set a new one straight away under Settings → Business.",
        link: { label: "Business settings", href: "/app/settings" },
        keywords: "google sign in password stopped working wrong email both",
      },
    ],
  },
  {
    title: "Money",
    answers: [
      {
        q: "How do I sell gift cards?",
        a: "On Pro and Team, open Gift cards, choose your amounts and press Start selling gift cards. Buyers order on your booking page and pay you directly. When you've been paid, press Payment received: the card is emailed, and its code pays for bookings online or at your desk.",
        link: { label: "Gift cards", href: "/app/gift-cards" },
        keywords: "voucher vouchers giftcard present code certificate",
      },
      {
        q: "How do I add tax and make invoices for clients?",
        a: "On Pro and Team, open Settings → Tax & invoices. Add your own taxes and rates, then your details for the invoice. After that, open a booking to make its invoice, or let CalBuz make one when a booking is paid in full. Your CalBuz subscription's own receipts are under Plan & billing.",
        link: { label: "Tax & invoices", href: "/app/settings/invoices" },
        keywords: "vat gst sales tax invoice receipt pdf bookkeeper csv number",
      },
      {
        q: "Can CalBuz work out commission for my staff?",
        a: "Yes, on Team. Open Commission and press Set a rate next to a person: a percentage or an amount for each visit. You see what their visits come to for any week, month or days, with a CSV file. CalBuz doesn't pay your staff.",
        link: { label: "Commission", href: "/app/commission" },
        keywords: "payroll percentage earnings pay wages team",
      },
    ],
  },
  {
    title: "Plans and billing",
    answers: [
      {
        q: "What's the difference between Free, Pro and Team?",
        a: "Free covers unlimited services and bookings for one person. Pro takes CalBuz's name off your pages and emails (white label) and adds deposits, a waiting list, extras, reviews, gift cards, invoices, automatic WhatsApp reminders, more calendars, Zoom, routing forms and integrations. Team adds up to 5 staff (more on request), round robin, walk-ins, the clinic queue, rooms and equipment, staff commission, up to 5 brands under one login, sending from your own email address and the Members API.",
        link: { label: "Compare plans", href: "/pricing" },
        keywords: "price pricing plan upgrade pro team free",
      },
      {
        q: "How do I remove CalBuz's name from what clients see?",
        a: "On Pro and Team it's off your booking pages, link previews, client emails and calendar files without any setup. During the free month, emails keep one small line saying CalBuz sent them. Under Settings → White label you can also use your own address, like book.yourbusiness.com.",
        link: { label: "White label", href: "/app/settings/white-label" },
        keywords: "whitelabel white-label badge branding logo powered by own domain custom domain",
      },
      {
        q: "Can the dashboard show my logo instead of CalBuz's?",
        a: "Yes, on Team. Open Settings → White label and turn on Your brand in the dashboard. Your logo, name and colour replace ours in the menu, on buttons and in the browser tab, and on your staff's schedule. The login page, the phone app's icon, billing, help and emails to you still say CalBuz.",
        link: { label: "White label", href: "/app/settings/white-label" },
        keywords: "whitelabel white-label brand logo colour color dashboard remove calbuz staff",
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
