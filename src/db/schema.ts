import type { BookingDesign } from "@/lib/booking-design";
import type { RoutingDestination, RoutingQuestion, RoutingRule } from "@/lib/routing";
import type { EmailReminder, FollowUpEmail } from "@/lib/email-reminders";
import type { DayPart, Told } from "@/lib/waitlist";
import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/** Raw bytes (Postgres bytea), read and written as a Buffer. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/* ---------- Enums ---------- */

export const planEnum = pgEnum("plan", ["free", "starter", "business"]);

export const serviceKindEnum = pgEnum("service_kind", [
  "one_on_one",
  "group",
  "package",
]);

export const locationKindEnum = pgEnum("location_kind", [
  "in_person",
  "google_meet",
  "phone",
  "custom",
  "zoom",
  "teams",
]);

export const bookingStatusEnum = pgEnum("booking_status", [
  "pending_approval",
  "confirmed",
  "cancelled",
]);

export const attendanceEnum = pgEnum("attendance", [
  "unknown",
  "arrived",
  "late",
  "no_show",
]);

/** Where a ticket is in the clinic queue. Null on bookings outside a clinic queue. */
export const queueStatusEnum = pgEnum("queue_status", ["waiting", "serving", "completed", "no_show"]);

export const bookingSourceEnum = pgEnum("booking_source", [
  "online",
  "walk_in",
  "phone",
  "imported",
  "poll",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "none", // free service
  "due", // must pay online before the visit
  "deposit_paid",
  "paid",
  "pay_at_visit",
]);

export const templateKeyEnum = pgEnum("template_key", [
  "share_page",
  "client_question",
  "client_booked",
  "owner_confirm",
  "reminder",
  "payment_due",
  "review_request",
  "invoice",
  "client_reschedule",
  "rebook",
]);

export const languageEnum = pgEnum("language", ["en", "ur", "roman_ur", "ar", "es", "fr"]);

/** How the booking form reaches clients: WhatsApp number, email, or both required. */
export const contactModeEnum = pgEnum("contact_mode", ["whatsapp", "email", "both"]);

export interface BookingQuestion {
  id: string;
  label: string;
  /** See src/lib/booking-questions.ts for what each one asks and how answers are checked. */
  type: "text" | "textarea" | "select" | "multiselect" | "checkbox" | "number" | "date" | "phone" | "url";
  /** For "select" (choose one) and "multiselect" (choose several). */
  options?: string[];
  required: boolean;
}

/** Something clients can add to a service when they book (Pro). The rules are in src/lib/extras.ts. */
export interface ServiceExtra {
  id: string;
  name: string;
  /** A few words under the name; "" = none. */
  note: string;
  priceMinor: number;
  /** What one adds to the visit. Classes keep their length. */
  minutes: number;
  /** The most of it in one booking; 1 = take it or leave it. */
  max: number;
}

/** An extra as it was when it was booked. */
export interface BookedExtra {
  id: string;
  name: string;
  priceMinor: number;
  minutes: number;
  quantity: number;
}

/** What a visit earns the person who does it: a part of its price in thousandths of a percent, an amount in minor units, or nothing. */
export interface CommissionRate {
  kind: "percent" | "fixed" | "none";
  value: number;
}

/** What a team member earns (Team). The rules are in src/lib/commission.ts. */
export interface CommissionTerms {
  rate: CommissionRate;
  /** Services with a rate of their own. */
  services: { id: string; rate: CommissionRate }[];
}

export interface CommissionSettings {
  /** A visit counts once nothing is left to pay. */
  paidOnly: boolean;
  /** People see what they earn in their own schedule. */
  shown: boolean;
}

/** The tax on a business's prices. The rules are in src/lib/tax.ts. */
export interface TaxSettings {
  /** Prices have it in them. False: it's added when someone books. */
  included: boolean;
  /** Several when they're named apart, like GST and QST. `rate` in thousandths of a percent: 20% is 20000. */
  lines: { name: string; rate: number }[];
}

/** The tax in a booking, as it was when it was made. No lines: the service had none. */
export interface BookedTax {
  included: boolean;
  lines: { name: string; rate: number; minor: number }[];
}

/** Invoices for bookings (Pro). The rules are in src/lib/invoices.ts. */
export interface InvoiceSettings {
  /** Who sends them: the name, then the address and contact details in lines of their own. */
  name: string;
  details: string;
  taxNumber: string | null;
  /** With tax on it, it's called a "Tax invoice". Some countries want those words. */
  taxTitle: boolean;
  /** Days to pay; null = no last day. */
  days: number | null;
  /** The business's own words at the end. */
  note: string | null;
  /** Clients can get theirs on their booking page. */
  clients: boolean;
  /** Since when a booking that's paid in full gets one by email, by itself; null = off. */
  autoSince: string | null;
}

/** Who an invoice is for, as the client or the business typed it: a person or a company. */
export interface BillTo {
  name: string;
  /** The address, and a tax number if they have one. */
  details: string;
}

export interface InvoiceLine {
  text: string;
  note: string | null;
  quantity: number;
  /** For all of them together, on the same terms as the prices: with tax in it or not. */
  amountMinor: number;
}

/** Gift cards (Pro). The rules are in src/lib/gift-cards.ts. */
export interface GiftCardSettings {
  /** On sale on the booking page. The rest is kept while it's off. */
  selling: boolean;
  /** The amounts offered, smallest first, in minor units of the business's currency. */
  amounts: number[];
  /** People may enter another amount. */
  other: boolean;
  /** How long a new card can be used; null = no end. */
  months: number | null;
  /** The business's own words, shown with every card. */
  note: string | null;
}

/** Reviews from clients (Pro). The rules are in src/lib/reviews.ts. */
export interface ReviewSettings {
  /** Show new ones only after the owner has looked at them. */
  checkFirst: boolean;
  /** Email clients after their visit to ask for one. */
  ask: boolean;
  /** Another place to leave one (a Google page, say), offered to everyone who does. */
  link: string | null;
}

/* ---------- Accounts ---------- */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  /** Null for accounts that only sign in with Google. */
  passwordHash: text("password_hash"),
  /** When the person proved the address is theirs: a code or link we emailed, or Google. Null = anyone could have typed it. */
  emailConfirmedAt: timestamp("email_confirmed_at", { withTimezone: true }),
  /** Google's stable account id ("sub"), set on first Google sign-in. */
  googleId: text("google_id").unique(),
  signupSource: text("signup_source"),
  /** Set when the dashboard tour was finished or skipped; null shows it once. */
  tourDoneAt: timestamp("tour_done_at", { withTimezone: true }),
  welcomeEmailAt: timestamp("welcome_email_at", { withTimezone: true }),
  /** CalBuz product news by email (new features). Account and booking emails don't depend on it. */
  productEmails: boolean("product_emails").notNull().default(true),
  /** Unguessable id for the unsubscribe link in product emails. */
  emailToken: uuid("email_token").notNull().defaultRandom().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** A sign-up with a password, waiting for the code we emailed. The account exists only once the code is right. */
