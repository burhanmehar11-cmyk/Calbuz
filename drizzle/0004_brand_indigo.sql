ALTER TABLE "services" ALTER COLUMN "color" SET DEFAULT '#3B35E1';--> statement-breakpoint
UPDATE "services" SET "color" = '#3B35E1' WHERE "color" = '#0A64F5';
