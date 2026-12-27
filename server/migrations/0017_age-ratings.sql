CREATE TYPE "public"."certificate" AS ENUM('U', 'UA', 'UA 7+', 'UA 13+', 'UA 16+', 'A');--> statement-breakpoint
ALTER TABLE "movies" ADD COLUMN "certificate" "certificate";