export const pendingSignups = pgTable(
  "pending_signups",
  {
    // sha256 of the cookie token; the raw token is never stored
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    codeHash: text("code_hash").notNull(),
    /** Wrong tries at the latest code. */
    attempts: integer("attempts").notNull().default(0),
    /** Codes sent, the first included. */
    sent: integer("sent").notNull().default(1),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
    /** They came for the free month of Pro. */
    trial: boolean("trial").notNull().default(false),
    /** Whose requests to count together for an hour (see src/server/visitor.ts), never the address itself. */
    visitor: text("visitor"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("pending_signups_email_idx").on(t.email, t.sentAt), index("pending_signups_visitor_idx").on(t.visitor, t.sentAt)],
);
export type PendingSignup = typeof pendingSignups.$inferSelect;

/** A "set a new password" link. Works once, for an hour. */
export const passwordResets = pgTable(
  "password_resets",
  {
    // sha256 of the link's token
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    visitor: text("visitor"),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId, t.createdAt), index("password_resets_visitor_idx").on(t.visitor, t.createdAt)],
);

/** One row per account per announcement, so sending again never repeats anyone. */
export const announcementDeliveries = pgTable(
  "announcement_deliveries",
  {
    announcementKey: text("announcement_key").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    /** Why no email went: "opted_out", or the send error. */
    skipped: text("skipped"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.announcementKey, t.userId] })],
);

// Successful account sign-ins only. Kept separately from the append-only activity log for expiry.
export const signInIps = pgTable("sign_in_ips", {
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  ip: text("ip").notNull(),
  lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.userId, t.ip] }), index("sign_in_ips_match_idx").on(t.ip, t.lastSeen), index("sign_in_ips_expiry_idx").on(t.lastSeen)]);

export const consoleSettings = pgTable("console_settings", {
  id: integer("id").primaryKey(),
  retentionDays: integer("retention_days").notNull().default(30),
  sharedThreshold: integer("shared_threshold").notNull().default(2),
});

