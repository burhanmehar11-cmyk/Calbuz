ALTER TABLE "bookings" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "page_languages" jsonb;--> statement-breakpoint
ALTER TABLE "gift_cards" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "waitlist_entries" ADD COLUMN "language" text;