CREATE TABLE "traject_specs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"traject_id" uuid NOT NULL,
	"treden" integer,
	"stootborden" integer,
	"uitlooptrede" boolean DEFAULT false NOT NULL,
	"wangen" integer DEFAULT 0 NOT NULL,
	"verlichting" boolean DEFAULT false NOT NULL,
	"lampen" integer,
	"leuning" boolean DEFAULT false NOT NULL,
	"open_trap" boolean DEFAULT false NOT NULL,
	"extras" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source" text DEFAULT 'offerte' NOT NULL,
	"quote_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "traject_specs_source_chk" CHECK ("traject_specs"."source" in ('offerte','handmatig')),
	CONSTRAINT "traject_specs_wangen_chk" CHECK ("traject_specs"."wangen" between 0 and 2)
);
--> statement-breakpoint
ALTER TABLE "traject_specs" ADD CONSTRAINT "traject_specs_traject_id_trajects_id_fk" FOREIGN KEY ("traject_id") REFERENCES "public"."trajects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "traject_specs" ADD CONSTRAINT "traject_specs_quote_id_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "traject_specs_traject_uq" ON "traject_specs" USING btree ("traject_id");