export const sessions = pgTable(
  "sessions",
  {
    // sha256 of the cookie token; the raw token is never stored
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    /** No longer used (staff MFA was removed); kept so the migration stays additive. */
    staffVerifiedAt: timestamp("staff_verified_at", { withTimezone: true }),
    /** How this session was started: "password" or "google". Admin access needs "google". */
    authMethod: text("auth_method"),
    trialRequested: boolean("trial_requested").notNull().default(false),
    /** The address Google verified when this session started (Google sign-ins only). */
    verifiedEmail: text("verified_email"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/* ---------- Business ---------- */

export const businesses = pgTable("businesses", {
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  description: text("description"),
  /** E.164, e.g. +923001234567 */
  whatsappNumber: text("whatsapp_number"),
  address: text("address"),
  mapsUrl: text("maps_url"),
  /** ISO 3166 country code; sets phone parsing, holidays and defaults. */
  country: text("country").notNull().default("PK"),
  timezone: text("timezone").notNull().default("Asia/Karachi"),
  currency: text("currency").notNull().default("PKR"),
  defaultLanguage: languageEnum("default_language").notNull().default("en"),
  contactMode: contactModeEnum("contact_mode").notNull().default("whatsapp"),
  /** free, "starter" (sold as Pro) or "business" (sold as Team). Paid plans follow the Paddle subscription. */
  plan: planEnum("plan").notNull().default("free"),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  /** The trialEndsAt that the "free Pro ends soon" email went out for; a new or extended end date sends again. */
  trialEndingEmailFor: timestamp("trial_ending_email_for", { withTimezone: true }),
  /** The trial end the "free Pro has ended" email was sent for (one per end date). */
  trialEndedEmailFor: timestamp("trial_ended_email_for", { withTimezone: true }),
  logoId: uuid("logo_id"),
  brandColor: text("brand_color"),
  brandHeadline: text("brand_headline"),
  /** Booking page template and options (Pro; Studio is Team). Applied by plan, see resolveDesign. */
  bookingDesign: jsonb("booking_design").$type<BookingDesign>(),
  customDomain: text("custom_domain").unique(),
  /** Set while the booking domain answers with this workspace's page; client links use the domain only then. */
  customDomainLiveAt: timestamp("custom_domain_live_at", { withTimezone: true }),
  customDomainCheckedAt: timestamp("custom_domain_checked_at", { withTimezone: true }),
  domainChallenge: uuid("domain_challenge").defaultRandom(),
  roundRobin: boolean("round_robin").notNull().default(false),
  /** "rotate": take turns. "balanced": the person with the fewest bookings that week goes next. */
  roundRobinMode: text("round_robin_mode").$type<"rotate" | "balanced">().notNull().default("rotate"),
  automaticReminders: boolean("automatic_reminders").notNull().default(false),
  reminderCredits: integer("reminder_credits").notNull().default(0),
  apiKeyHash: text("api_key_hash").unique(),
  webhookUrl: text("webhook_url"),
  webhookSecret: text("webhook_secret"),
  // CalBuz plan billing through Paddle (see src/server/billing)
  paddleCustomerId: text("paddle_customer_id"),
  paddleSubscriptionId: text("paddle_subscription_id"),
  /** Paddle's status: active | trialing | past_due | paused | canceled */
  subscriptionStatus: text("subscription_status"),
  /** month | year */
  billingInterval: text("billing_interval"),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  /** Set when the owner cancelled: the plan ends then. */
  cancelAt: timestamp("cancel_at", { withTimezone: true }),
  /** When Paddle sent the subscription state we hold, so an older webhook arriving late can't undo a newer one. */
  subscriptionEventAt: timestamp("subscription_event_at", { withTimezone: true }),
  // Booking rules
  minNoticeMinutes: integer("min_notice_minutes").notNull().default(60),
  bookingWindowDays: integer("booking_window_days").notNull().default(30),
  slotIncrementMinutes: integer("slot_increment_minutes").notNull().default(30),
  allowPayAtVisit: boolean("allow_pay_at_visit").notNull().default(true),
  /** Shown in WhatsApp payment requests until a gateway is connected, e.g. "JazzCash 0300 1234567 (Sana Malik)". */
  paymentInstructions: text("payment_instructions"),
  // Friday prayer break preset (minutes since local midnight)
  fridayBreakEnabled: boolean("friday_break_enabled").notNull().default(true),
  fridayBreakStart: smallint("friday_break_start").notNull().default(13 * 60),
  fridayBreakEnd: smallint("friday_break_end").notNull().default(14 * 60 + 30),
  /** Clinic queue: confirmed one-to-one bookings get a ticket per doctor per day, with a live queue. */
  clinicQueueEnabled: boolean("clinic_queue_enabled").notNull().default(false),
  // Cancellation and rescheduling policy (see src/lib/booking-policy.ts)
  clientCanCancel: boolean("client_can_cancel").notNull().default(true),
  clientCanReschedule: boolean("client_can_reschedule").notNull().default(true),
  /** Clients can cancel online until this long before the start. */
  cancelNoticeMinutes: integer("cancel_notice_minutes").notNull().default(0),
  /** Clients can pick a new time online until this long before the start. */
  rescheduleNoticeMinutes: integer("reschedule_notice_minutes").notNull().default(0),
  /** Times a client may move one booking; null = no limit. */
  maxReschedules: integer("max_reschedules"),
  /** The business's own words (refunds, late arrival…), shown when booking, on the booking page and in emails. */
  policyText: text("policy_text"),
  /** Pro: Google Analytics / Google Ads tag (G-… or AW-…) on the public booking pages. */
  gaMeasurementId: text("ga_measurement_id"),
  /** The business's Meta (Facebook) Pixel on its public booking pages (Pro): digits only. */
  metaPixelId: text("meta_pixel_id"),
  /** Email reminders before each booking (see src/lib/email-reminders.ts). Custom text and more than one need Pro. */
  emailReminders: jsonb("email_reminders").$type<EmailReminder[]>().notNull().default([{ minutesBefore: 1440 }]),
  /** Pro: collect reviews and show them on the booking page; null = off. */
  reviews: jsonb("reviews").$type<ReviewSettings>(),
  /** Pro: gift cards on the booking page; null = never set up. */
  giftCards: jsonb("gift_cards").$type<GiftCardSettings>(),
  /** The tax on its prices; null = none. Setting one up needs Pro, but it goes on after a downgrade: it's part of the price. */
  tax: jsonb("tax").$type<TaxSettings>(),
  /** Pro: invoices for bookings; null = never set up. */
  invoicing: jsonb("invoicing").$type<InvoiceSettings>(),
  /** Team: how commission is counted; null = never changed. */
  commission: jsonb("commission").$type<CommissionSettings>(),
  /** The languages of its clients' pages and emails, the main one first; null = English. More than one needs Pro. */
  pageLanguages: jsonb("page_languages").$type<string[]>(),
  /** Team: its logo, name and colour in place of CalBuz's in its own dashboard. */
  dashboardBrand: boolean("dashboard_brand").notNull().default(false),
  /** Pro: a thank-you email after the visit; null = off. */
  followUpEmail: jsonb("follow_up_email").$type<FollowUpEmail | null>(),
  /** Pro: an AI assistant on the booking page that answers questions and finds a time. */
  aiAssistant: boolean("ai_assistant").notNull().default(false),
  /** Extra facts the assistant may tell clients, in the owner's words (parking, how to prepare). */
  aiAssistantNotes: text("ai_assistant_notes"),
  /** Another brand of the same owner: its plan follows this main workspace. Null = a main workspace. */
  brandOf: uuid("brand_of").references((): AnyPgColumn => businesses.id, { onDelete: "cascade" }),
  /** Most active staff (set by CalBuz staff); null = STAFF_LIMIT. */
  staffLimit: integer("staff_limit"),
  /** Pro: client emails come from this address once its domain is verified. */
  senderEmail: text("sender_email"),
  senderName: text("sender_name"),
  /** DNS records the owner adds for the sender's domain (from the mail provider). */
  senderDns: jsonb("sender_dns").$type<SenderDnsRecord[]>(),
  senderVerifiedAt: timestamp("sender_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type SenderDnsRecord = { type: "TXT" | "CNAME"; host: string; value: string; purpose: string; ok?: boolean };

/** One row per AI request, for the monthly allowance. What people typed is never kept. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    /** "write": the service editor. "assistant": the booking page. */
    kind: text("kind").$type<"write" | "assistant">().notNull(),
    /** Whose requests to count together for an hour or a day: a keyed hash that changes daily, never the address itself. */
    visitor: text("visitor"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_usage_business_idx").on(t.businessId, t.kind, t.createdAt), index("ai_usage_created_idx").on(t.createdAt)],
);

/** A phone or computer that shows the owner's notifications. Tied to its sign-in, so logging out stops them. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull().unique(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    /** Shown in the list of devices, e.g. "iPhone". */
    device: text("device").notNull(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("push_subscriptions_user_idx").on(t.userId)],
);

/** Keys CalBuz makes for itself once, sealed with INTEGRATIONS_KEY (the push notification key pair). */
export const platformSecrets = pgTable("platform_secrets", {
  name: text("name").primaryKey(),
  value: text("value").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Keep image bytes out of workspace queries. Replacing the logo rotates its public URL.
export const businessLogos = pgTable("business_logos", {
  id: uuid("id").primaryKey().defaultRandom(),
  businessId: uuid("business_id").notNull().unique().references(() => businesses.id, { onDelete: "cascade" }),
  image: bytea("image").notNull(),
});

export const staff = pgTable(
  "staff",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phone: text("phone"),
    portalTokenHash: text("portal_token_hash").unique(),
    portalRole: text("portal_role"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    /** Round robin preference when several people are free: 2 high, 1 normal, 0 low. */
    priority: integer("priority").notNull().default(1),
    /** Most bookings this person takes a day, across services. Null = no limit. */
    maxPerDay: integer("max_per_day"),
    /** Personal booking link: /{business}/with/{slug}. */
    slug: text("slug"),
  },
  (t) => [index("staff_business_idx").on(t.businessId), uniqueIndex("staff_business_slug_idx").on(t.businessId, t.slug)],
);

/** What team members earn from their visits (Team), each from a day on: the latest one that has started counts. */
export const commissions = pgTable(
  "commissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
    /** In the business's time zone. */
    fromDay: date("from_day").notNull(),
    terms: jsonb("terms").$type<CommissionTerms>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("commissions_staff_day_idx").on(t.staffId, t.fromDay), index("commissions_business_idx").on(t.businessId)],
);

/** Weekly opening hours. staffId null = business-wide hours. */
export const weeklyHours = pgTable(
  "weekly_hours",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "cascade" }),
    /** 0 = Sunday … 6 = Saturday */
    weekday: smallint("weekday").notNull(),
    startMinute: smallint("start_minute").notNull(),
    endMinute: smallint("end_minute").notNull(),
  },
  (t) => [index("weekly_hours_business_idx").on(t.businessId)],
);

/** One-off changes for a date: closed, or different hours. */
export const dateOverrides = pgTable(
  "date_overrides",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    closed: boolean("closed").notNull().default(true),
    startMinute: smallint("start_minute"),
    endMinute: smallint("end_minute"),
    note: text("note"),
  },
  (t) => [index("date_overrides_business_date_idx").on(t.businessId, t.date)],
);

/** Holidays the business is closed on (seeded from presets, editable). */
export const holidays = pgTable(
  "holidays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    name: text("name").notNull(),
    /** Moon-sighting holidays start unconfirmed until the owner confirms them. */
    confirmed: boolean("confirmed").notNull().default(true),
    closed: boolean("closed").notNull().default(true),
  },
  (t) => [uniqueIndex("holidays_business_date_name_idx").on(t.businessId, t.date, t.name)],
);

/* ---------- Services ---------- */

export const services = pgTable(
  "services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    kind: serviceKindEnum("kind").notNull().default("one_on_one"),
    durationMinutes: integer("duration_minutes").notNull().default(30),
    /** Price in minor units (paisa for PKR). 0 = free. */
    priceMinor: integer("price_minor").notNull().default(0),
    depositMinor: integer("deposit_minor").notNull().default(0),
    /** Group: seats per slot. Others: 1. */
    capacity: integer("capacity").notNull().default(1),
    /** Package: number of sessions included. */
    sessionsCount: integer("sessions_count"),
    allowRecurring: boolean("allow_recurring").notNull().default(false),
    /** Team, 1:1 only: every assigned staff member hosts each booking together, so all must be free. */
    collective: boolean("collective").notNull().default(false),
    couponCode: text("coupon_code"),
    couponPercent: integer("coupon_percent"),
    /** Only members (through their member link) can see and book it. */
    membersOnly: boolean("members_only").notNull().default(false),
    /** Percent off for members; null = none. */
    memberDiscountPercent: integer("member_discount_percent"),
    /** Free bookings each member gets per calendar quarter; null = none. */
    memberFreePerQuarter: integer("member_free_per_quarter"),
    bufferBeforeMinutes: integer("buffer_before_minutes").notNull().default(0),
    bufferAfterMinutes: integer("buffer_after_minutes").notNull().default(0),
    maxPerDay: integer("max_per_day"),
    /** Cap on bookings of this service per week (Monday to Sunday, business time). Null = no limit. */
    maxPerWeek: integer("max_per_week"),
    /** This service's own minimum notice; null = the business setting. */
    minNoticeMinutes: integer("min_notice_minutes"),
    /** How many days ahead clients can book this service; null = the business setting. */
    bookingWindowDays: integer("booking_window_days"),
    /** Extra lengths the client can choose besides durationMinutes (Pro). Null or empty = one length. */
    durationOptions: integer("duration_options").array(),
    requiresApproval: boolean("requires_approval").notNull().default(false),
    /** Pro: when nothing suits, clients can ask to be emailed when a time opens. See src/server/waitlist.ts. */
    waitlist: boolean("waitlist").notNull().default(false),
    /** Extra questions on the booking form. */
    questions: jsonb("questions").$type<BookingQuestion[]>().notNull().default([]),
    /** Pro: things clients can add, each with its own price and time. */
    extras: jsonb("extras").$type<ServiceExtra[]>().notNull().default([]),
    /** The business's tax isn't on this one. */
    taxFree: boolean("tax_free").notNull().default(false),
    locationKind: locationKindEnum("location_kind").notNull().default("in_person"),
    locationDetail: text("location_detail"),
    /** Pro: send the client here after booking (https only). */
    redirectUrl: text("redirect_url"),
    /** Add the booking's code, time and service to redirectUrl's query. */
    redirectWithDetails: boolean("redirect_with_details").notNull().default(false),
    color: text("color").notNull().default("#3B35E1"),
    /** Clinic queue: days after a completed visit to offer a follow-up on WhatsApp. Null = off. */
    followUpDays: integer("follow_up_days").default(7),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("services_business_slug_idx").on(t.businessId, t.slug)],
);

