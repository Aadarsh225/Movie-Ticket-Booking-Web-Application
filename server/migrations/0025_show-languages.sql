ALTER TABLE "shows" ADD COLUMN "language" text;--> statement-breakpoint
UPDATE "shows" SET "language" = "movies"."language" FROM "movies" WHERE "movies"."id" = "shows"."movie_id";--> statement-breakpoint
ALTER TABLE "shows" ALTER COLUMN "language" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "shows" ADD COLUMN "subtitles" text;