ALTER TABLE "promo_codes" ADD COLUMN "min_spend" integer;--> statement-breakpoint
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_spend_positive" CHECK ("promo_codes"."min_spend" > 0);