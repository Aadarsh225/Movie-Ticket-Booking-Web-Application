CREATE TYPE "public"."message_topic" AS ENUM('booking', 'payment', 'cinema', 'other');--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "topic" "message_topic" DEFAULT 'other' NOT NULL;