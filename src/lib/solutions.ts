/** Industry landing pages under /solutions, each written around what that trade searches for. */
import type { FeaturePlan } from "./features";

export type Solution = {
  slug: string;
  /** Short name for menus and cards. */
  name: string;
  /** Page title and h1, with the words people search for. */
  title: string;
  /** Shorter title for search results, when `title` is over 60 characters. */
  seoTitle?: string;
  description: string;
  intro: string;
  /** What the trade needs, and how CalBuz does it, with the plan it's on. */
  points: [title: string, text: string, plan: FeaturePlan][];
  /** A sample day or setup, shown as a table. */
  example: { title: string; rows: [string, string][] };
  faq: [question: string, answer: string][];
  /** Related guides, articles and feature pages. */
  links: [label: string, href: string][];
};

export const solutions: Solution[] = [
  {
    slug: "salons-and-spas",
    name: "Salons and spas",
    title: "Salon booking software with WhatsApp reminders",
    description:
      "Free online booking for hair salons, barbers, nail and beauty studios and spas. Staff calendars, deposits, WhatsApp reminders and no-show tracking in one booking page.",
    intro:
      "Clients want to book a cut at 11 pm from Instagram, and you want fewer empty chairs. CalBuz gives your salon a booking page with every service, price and stylist, and reminds clients on WhatsApp so they actually turn up.",
    points: [
      ["Every service, price and length", "List cuts, colour, nails and treatments with their own duration, buffer and price. Clients only see times that fit.", "Free"],
      ["WhatsApp and email reminders", "Send a ready-made WhatsApp reminder in one tap, or let CalBuz send them the day before on Pro.", "Free"],
      ["Deposits for long appointments", "Ask for a deposit on colour or bridal bookings and track who has paid.", "Pro"],
      ["Each stylist with their own services", "Clients pick a stylist or “anyone available”. Round robin spreads bookings across the team.", "Team"],
      ["Walk-ins and no-shows", "Add walk-ins at the front desk, check clients in and mark no-shows, so repeat offenders stand out.", "Team"],
      ["A booking page that looks like your salon", "Pick a premium template, your colours and font, and put the link in your Instagram bio.", "Pro"],
    ],
    example: { title: "A Saturday at a two-chair salon", rows: [
      ["09:00", "Cut and blow-dry with Sara · 45 min"],
      ["10:00", "Full colour with Mia · 2 h · deposit paid"],
      ["12:00", "Lunch break, closed to bookings"],
      ["13:00", "Walk-in beard trim added at the front desk"],
    ] },
    faq: [
      ["Is CalBuz free for salons?", "Yes. One person can take unlimited bookings on Free, with email reminders and one-tap WhatsApp reminders. Pro adds deposits and premium templates; Team adds up to five staff."],
      ["Can clients choose their stylist?", "Yes, on Team. Each stylist has their own services and hours, and clients can pick a person or the first available."],
      ["Can I take a deposit?", "Yes, on Pro. Set a deposit per service, and CalBuz shows clients how to pay and tracks it on the booking."],
    ],
    links: [["Salon booking system guide", "/help/salon-booking-system"], ["WhatsApp reminders", "/features/whatsapp-reminders"], ["Cancellation policy templates", "/blog/appointment-cancellation-policy"], ["How to take deposits", "/blog/appointment-deposits"], ["Round robin scheduling", "/blog/round-robin-scheduling"]],
  },
  {
    slug: "clinics",
    name: "Clinics and therapy",
    title: "Clinic appointment booking software with a patient queue",
    description:
      "Online appointment booking for clinics, physiotherapists, dentists and therapists. Intake questions, reminders, a live patient queue with WhatsApp turn alerts, and staff schedules.",
    intro:
      "Patients book online in their own time, answer your intake questions before they arrive, and get a reminder the day before. On busy days, a live queue tells each patient when it’s nearly their turn, so the waiting room stays calm.",
    points: [
      ["Intake questions before the visit", "Ask for symptoms, insurance or referral details on the booking form, so the first minutes aren’t spent on paperwork.", "Free"],
      ["Reminders that cut missed appointments", "Email reminders go out on their own; WhatsApp reminders go in one tap, or automatically on Pro.", "Free"],
      ["Route patients to the right appointment", "A routing form asks what brings them in and opens the right service, such as a sports assessment or a follow-up.", "Pro"],
      ["Doctors and therapists with their own hours", "Each practitioner has their own services and schedule, and a personal view of the day.", "Team"],
      ["A live queue with WhatsApp turn alerts", "Walk-ins and booked patients join one queue. Each gets a ticket number and a message when they’re nearly up.", "Team"],
      ["Public holidays added for you", "Holidays for more than 200 countries close the calendar automatically.", "Free"],
    ],
    example: { title: "A morning at a physiotherapy clinic", rows: [
      ["08:30", "New patient assessment · intake form completed"],
      ["09:15", "Follow-up with Dr Amina · WhatsApp reminder sent"],
      ["10:00", "Walk-in joins the queue · ticket #14"],
      ["10:40", "Turn alert sent to ticket #14"],
    ] },
    faq: [
      ["Can patients book without calling?", "Yes. Share your booking link on your website, Google Business Profile or WhatsApp, and patients pick an open time themselves."],
      ["Does CalBuz support walk-in patients?", "Yes, on Team. Add walk-ins at the front desk and they join the same live queue as booked patients."],
      ["Can I ask intake questions?", "Yes, on every plan. Add your own questions to the booking form, required or optional."],
    ],
    links: [["Routing forms", "/features/routing-forms"], ["WhatsApp reminders", "/features/whatsapp-reminders"], ["Clinic queue management", "/blog/clinic-queue-management"], ["Reduce no-shows", "/blog/reduce-appointment-no-shows"]],
  },
  {
    slug: "coaches-and-consultants",
    name: "Coaches and consultants",
    title: "Scheduling software for coaches and consultants",
    description:
      "A booking page for coaches, consultants and freelancers: paid discovery calls, Zoom, Google Meet and Teams links, routing forms, one-time links and HubSpot.",
    intro:
      "Stop the back-and-forth emails. Share one link, let clients pick a time in their own time zone, and send them a video link automatically. Qualify new leads before they book and keep your CRM up to date.",
    points: [
      ["Video links on every booking", "Google Meet with Google Calendar and Microsoft Teams with Outlook on Free; Zoom on Pro.", "Free"],
      ["Every client in their own time zone", "Times show in the client’s zone, with more than 400 time zones supported.", "Free"],
      ["One-time links for VIP clients", "Send a private link that works once, for a free intro or a priority slot.", "Free"],
      ["Qualify leads with a routing form", "Ask a few questions first and send each lead to a discovery call, a paid session or your website.", "Pro"],
      ["Paid sessions and packages", "Take deposits or full prices, and sell multi-session coaching packages.", "Pro"],
      ["HubSpot, Mailchimp and Slack", "New clients become HubSpot contacts and meetings, join your Mailchimp audience and post to Slack.", "Pro"],
    ],
    example: { title: "A consultant’s booking page", rows: [
      ["Discovery call", "20 min · free · Google Meet"],
      ["Strategy session", "60 min · paid in advance · Zoom"],
      ["Five-session package", "5 × 45 min · paid once"],
      ["VIP slot", "One-time link sent by email"],
    ] },
    faq: [
      ["Is CalBuz a good Calendly alternative?", "Yes. CalBuz Free includes unlimited booking types, and Pro costs less while adding routing forms, packages and HubSpot."],
      ["Can clients pay before the call?", "Yes, on Pro. Add a price or deposit to a service and CalBuz tracks payment on each booking."],
      ["Does it work with Zoom?", "Yes. Zoom is on Pro; Google Meet and Microsoft Teams links are free with a connected calendar."],
    ],
    links: [["Calendly alternative", "/help/calendly-alternative"], ["Routing forms", "/features/routing-forms"], ["Sell session packages", "/blog/sell-session-packages"], ["Discovery call agenda", "/blog/discovery-call-agenda"]],
  },
  {
    slug: "fitness-studios",
    seoTitle: "Class booking software for fitness studios",
    name: "Fitness studios",
    title: "Class booking software for fitness studios and personal trainers",
    description:
      "Online class booking for yoga, pilates and fitness studios and personal trainers. Group sessions with limited seats, weekly bookings, session packages and WhatsApp reminders.",
    intro:
      "Let members reserve a spot in class from their phone, see how many seats are left and get a reminder before they come. Personal trainers can sell packages of sessions and book the same time every week.",
    points: [
      ["Group classes with limited seats", "Set how many people fit in each class; CalBuz closes it when it’s full.", "Free"],
      ["Approve bookings when you need to", "Ask for approval on trial classes or private sessions before they’re confirmed.", "Free"],
      ["Weekly bookings", "Clients book the same slot for several weeks in one go.", "Pro"],
      ["Session packages", "Sell 5 or 10 sessions at once; each booking uses one session.", "Pro"],
      ["WhatsApp reminders", "Remind members on WhatsApp in one tap, or automatically on Pro.", "Free"],
      ["Trainers with their own schedules", "Each coach has their own classes and hours.", "Team"],
    ],
    example: { title: "A studio’s Monday timetable", rows: [
      ["07:00", "Sunrise yoga · 12 seats · 3 left"],
      ["12:30", "Lunchtime HIIT · 10 seats · full"],
      ["18:00", "Pilates reformer · 6 seats · 2 left"],
      ["19:30", "Personal training · package 4 of 10"],
    ] },
    faq: [
      ["Can several people book the same class?", "Yes. Group services have a seat limit, and the booking page shows how many seats are left."],
      ["Can I sell class packs?", "Yes, on Pro. Create a multi-session package and each booking takes one session from it."],
      ["Is there a member app?", "Members book from your booking page in any phone browser. There’s nothing to install."],
    ],
    links: [["Group bookings vs individual appointments", "/blog/group-bookings-vs-individual-appointments"], ["WhatsApp reminders", "/features/whatsapp-reminders"], ["Sell class packs", "/blog/sell-session-packages"], ["Compare plans", "/pricing"]],
  },
  {
    slug: "tutors",
    name: "Tutors and teachers",
    title: "Online scheduling software for tutors and teachers",
    description:
      "A booking page for private tutors, language teachers and music teachers. Students book in their own time zone, with weekly lessons, lesson packages, Google Meet or Zoom and reminders.",
    intro:
      "Students and parents book lessons themselves, in their own time zone, and get the video link and a reminder automatically. Sell lesson packages, book the same time every week and keep your evenings free of scheduling messages.",
    points: [
      ["Students anywhere, in their own time zone", "Times are shown in each student’s zone, so lessons abroad don’t get mixed up.", "Free"],
      ["Video lessons with Meet or Teams", "A Google Meet or Microsoft Teams link on every booking with a connected calendar; Zoom on Pro.", "Free"],
      ["Messages in the student’s language", "Ready-made WhatsApp messages in English, Spanish, French, Arabic, Urdu and Roman Urdu.", "Free"],
      ["Group classes", "Run small group lessons with a seat limit.", "Free"],
      ["Weekly lessons and packages", "Book the same slot every week, and sell lesson packs paid in advance.", "Pro"],
      ["No double bookings", "Busy times in your Google or Outlook calendar block lesson slots.", "Free"],
    ],
    example: { title: "A language teacher’s week", rows: [
      ["Mon 17:00", "Spanish A2 · weekly · Google Meet"],
      ["Wed 18:30", "Group conversation class · 4 seats"],
      ["Sat 10:00", "Exam prep · lesson 3 of 8 in a package"],
      ["Any day", "Free 15-minute trial lesson"],
    ] },
    faq: [
      ["Can students in other countries book?", "Yes. CalBuz shows every time in the student’s own time zone, so nobody has to convert times."],
      ["Can parents book for their children?", "Yes. Add questions such as the student’s name and level to the booking form."],
      ["Can I sell lesson packages?", "Yes, on Pro. Students buy a pack once and book each lesson from it."],
    ],
    links: [["Online tutoring schedule", "/help/online-tutoring-schedule"], ["Scheduling across time zones", "/blog/scheduling-across-time-zones"], ["Prevent double bookings", "/help/calendar-sync"], ["Compare plans", "/pricing"]],
  },
];

export const solutionBySlug = (slug: string) => solutions.find((s) => s.slug === slug);
