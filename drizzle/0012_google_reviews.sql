CREATE TABLE "google_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"google_review_id" text NOT NULL,
	"reviewer_name" text,
	"star_rating" integer,
	"comment" text,
	"reviewed_at" timestamp with time zone NOT NULL,
	"customer_id" uuid,
	"traject_id" uuid,
	"link_source" text,
	"dismissed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "google_reviews_link_source_chk" CHECK ("google_reviews"."link_source" is null or "google_reviews"."link_source" in ('automatisch','handmatig'))
);
--> statement-breakpoint
ALTER TABLE "google_reviews" ADD CONSTRAINT "google_reviews_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "google_reviews" ADD CONSTRAINT "google_reviews_traject_id_trajects_id_fk" FOREIGN KEY ("traject_id") REFERENCES "public"."trajects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "google_reviews_review_uq" ON "google_reviews" USING btree ("google_review_id");--> statement-breakpoint
CREATE INDEX "google_reviews_traject_idx" ON "google_reviews" USING btree ("traject_id");