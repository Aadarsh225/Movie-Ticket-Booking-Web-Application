ALTER TABLE "shows" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shows" DROP CONSTRAINT "shows_no_overlap";--> statement-breakpoint
ALTER TABLE "shows" ADD CONSTRAINT "shows_no_overlap"
  EXCLUDE USING gist ("screen_id" WITH =, tstzrange("starts_at", "screen_free_at") WITH &&) WHERE ("cancelled_at" IS NULL);
