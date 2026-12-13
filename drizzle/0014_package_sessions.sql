ALTER TABLE "bookings" ADD COLUMN "package_size" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "package_root_id" uuid;--> statement-breakpoint
CREATE INDEX "bookings_package_idx" ON "bookings" USING btree ("package_root_id");