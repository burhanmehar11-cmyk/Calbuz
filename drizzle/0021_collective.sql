CREATE TABLE "booking_hosts" (
	"booking_id" uuid NOT NULL,
	"staff_id" uuid NOT NULL,
	CONSTRAINT "booking_hosts_booking_id_staff_id_pk" PRIMARY KEY("booking_id","staff_id")
);
--> statement-breakpoint
ALTER TABLE "services" ADD COLUMN "collective" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_hosts" ADD CONSTRAINT "booking_hosts_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_hosts" ADD CONSTRAINT "booking_hosts_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_hosts_staff_idx" ON "booking_hosts" USING btree ("staff_id");