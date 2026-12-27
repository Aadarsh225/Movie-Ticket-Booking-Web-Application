CREATE TABLE "notice" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "notice_single_row" CHECK ("notice"."id" = 1)
);
