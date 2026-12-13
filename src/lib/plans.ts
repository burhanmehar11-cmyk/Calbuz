/** The plans as the pricing section and the billing page describe them (prices in US dollars). */
export const PLANS = [
  {
    name: "Free",
    monthly: 0,
    who: "For one person getting started",
    cta: "Start free",
    points: [
      "Unlimited services and bookings",
      "Email confirmations and reminders",
      "WhatsApp links and reminder queue",
      "Custom questions and one-time links",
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
      "No CalBuz badge",
      "Deposits and pay-at-visit tracking",
      "Your own message templates",
      "Google Calendar, Outlook and Zoom",
      "Multi-session packages",
      "Analytics and website embeds",
    ],
  },
  {
    name: "Team",
    monthly: 16,
    who: "Salons, clinics and studios, up to 5 staff",
    cta: "Try Team",
    points: [
      "Everything in Pro",
      "Staff, each with their own services",
      "Book with anyone available",
      "Front desk, walk-ins and clinic queue",
      "Round robin and roles (coming)",
    ],
  },
];