/** Which staff can perform a service. No rows = any active staff (or the owner). */
export const serviceStaff = pgTable(
  "service_staff",
  {
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.staffId] })],
);

/** A room, chair or machine that visits share (Team). A time is open only while enough of them are free. */
export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** How many there are. */
    quantity: integer("quantity").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("rooms_business_idx").on(t.businessId)],
);

/** What a service takes up while a visit lasts. */
export const serviceRooms = pgTable(
  "service_rooms",
  {
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    needed: integer("needed").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.roomId] }), index("service_rooms_room_idx").on(t.roomId)],
);

/* ---------- Clients and bookings ---------- */

export const clients = pgTable(
  "clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** E.164 number. Clients are matched by phone, else by email. */
    phone: text("phone"),
    email: text("email"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("clients_business_phone_idx").on(t.businessId, t.phone),
    uniqueIndex("clients_business_email_idx").on(t.businessId, t.email),
  ],
);

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    /** The language of the page the client used, for their emails; null = the business's main one. */
    language: text("language"),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "set null" }),
    clientId: uuid("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    /** Short human reference shown to clients, e.g. 4821. Unique per business. */
    code: integer("code").notNull(),
    /** Secret for the client's manage/reschedule link. */
    manageToken: text("manage_token").notNull().unique(),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    status: bookingStatusEnum("status").notNull().default("confirmed"),
    attendance: attendanceEnum("attendance").notNull().default("unknown"),
    source: bookingSourceEnum("source").notNull().default("online"),
    paymentStatus: paymentStatusEnum("payment_status").notNull().default("none"),
    /** Purchased session count on the first booking. Later sessions reference it. */
    packageSize: integer("package_size"),
    packageRootId: uuid("package_root_id"),
    seriesId: uuid("series_id"),
    /** The service's price after a discount code or member perk; null = its normal price. */
    discountedTotal: integer("discounted_total"),
    /** What was added to the service, as it was then. */
    extras: jsonb("extras").$type<BookedExtra[]>(),
    /** The price of everything in it, tax too. Null on bookings from before this was saved: use bookingTotal(). */
    totalMinor: integer("total_minor"),
    /** The part of totalMinor that is tax, and what tax it was. Null: the business had none set up then. */
    taxMinor: integer("tax_minor").notNull().default(0),
    tax: jsonb("tax").$type<BookedTax>(),
    /** Who the invoice is for, when the client or the business said so. */
    billTo: jsonb("bill_to").$type<BillTo>(),
    reminderConsent: boolean("reminder_consent").notNull().default(false),
    amountDueMinor: integer("amount_due_minor").notNull().default(0),
    amountPaidMinor: integer("amount_paid_minor").notNull().default(0),
    /** The part of amountPaidMinor that gift cards paid. */
    giftMinor: integer("gift_minor").notNull().default(0),
    answers: jsonb("answers").$type<Record<string, string>>(),
    /** People the client invited; they get the confirmation, invite, reminders and changes. */
    guestEmails: text("guest_emails").array(),
    notes: text("notes"),
    /** The invitee's own time zone, for their messages and emails. */
    inviteeTimezone: text("invitee_timezone"),
    reminderOpenedAt: timestamp("reminder_opened_at", { withTimezone: true }),
    confirmationEmailAt: timestamp("confirmation_email_at", { withTimezone: true }),
    /** When the owner got the "new booking/request" email (online bookings only). */
    ownerNotifiedAt: timestamp("owner_notified_at", { withTimezone: true }),
    reminderEmailAt: timestamp("reminder_email_at", { withTimezone: true }),
    clientConfirmedAt: timestamp("client_confirmed_at", { withTimezone: true }),
    // Clinic queue (see src/server/queue.ts)
    /** Ticket number for this doctor and clinic day, given when the booking is confirmed. */
    queueTicket: integer("queue_ticket"),
    /** The clinic day (business time zone) the ticket belongs to. */
    queueDate: date("queue_date"),
    queueStatus: queueStatusEnum("queue_status"),
    queueCalledAt: timestamp("queue_called_at", { withTimezone: true }),
    queueCompletedAt: timestamp("queue_completed_at", { withTimezone: true }),
    /** The patient ticked "send me WhatsApp updates" (unchecked by default). */
    whatsappOptIn: boolean("whatsapp_opt_in").notNull().default(false),
    // Integrations (see src/server/integrations)
    /** Video meeting made for this booking: "zoom" or "google_meet". */
    meetingProvider: text("meeting_provider"),
    meetingUrl: text("meeting_url"),
    meetingExternalId: text("meeting_external_id"),
    /** When calendar events and the meeting were made; null = still to do (the reminders job retries). */
    integrationsSyncedAt: timestamp("integrations_synced_at", { withTimezone: true }),
    /** Times the client moved this booking. */
    rescheduleCount: integer("reschedule_count").notNull().default(0),
    rescheduledAt: timestamp("rescheduled_at", { withTimezone: true }),
    /** The start before the last move, for the emails and the owner's card. */
    previousStartAt: timestamp("previous_start_at", { withTimezone: true }),
    /** Why the client moved it last, if they said. */
    rescheduleReason: text("reschedule_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    /** Why it was cancelled, if the client said. */
    cancelReason: text("cancel_reason"),
    /** Booked through this member's link. */
    memberId: uuid("member_id").references((): AnyPgColumn => members.id, { onDelete: "set null" }),
    /** The member perk applied: "free" (counts towards the quarter) or "discount". */
    memberPerk: text("member_perk").$type<"free" | "discount">(),
  },
  (t) => [
    index("bookings_business_start_idx").on(t.businessId, t.startAt),
    index("bookings_queue_idx").on(t.businessId, t.queueDate),
    index("bookings_package_idx").on(t.packageRootId),
    index("bookings_client_idx").on(t.clientId),
    uniqueIndex("bookings_business_code_idx").on(t.businessId, t.code),
  ],
);

