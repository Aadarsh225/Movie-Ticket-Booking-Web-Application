CREATE TABLE "booking_snacks" (
	"booking_id" uuid NOT NULL,
	"snack_id" uuid NOT NULL,
	"name" text NOT NULL,
	"price" integer NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "booking_snacks_booking_id_snack_id_pk" PRIMARY KEY("booking_id","snack_id"),
	CONSTRAINT "booking_snacks_price_positive" CHECK ("booking_snacks"."price" > 0),
	CONSTRAINT "booking_snacks_quantity_range" CHECK ("booking_snacks"."quantity" between 1 and 10)
);
--> statement-breakpoint
CREATE TABLE "snacks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"price" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "snacks_name_unique" UNIQUE("name"),
	CONSTRAINT "snacks_price_positive" CHECK ("snacks"."price" > 0)
);
--> statement-breakpoint
ALTER TABLE "booking_snacks" ADD CONSTRAINT "booking_snacks_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_snacks" ADD CONSTRAINT "booking_snacks_snack_id_snacks_id_fk" FOREIGN KEY ("snack_id") REFERENCES "public"."snacks"("id") ON DELETE restrict ON UPDATE no action;