/** Product news sent once to every account, by email (unless they opted out) and in the app's bell. */
export type Announcement = {
  key: string;
  subject: string;
  heading: string;
  paragraphs: string[];
  button: { label: string; path: string };
  notification: { title: string; body: string; href: string };
};

export const ANNOUNCEMENTS: Announcement[] = [
  {
    key: "2026-12-new-features",
    subject: "New in CalBuz: routing forms, booking page templates, Slack and HubSpot",
    heading: "New in CalBuz this week",
    paragraphs: [
      "We've just shipped some of the features you've asked for most. Here's what's new and which plan includes each one:",
      "• Routing forms (Pro): ask a few questions first, then send each client to the right service, teammate, website or message\n• Booking page templates: Classic stays free; Minimal, Bold, Soft, Editorial and Midnight on Pro, and Studio with your team on Team\n• Your own colours, fonts, corners, layout and cover, with a live preview (Pro)\n• Slack, Microsoft Teams and Google Chat alerts for every booking (Pro)\n• HubSpot contacts and meetings, and Mailchimp audiences, from your bookings (Pro)\n• Meta Pixel and Google Analytics conversion tracking (Pro)\n• Filter your bookings by event type (all plans)",
      "On Free? Try Pro free for 14 days from Plan & billing, with no card needed.",
    ],
    button: { label: "See what's new", path: "/features" },
    notification: {
      title: "New: routing forms, booking page templates and more",
      body: "Route clients to the right service, design your booking page, and connect Slack, HubSpot and Mailchimp.",
      href: "/features",
    },
  },
];

export const announcementByKey = (key: string) => ANNOUNCEMENTS.find((a) => a.key === key);