/** People with a membership elsewhere (e.g. a paid community), added by the owner or through the API. */
export const members = pgTable(
  "members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    /** The member's ID in the owner's own system. */
    externalId: text("external_id"),
    active: boolean("active").notNull().default(true),
    /** Secret part of the member's personal booking link. */
    linkToken: text("link_token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("members_business_email_idx").on(t.businessId, t.email), index("members_external_idx").on(t.businessId, t.externalId)],
);
export type Member = typeof members.$inferSelect;

/** A link that books one service once, then stops working. Works for hidden services too. */
export const singleUseLinks = pgTable(
  "single_use_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    label: text("label"),
    usedAt: timestamp("used_at", { withTimezone: true }),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("single_use_links_service_idx").on(t.serviceId)],
);

/** Owner-editable WhatsApp message templates. Missing rows fall back to defaults. */
export const messageTemplates = pgTable(
  "message_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    key: templateKeyEnum("key").notNull(),
    language: languageEnum("language").notNull().default("en"),
    body: text("body").notNull(),
  },
  (t) => [uniqueIndex("message_templates_unique_idx").on(t.businessId, t.key, t.language)],
);

/* ---------- Platform staff (CalBuz's own team, not customers) ---------- */

export const staffRoleEnum = pgEnum("staff_role", ["owner", "operations", "support", "finance", "analyst"]);

/**
 * CalBuz staff with access to /admin. Denied by default: a user is staff only
 * while a row exists with revoked_at null. Separate from business ownership.
 */
export const platformStaff = pgTable("platform_staff", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  role: staffRoleEnum("role").notNull(),
  /** AES-GCM encrypted TOTP secret (see src/server/staff-mfa.ts). Null until enrolled. */
  totpSecret: text("totp_secret"),
  /** Encrypted secret shown during enrolment, kept until a valid code confirms it. */
  totpPendingSecret: text("totp_pending_secret"),
  totpEnrolledAt: timestamp("totp_enrolled_at", { withTimezone: true }),
  /** Last accepted TOTP time step, so a code can't be used twice. */
  totpLastStep: integer("totp_last_step"),
  mfaFailures: integer("mfa_failures").notNull().default(0),
  mfaLockedUntil: timestamp("mfa_locked_until", { withTimezone: true }),
  grantedBy: uuid("granted_by").references(() => users.id, { onDelete: "set null" }),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

/**
 * Append-only history of customer, booking, billing, staff and security events.
 * Database triggers reject UPDATE, DELETE and TRUNCATE. No foreign keys, so the
 * record outlives deleted workspaces. Metadata is allowlisted (src/server/activity.ts).
 */
export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    version: smallint("version").notNull().default(1),
    key: text("key").notNull(),
    /** customer | booking | billing | messaging | staff | security | system */
    category: text("category").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    environment: text("environment").notNull(),
    businessId: uuid("business_id"),
    /** user | staff | client | system | worker | anonymous */
    actorType: text("actor_type").notNull(),
    actorId: text("actor_id"),
    targetType: text("target_type"),
    targetId: text("target_id"),
    /** web | api | job | cli | email */
    channel: text("channel").notNull(),
    /** ok | failed | denied | pending | skipped */
    result: text("result").notNull(),
    reasonCode: text("reason_code"),
    traceId: text("trace_id"),
    causedBy: uuid("caused_by"),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean | null>>().notNull().default({}),
  },
  (t) => [
    index("activity_events_time_idx").on(t.occurredAt, t.id),
    index("activity_events_business_time_idx").on(t.businessId, t.occurredAt),
    index("activity_events_actor_time_idx").on(t.actorId, t.occurredAt),
    index("activity_events_target_idx").on(t.targetType, t.targetId),
    index("activity_events_trace_idx").on(t.traceId),
    index("activity_events_category_time_idx").on(t.category, t.occurredAt),
  ],
);

/** Internal staff notes on a workspace. Editable records, kept apart from the audit history. */
export const supportNotes = pgTable(
  "support_notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("support_notes_business_idx").on(t.businessId, t.createdAt)],
);

export type User = typeof users.$inferSelect;
export type Business = typeof businesses.$inferSelect;
export type Staff = typeof staff.$inferSelect;
export type Service = typeof services.$inferSelect;
export type Client = typeof clients.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type WeeklyHours = typeof weeklyHours.$inferSelect;
export type DateOverride = typeof dateOverrides.$inferSelect;
export type Holiday = typeof holidays.$inferSelect;
export type TemplateKey = (typeof templateKeyEnum.enumValues)[number];
export type Language = (typeof languageEnum.enumValues)[number];
export type ContactMode = (typeof contactModeEnum.enumValues)[number];
export type SingleUseLink = typeof singleUseLinks.$inferSelect;
export type WaitlistEntry = typeof waitlistEntries.$inferSelect;
export type BookingCopy = typeof bookingCopies.$inferSelect;
export type GiftCard = typeof giftCards.$inferSelect;
export type GiftCardEntry = typeof giftCardEntries.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type PlatformStaff = typeof platformStaff.$inferSelect;
export type StaffRole = (typeof staffRoleEnum.enumValues)[number];
export type ActivityEvent = typeof activityEvents.$inferSelect;

