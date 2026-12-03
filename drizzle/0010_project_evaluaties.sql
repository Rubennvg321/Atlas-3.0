CREATE TABLE "project_evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"traject_id" uuid NOT NULL,
	"rating" integer NOT NULL,
	"planning" text,
	"note" text,
	"montage_days" integer,
	"last_montage_day" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_evaluations_rating_chk" CHECK ("project_evaluations"."rating" between 1 and 5),
	CONSTRAINT "project_evaluations_planning_chk" CHECK ("project_evaluations"."planning" is null or "project_evaluations"."planning" in ('te_krap','precies_goed','ruim'))
);
--> statement-breakpoint
ALTER TABLE "project_evaluations" ADD CONSTRAINT "project_evaluations_traject_id_trajects_id_fk" FOREIGN KEY ("traject_id") REFERENCES "public"."trajects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_evaluations" ADD CONSTRAINT "project_evaluations_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "project_evaluations_traject_uq" ON "project_evaluations" USING btree ("traject_id");