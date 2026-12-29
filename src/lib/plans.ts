export type PlanInfo = {
  name: string;
  monthly: number;
  who: string;
  cta: string;
  highlight?: boolean;
  points: string[];
  /** Added after the first point once AI is switched on: see livePlans in src/server/site-content.ts. */
  aiPoints?: string[];
};

/** The plans as the pricing section and the billing page describe them (prices in US dollars). */
export const PLANS: PlanInfo[] = [
  {
    name: "Free",
    monthly: 0,
    who: "For one person getting started",
    cta: "Start free",
    points: [
      "Unlimited services and bookings",
      "Phone app with booking alerts",
      "One Google or Outlook calendar",
      "Google Meet with Google Calendar",
      "Microsoft Teams with Outlook Calendar",
      "Group bookings and approvals",
      "Email confirmations and reminders",
      "Booking page in any of 8 languages",
      "WhatsApp links and reminder queue",
      "Your own booking questions, nine types",
      "One-time links",
      "Business logo on your booking page",
      "Classic booking page template",
      "Works with ChatGPT and Claude (MCP)",
      "Filter bookings by event type",
      "Download all your data",
      "Small CalBuz badge",
    ],
  },
  {
    name: "Pro",
    monthly: 8,
    who: "For one person, fully branded",
    cta: "Try Pro",
    highlight: true,
    points: [
      "Everything in Free",
      "White label: your brand, not ours",
      "Deposits with 0% commission",
      "Pay-at-visit tracking",
      "Waiting list for full days and classes",
      "Service extras with their own price and time",
      "Ratings and reviews from real bookings",
      "Gift cards with 0% commission",
      "Invoices with your own taxes",
      "Several languages on one booking page",
      "Booking emails copied to colleagues",
      "Your own message templates",
      "Multiple calendars and Zoom",
      "Premium booking page templates",
      "Brand colours, fonts and booking domain",
      "Routing forms",
      "Slack, Teams and Google Chat alerts",
      "HubSpot and Mailchimp",
      "Google Analytics and Meta Pixel",
      "Weekly appointments and discounts",
      "Bookings API and webhooks",
      "Member links, free sessions and member discounts",
      "Automatic WhatsApp reminders with credits",
      "Multi-session packages",
      "Analytics and website embeds",
    ],
    aiPoints: ["AI assistant and AI writing"],
  },
  {
    name: "Team",
    monthly: 16,
    who: "Salons, clinics, studios and multi-brand businesses",
    cta: "Try Team",
    points: [
      "Everything in Pro",
      "Up to 5 brands under one login",
      "Send emails from your own address",
      "Your logo and colour in the dashboard",
      "Members API for your membership system",
      "Up to 5 staff, more on request",
      "Staff, each with their own services",
      "Book with anyone available",
      "Front desk, walk-ins and clinic queue",
      "Round robin and staff reports",
      "Rooms and equipment, never booked twice",
      "Staff commission worked out for you",
      "Personal and front desk schedule access",
      "Studio template with your team",
      "Route clients to a chosen teammate",
    ],
  },
];