/* ---------- Clinic queue and WhatsApp automation ---------- */

/**
 * One line per doctor per clinic day. resource_key is the staff id, or
 * "business" when the business itself takes the bookings. Ticket numbers are
 * handed out from next_ticket; version changes on every queue action.
 */
export const clinicQueues = pgTable(
  "clinic_queues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    resourceKey: text("resource_key").notNull(),
    date: date("date").notNull(),
    nextTicket: integer("next_ticket").notNull().default(1),
    /** "Running late" minutes the desk added, on top of the live estimate. */
    delayMinutes: integer("delay_minutes").notNull().default(0),
    version: integer("version").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("clinic_queues_key_idx").on(t.businessId, t.resourceKey, t.date)],
);

export const messageJobKindEnum = pgEnum("message_job_kind", ["queue_ticket", "turn_alert", "follow_up", "appointment_reminder"]);
export const messageJobStatusEnum = pgEnum("message_job_status", ["pending", "sending", "sent", "failed", "skipped"]);

/**
 * Persistent WhatsApp send queue. dedupe_key is unique, so a message is queued
 * once per booking and kind however often the scheduling code runs; a job is
 * claimed (pending → sending) before it is sent and never re-sent after.
 */
export const messageJobs = pgTable(
  "message_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    kind: messageJobKindEnum("kind").notNull(),
    dedupeKey: text("dedupe_key").notNull().unique(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: messageJobStatusEnum("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    /** A reason code only (never message text or contact details). */
    reason: text("reason"),
    provider: text("provider"),
    providerMessageId: text("provider_message_id"),
    /** Latest delivery status reported by WhatsApp (sent, delivered, read, failed). */
    deliveryStatus: text("delivery_status"),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("message_jobs_due_idx").on(t.status, t.dueAt),
    index("message_jobs_booking_idx").on(t.bookingId),
  ],
);

/**
 * WhatsApp opt-outs. business_id null = every CalBuz message to this number
 * (they replied STOP); otherwise only this business (opted out on the booking page).
 */
export const whatsappOptOuts = pgTable(
  "whatsapp_opt_outs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** E.164 */
    phone: text("phone").notNull(),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("whatsapp_opt_outs_phone_idx").on(t.phone)],
);

export type ClinicQueue = typeof clinicQueues.$inferSelect;
export type MessageJob = typeof messageJobs.$inferSelect;
export type MessageJobKind = (typeof messageJobKindEnum.enumValues)[number];
export type QueueStatus = (typeof queueStatusEnum.enumValues)[number];

/* ---------- Integrations: connected calendars, video and payment accounts ---------- */

export const integrationProviderEnum = pgEnum("integration_provider", [
  "google_calendar",
  "outlook_calendar",
  "zoom",
  "stripe",
  "paypal",
  "whatsapp",
  "team_chat",
  "hubspot",
  "mailchimp",
]);

/**
 * One connected account. Tokens are sealed with INTEGRATIONS_KEY (AES-256-GCM)
 * and never leave the server. staff_id says whose calendar it is; null means
 * the whole business (it blocks every bookable person).
 */
export const integrationConnections = pgTable(
  "integration_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    provider: integrationProviderEnum("provider").notNull(),
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "set null" }),
    /** The connected account's email or name, shown to the owner. */
    accountLabel: text("account_label"),
    externalAccountId: text("external_account_id").notNull(),
    accessTokenEnc: text("access_token_enc"),
    refreshTokenEnc: text("refresh_token_enc"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    scopes: text("scopes"),
    /** Calendars: { checkConflicts, addEvents }. */
    settings: jsonb("settings").$type<IntegrationSettings>().notNull().default({}),
    /** "active"; "pending" while a Stripe account finishes sign-up; "error" when it needs reconnecting. */
    status: text("status").notNull().default("active"),
    lastError: text("last_error"),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("integration_connections_account_idx").on(t.businessId, t.provider, t.externalAccountId),
    index("integration_connections_business_idx").on(t.businessId),
  ],
);

export interface IntegrationSettings {
  /** Calendars: busy times block online booking slots (default on). */
  checkConflicts?: boolean;
  /** Calendars: confirmed bookings are added as events (default on). */
  addEvents?: boolean;
  /** WhatsApp: the business's Messaging account (WABA); external_account_id is the phone number id. */
  wabaId?: string;
  /** WhatsApp: the number as Meta displays it, e.g. "+92 300 1234567". */
  displayPhone?: string;
  /** WhatsApp: the number also stays in the WhatsApp Business app (coexistence). */
  onBizApp?: boolean;
  /** WhatsApp: CalBuz template name → review status on the business's account. */
  templates?: Record<string, string>;
  /** Team chat: which app the incoming webhook belongs to. */
  chat?: "slack" | "teams" | "google_chat";
  /** Mailchimp: the audience (list) new clients are added to. */
  listId?: string;
}

export const pollStatusEnum = pgEnum("poll_status", ["open", "booked", "closed"]);

/**
 * People who want a time that isn't open (Pro). They get an email when one opens, and book it themselves:
 * nothing is held for them. Days and hours are in their own time zone.
 */
