CREATE TABLE "booking_email_sends" (
	"booking_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_email_sends_booking_id_kind_pk" PRIMARY KEY("booking_id","kind")
);
--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "email_reminders" jsonb DEFAULT '[{"minutesBefore":1440}]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "follow_up_email" jsonb;--> statement-breakpoint
ALTER TABLE "booking_email_sends" ADD CONSTRAINT "booking_email_sends_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Day-before reminders already sent stay sent.
INSERT INTO "booking_email_sends" ("booking_id", "kind", "sent_at")
SELECT "id", 'reminder:1440', "reminder_email_at" FROM "bookings" WHERE "reminder_email_at" IS NOT NULL
ON CONFLICT DO NOTHING;
