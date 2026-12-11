ALTER TABLE "bookings" ADD COLUMN "owner_notified_at" timestamp with time zone;--> statement-breakpoint
-- Owners were already told about every online booking that got its email.
UPDATE "bookings" SET "owner_notified_at" = "confirmation_email_at" WHERE "source" = 'online' AND "confirmation_email_at" IS NOT NULL;--> statement-breakpoint
-- Desk bookings made before desk confirmations existed: don't email them now.
UPDATE "bookings" SET "confirmation_email_at" = "created_at" WHERE "source" <> 'online' AND "confirmation_email_at" IS NULL;