export const waitlistEntries = pgTable(
  "waitlist_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    /** The language of the page the client used, for their emails; null = the business's main one. */
    language: text("language"),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    /** Only with this person; null = anyone. */
    staffId: uuid("staff_id").references(() => staff.id, { onDelete: "set null" }),
    /** Asked through a member's link, so they book through it too. */
    memberId: uuid("member_id").references((): AnyPgColumn => members.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    /** The length they chose, when the service offers several. */
    durationMinutes: integer("duration_minutes"),
    /** The extras they chose ("id:2,other:1"), which can make the visit longer. */
    extras: text("extras"),
    fromDate: date("from_date").notNull(),
    toDate: date("to_date").notNull(),
    partOfDay: text("part_of_day").$type<DayPart>().notNull().default("any"),
    timezone: text("timezone").notNull(),
    /** A class that was full: only this time. */
    startAt: timestamp("start_at", { withTimezone: true }),
    /** Their private link: /w/<token>. */
    token: text("token").notNull().unique(),
    status: text("status").$type<"waiting" | "booked" | "left" | "removed" | "expired">().notNull().default("waiting"),
    /** Times they've been emailed about, so that each is sent once. */
    told: jsonb("told").$type<Told[]>().notNull().default([]),
    toldAt: timestamp("told_at", { withTimezone: true }),
    toldCount: integer("told_count").notNull().default(0),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    /** Whose requests to count together for an hour (see src/server/visitor.ts), never the address itself. */
    visitor: text("visitor"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("waitlist_business_idx").on(t.businessId, t.status, t.createdAt),
    index("waitlist_visitor_idx").on(t.visitor, t.createdAt),
  ],
);

/** What a client said about a visit (Pro): one per booking, written from their private booking page. */
export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .notNull()
      .unique()
      .references(() => bookings.id, { onDelete: "cascade" }),
    /** One to five stars. */
    rating: integer("rating").notNull(),
    /** Their words; "" = stars alone. */
    body: text("body").notNull().default(""),
    /** The name shown with it, which they choose. */
    name: text("name").notNull(),
    /** new = waiting for the owner to look. The average counts all of them. */
    status: text("status").$type<"new" | "shown" | "hidden">().notNull(),
    reply: text("reply"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reviews_business_idx").on(t.businessId, t.createdAt)],
);

/**
 * Gift cards (Pro). A card someone orders on the booking page works once the business has its money; one the business
 * makes itself works at once. The money goes to the business directly, never through CalBuz.
 */
export const giftCards = pgTable(
  "gift_cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    /** The language of the page the client used, for their emails; null = the business's main one. */
    language: text("language"),
    /** For people to name it by: GIFT-1001. Unique per business. */
    number: integer("number").notNull(),
    /** What pays: "ABCD-EFGH-JKMN". Whoever has it can use the card. */
    code: text("code").notNull(),
    /** The card's private page: /g/<token>. */
    token: text("token").notNull().unique(),
    status: text("status").$type<"ordered" | "active" | "void">().notNull(),
    currency: text("currency").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    /** What's left on it. */
    balanceMinor: integer("balance_minor").notNull().default(0),
    /** Who ordered it; null on cards the business made. */
    buyerName: text("buyer_name"),
    buyerEmail: text("buyer_email"),
    recipientName: text("recipient_name"),
    /** The card is emailed here. */
    recipientEmail: text("recipient_email"),
    message: text("message"),
    /** How long it can be used from the day it starts to work, as promised when it was ordered. */
    months: integer("months"),
    /** The last day it can be used, in the business's time zone. */
    endsOn: date("ends_on"),
    /** The buyer says they've paid. The business checks. */
    saidPaidAt: timestamp("said_paid_at", { withTimezone: true }),
    paidReference: text("paid_reference"),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    /** When the card itself was emailed. */
    sentAt: timestamp("sent_at", { withTimezone: true }),
    /** Whose orders to count together for an hour (see src/server/visitor.ts), never the address itself. */
    visitor: text("visitor"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("gift_cards_code_idx").on(t.businessId, t.code),
    uniqueIndex("gift_cards_number_idx").on(t.businessId, t.number),
    index("gift_cards_visitor_idx").on(t.visitor, t.createdAt),
  ],
);

/** Every change to what's on a gift card. They add up to its balance. */
export const giftCardEntries = pgTable(
  "gift_card_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cardId: uuid("card_id")
      .notNull()
      .references(() => giftCards.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    /** start = the card began to work, used = paid for a booking, returned = that booking is off, changed = by hand. */
    kind: text("kind").$type<"start" | "used" | "returned" | "changed">().notNull(),
    /** Less than 0 when money left the card. */
    amountMinor: integer("amount_minor").notNull(),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("gift_card_entries_card_idx").on(t.cardId), index("gift_card_entries_booking_idx").on(t.bookingId)],
);

/** An invoice for a booking (Pro), as it was made: nothing on it changes after that. What's paid comes from the booking. */
export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    /** Its number, as printed: "INV-1001". Unique per business. */
    label: text("label").notNull(),
    /** The invoice's private page: /i/<token>. */
    token: text("token").notNull().unique(),
    currency: text("currency").notNull(),
    /** Who sent it, as in the settings that day. */
    seller: jsonb("seller").$type<Pick<InvoiceSettings, "name" | "details" | "taxNumber" | "taxTitle">>().notNull(),
    buyer: jsonb("buyer").$type<BillTo>().notNull(),
    lines: jsonb("lines").$type<InvoiceLine[]>().notNull(),
    tax: jsonb("tax").$type<BookedTax>(),
    taxMinor: integer("tax_minor").notNull().default(0),
    /** Tax included. */
    totalMinor: integer("total_minor").notNull(),
    // Days in the business's time zone.
    issuedOn: date("issued_on").notNull(),
    visitOn: date("visit_on").notNull(),
    /** The last day to pay; null = none given. */
    dueOn: date("due_on"),
    note: text("note"),
    /** The last time it was emailed, and how often it was. */
    emailedAt: timestamp("emailed_at", { withTimezone: true }),
    emails: integer("emails").notNull().default(0),
    /** Cancelled by the business. Its number stays used. */
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("invoices_label_idx").on(t.businessId, t.label),
    index("invoices_issued_idx").on(t.businessId, t.issuedOn),
    index("invoices_booking_idx").on(t.bookingId),
    // A booking has one invoice at a time.
    uniqueIndex("invoices_booking_live_idx").on(t.bookingId).where(sql`${t.voidedAt} is null`),
  ],
);

/** The number of a business's next invoice. A row of its own, so that giving one out doesn't hold up bookings. */
export const invoiceNumbers = pgTable("invoice_numbers", {
  businessId: uuid("business_id")
    .primaryKey()
    .references(() => businesses.id, { onDelete: "cascade" }),
  next: text("next").notNull(),
});

/** Colleagues who get a copy of booking emails (Pro). They say yes once, from an email, and can stop at any time. */
export const bookingCopies = pgTable(
  "booking_copies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    /** Only bookings of these services; null = all. */
    serviceIds: jsonb("service_ids").$type<string[]>(),
    /** Only bookings with these people (Team); null = everyone. */
    staffIds: jsonb("staff_ids").$type<string[]>(),
    status: text("status").$type<"asked" | "on" | "stopped">().notNull().default("asked"),
    /** Their private link, to say yes or stop: /c/<token>. */
    token: text("token").notNull().unique(),
    askedAt: timestamp("asked_at", { withTimezone: true }).notNull().defaultNow(),
    asks: integer("asks").notNull().default(1),
    /** Taken off the owner's list after they stopped. Kept so that the address isn't asked again. */
    hidden: boolean("hidden").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("booking_copies_email_idx").on(t.businessId, t.email)],
);

/** Meeting poll: the owner proposes times for a service, people vote, the owner books the winner. */
export const polls = pgTable(
  "polls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    note: text("note"),
    /** The public link: /p/<token>. */
    token: text("token").notNull().unique(),
    status: pollStatusEnum("status").notNull().default("open"),
    chosenStart: timestamp("chosen_start", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("polls_business_idx").on(t.businessId, t.createdAt)],
);

export const pollOptions = pgTable(
  "poll_options",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
  },
  (t) => [uniqueIndex("poll_options_time_idx").on(t.pollId, t.startAt)],
);

