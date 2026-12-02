CREATE TABLE "route_group_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"group_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"is_leader" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "route_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT '#0ea5e9' NOT NULL,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "route_rotations" (
	"id" serial PRIMARY KEY NOT NULL,
	"route_id" integer NOT NULL,
	"group_id" integer NOT NULL,
	"week_start" text NOT NULL,
	"weekdays" jsonb DEFAULT '[1,2,3,4,5,6,0]'::jsonb NOT NULL,
	"start_time" text DEFAULT '06:00' NOT NULL,
	"end_time" text DEFAULT '22:00' NOT NULL,
	"required_conductors" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "routes" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"sector" text DEFAULT '' NOT NULL,
	"color" text DEFAULT '#2563eb' NOT NULL,
	"badge_bg" text DEFAULT '' NOT NULL,
	"resolution" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"distance_km" double precision DEFAULT 0 NOT NULL,
	"avg_duration_minutes" integer DEFAULT 0 NOT NULL,
	"frequency_minutes" text DEFAULT '' NOT NULL,
	"schedule" text DEFAULT '' NOT NULL,
	"quota_units" integer DEFAULT 0 NOT NULL,
	"coordinates" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"geofence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"stops" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "routes_code_unique" UNIQUE("code")
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "route_id" integer;--> statement-breakpoint
ALTER TABLE "route_group_members" ADD CONSTRAINT "route_group_members_group_id_route_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."route_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_group_members" ADD CONSTRAINT "route_group_members_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_rotations" ADD CONSTRAINT "route_rotations_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "route_rotations" ADD CONSTRAINT "route_rotations_group_id_route_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."route_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "route_group_member_unique" ON "route_group_members" USING btree ("group_id","person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "route_rotation_unique" ON "route_rotations" USING btree ("route_id","group_id","week_start");--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;