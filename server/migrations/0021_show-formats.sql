CREATE TYPE "public"."show_format" AS ENUM('2D', '3D', 'IMAX 2D', 'IMAX 3D');--> statement-breakpoint
ALTER TABLE "shows" ADD COLUMN "format" "show_format" DEFAULT '2D' NOT NULL;