/** One person's answers; voting again with the same email replaces them. */
export const pollVotes = pgTable(
  "poll_votes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pollId: uuid("poll_id")
      .notNull()
      .references(() => polls.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** lower-cased */
    email: text("email").notNull(),
    /** option id → "yes" | "maybe"; options left out are a no. */
    answers: jsonb("answers").$type<Record<string, "yes" | "maybe">>().notNull().default({}),
    /** The booking made for this person when the poll was booked. */
    bookingId: uuid("booking_id").references(() => bookings.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("poll_votes_email_idx").on(t.pollId, t.email)],
);

/** Collective bookings: the hosts besides bookings.staffId (the lead host). */
export const bookingHosts = pgTable(
  "booking_hosts",
  {
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id")
      .notNull()
      .references(() => staff.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.staffId] }), index("booking_hosts_staff_idx").on(t.staffId)],
);

/** Automatic emails already sent (or skipped) for a booking: "reminder:<minutes>" or "follow_up". */
export const bookingEmailSends = pgTable(
  "booking_email_sends",
  {
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.kind] })],
);

/** A record a CRM made for a booking (a HubSpot meeting), so later changes update it. */
export const bookingCrmRecords = pgTable(
  "booking_crm_records",
  {
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => integrationConnections.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.bookingId, t.connectionId] })],
);

/* ---------- Routing forms (Pro) ---------- */

/** Questions first; the answers send the visitor to a service, a person, a website or a message. */
export const routingForms = pgTable(
  "routing_forms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    intro: text("intro"),
    questions: jsonb("questions").$type<RoutingQuestion[]>().notNull().default([]),
    rules: jsonb("rules").$type<RoutingRule[]>().notNull().default([]),
    fallback: jsonb("fallback").$type<RoutingDestination>().notNull(),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("routing_forms_business_slug_idx").on(t.businessId, t.slug)],
);

export const routingSubmissions = pgTable(
  "routing_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    formId: uuid("form_id")
      .notNull()
      .references(() => routingForms.id, { onDelete: "cascade" }),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    /** Plain words for where the visitor was sent, kept even if the service is renamed later. */
    destination: text("destination").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("routing_submissions_form_idx").on(t.formId, t.createdAt)],
);

/** A calendar event made for a booking, so a cancellation can remove it. */
export const bookingCalendarEvents = pgTable(
  "booking_calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => integrationConnections.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("booking_calendar_events_idx").on(t.bookingId, t.connectionId)],
);

export type IntegrationConnection = typeof integrationConnections.$inferSelect;
export type IntegrationProvider = (typeof integrationProviderEnum.enumValues)[number];

/* ---------- Online payments (Stripe, PayPal) ---------- */

/**
 * One attempt to pay for a booking online: a Stripe Checkout Session or a
 * PayPal order, in the business's own account. A booking's paid amount moves
 * only when an attempt turns "paid", once.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    connectionId: uuid("connection_id").references(() => integrationConnections.id, { onDelete: "set null" }),
    /** stripe | paypal */
    provider: integrationProviderEnum("provider").notNull(),
    /** Checkout Session id (cs_…) or PayPal order id. */
    externalId: text("external_id"),
    /** Where the client pays (reused while it is open). */
    checkoutUrl: text("checkout_url"),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    /** pending | paid | expired | failed */
    status: text("status").notNull().default("pending"),
    /** PaymentIntent (pi_…) or PayPal capture id, once paid. */
    paymentRef: text("payment_ref"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payments_external_idx").on(t.provider, t.externalId),
    index("payments_booking_idx").on(t.bookingId),
  ],
);

export type Payment = typeof payments.$inferSelect;

/* ---------- Manual payments (the business's own payment links and wallets) ---------- */

/**
 * A way to pay the business directly: a PayPal.me or Stripe Payment Link, a
 * mobile wallet number, a bank account or any other link. CalBuz never holds
 * the money; the client pays the business and then says so.
 */
export const paymentMethods = pgTable(
  "payment_methods",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    /** paypal_me | stripe_link | jazzcash | easypaisa | sadapay | nayapay | bank | raast | link (see src/lib/payment-methods.ts) */
    kind: text("kind").notNull(),
    /** Shown to clients; the bank's name for "bank", the button text for "link". */
    label: text("label").notNull(),
    /** The handle, number, IBAN, ID or URL. */
    value: text("value").notNull(),
    /** Name on the account, so clients can check they're paying the right person. */
    accountName: text("account_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_methods_business_idx").on(t.businessId)],
);

/** A client saying "I've paid": the owner confirms it (the booking's paid amount moves) or marks it not received. */
export const paymentClaims = pgTable(
  "payment_claims",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => bookings.id, { onDelete: "cascade" }),
    methodId: uuid("method_id").references(() => paymentMethods.id, { onDelete: "set null" }),
    /** The method as the client saw it, kept if the owner removes the method. */
    methodLabel: text("method_label").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    /** Transaction ID or a note from the client. */
    reference: text("reference"),
    /** Screenshot of the payment (JPEG, PNG or WebP, at most 2 MB). */
    proof: bytea("proof"),
    proofType: text("proof_type"),
    /** pending | confirmed | rejected */
    status: text("status").notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [index("payment_claims_booking_idx").on(t.bookingId), index("payment_claims_business_status_idx").on(t.businessId, t.status)],
);

export type PaymentMethod = typeof paymentMethods.$inferSelect;
export type PaymentClaim = typeof paymentClaims.$inferSelect;

/* ---------- CalBuz plan billing (Paddle) ---------- */

/** Paddle webhooks already handled, so a retried delivery is applied once. */
export const paddleEvents = pgTable("paddle_events", {
  eventId: text("event_id").primaryKey(),
  eventType: text("event_type").notNull(),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
  businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});

/** The owner's in-app notifications (the bell): things clients did, and support replies. */
export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    businessId: uuid("business_id")
      .notNull()
      .references(() => businesses.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    body: text("body"),
    href: text("href"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_business_idx").on(t.businessId, t.createdAt)],
);

export const supportStatusEnum = pgEnum("support_status", ["open", "answered", "closed"]);

/** A help request from a CalBuz account to the CalBuz team. */
export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Short public number, e.g. #1042. */
    number: serial("number").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    businessId: uuid("business_id").references(() => businesses.id, { onDelete: "set null" }),
    subject: text("subject").notNull(),
    category: text("category").notNull().default("question"),
    status: supportStatusEnum("status").notNull().default("open"),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("support_tickets_user_idx").on(t.userId, t.lastMessageAt), index("support_tickets_status_idx").on(t.status, t.lastMessageAt)],
);

export const supportMessages = pgTable(
  "support_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => supportTickets.id, { onDelete: "cascade" }),
    /** "user" (the customer) or "staff" (CalBuz team). */
    author: text("author").notNull(),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("support_messages_ticket_idx").on(t.ticketId, t.createdAt)],
);

export type Notification = typeof notifications.$inferSelect;
export type SupportTicket = typeof supportTickets.$inferSelect;
export type SupportMessage = typeof supportMessages.$inferSelect;
