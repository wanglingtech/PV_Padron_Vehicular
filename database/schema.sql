-- =============================================================================
-- ESQUEMA COMPLETO DE BASE DE DATOS POSTGRESQL - GESTIÓN DE PADRÓN VEHICULAR
-- =============================================================================
-- ARCHIVO GENERADO AUTOMÁTICAMENTE desde backend/db/schema.ts
-- No editar a mano: regenerar con `npm run db:schema-sql`
-- (equivale a `drizzle-kit export --config=backend/db/drizzle.config.ts --sql`)
-- Aplicar el esquema a una base: `npm run db:push`
-- =============================================================================

CREATE TABLE "audit_logs" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer,
	"padron_number" text,
	"entity" text DEFAULT 'VEHICLE' NOT NULL,
	"entity_id" text,
	"action" text DEFAULT 'UPDATE' NOT NULL,
	"field_name" text NOT NULL,
	"old_value" text,
	"new_value" text,
	"reason" text,
	"ip_address" text,
	"user_email" text NOT NULL,
	"user_name" text,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "driver_licenses" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"person_id" integer,
	"license_number" text,
	"origin_authority" text,
	"category" text,
	"issue_date" text,
	"expiration_date" text,
	"is_current" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "insurances" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"entity_name" text NOT NULL,
	"policy_number" text,
	"issue_date" text,
	"expiration_date" text,
	"is_current" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "padron_change_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_vehicle_id" integer NOT NULL,
	"target_vehicle_id" integer,
	"requested_padron" text NOT NULL,
	"request_type" text NOT NULL,
	"status" text DEFAULT 'PENDIENTE' NOT NULL,
	"reason" text NOT NULL,
	"requested_by_name" text NOT NULL,
	"requested_by_email" text NOT NULL,
	"reviewed_by_name" text,
	"reviewed_at" timestamp,
	"rejection_reason" text,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "password_reset_tokens" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp NOT NULL,
	"used_at" timestamp,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "password_reset_tokens_token_hash_unique" UNIQUE("token_hash")
);

CREATE TABLE "persons" (
	"id" serial PRIMARY KEY NOT NULL,
	"dni" text NOT NULL,
	"full_name" text NOT NULL,
	"address" text,
	"phone" text,
	"status" text DEFAULT 'ACTIVO' NOT NULL,
	"withdrawal_date" text,
	"withdrawal_reason" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "persons_dni_unique" UNIQUE("dni")
);

CREATE TABLE "portal_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"type" text DEFAULT 'asamblea' NOT NULL,
	"event_date" text NOT NULL,
	"event_time" text,
	"location" text,
	"description" text,
	"agenda" text,
	"status" text DEFAULT 'upcoming' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"order_index" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "portal_posts" (
	"id" serial PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"content" text NOT NULL,
	"type" text DEFAULT 'image' NOT NULL,
	"media_url" text,
	"video_url" text,
	"pdf_url" text,
	"pdf_file_name" text,
	"pdf_file_size" text,
	"category" text DEFAULT 'General' NOT NULL,
	"badge_text" text,
	"badge_color" text DEFAULT 'blue',
	"start_date" text,
	"end_date" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"is_hero_carousel" boolean DEFAULT false NOT NULL,
	"order_index" integer DEFAULT 0 NOT NULL,
	"author_name" text DEFAULT 'Administración Central',
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);

CREATE TABLE "road_safety_courses" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"person_id" integer,
	"certificate_number" text,
	"issue_date" text,
	"expiration_date" text,
	"is_current" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "route_group_members" (
	"id" serial PRIMARY KEY NOT NULL,
	"group_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"is_leader" boolean DEFAULT false NOT NULL,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "route_groups" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT '#0ea5e9' NOT NULL,
	"notes" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);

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

CREATE TABLE "system_roles" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"badge_color" text DEFAULT 'indigo' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"permissions" text NOT NULL,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now()
);

CREATE TABLE "technical_inspections" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"center_name" text,
	"certificate_number" text,
	"issue_date" text,
	"expiration_date" text,
	"is_current" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"uid" text NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password" text DEFAULT '123456',
	"role" text DEFAULT 'operator' NOT NULL,
	"assigned_padron" text,
	"phone" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"google_sub" text,
	"created_at" timestamp DEFAULT now(),
	CONSTRAINT "users_uid_unique" UNIQUE("uid")
);

CREATE TABLE "vehicle_attachments" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"type" text NOT NULL,
	"label" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"data" text NOT NULL,
	"uploaded_by_uid" text NOT NULL,
	"uploaded_by_name" text NOT NULL,
	"uploaded_by_email" text NOT NULL,
	"client_operation_id" text,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "vehicle_drivers" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	"valid_from" text,
	"valid_until" text,
	"notes" text,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "vehicle_owners" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"person_id" integer NOT NULL,
	"is_primary" boolean DEFAULT true NOT NULL,
	"is_current" boolean DEFAULT true NOT NULL,
	"valid_from" text,
	"valid_until" text,
	"notes" text,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "vehicle_padron_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"vehicle_id" integer NOT NULL,
	"previous_padron" text NOT NULL,
	"new_padron" text NOT NULL,
	"change_type" text NOT NULL,
	"related_vehicle_id" integer,
	"reason" text,
	"authorization_reference" text,
	"authorized_by" text,
	"changed_by_user_id" text,
	"changed_by_user_name" text,
	"effective_date" text,
	"created_at" timestamp DEFAULT now()
);

CREATE TABLE "vehicles" (
	"id" serial PRIMARY KEY NOT NULL,
	"padron_number" text NOT NULL,
	"plate" text NOT NULL,
	"brand" text NOT NULL,
	"model_year" integer NOT NULL,
	"engine_number" text,
	"driver_id" integer,
	"route_id" integer,
	"status" text DEFAULT 'ACTIVO' NOT NULL,
	"withdrawal_date" text,
	"withdrawal_reason" text,
	"withdrawal_user_name" text,
	"requires_review" boolean DEFAULT false NOT NULL,
	"review_notes" text,
	"import_source" text,
	"import_batch_id" text,
	"import_raw_data" text,
	"import_notes" text,
	"created_at" timestamp DEFAULT now(),
	"updated_at" timestamp DEFAULT now(),
	CONSTRAINT "vehicles_padron_number_unique" UNIQUE("padron_number"),
	CONSTRAINT "vehicles_plate_unique" UNIQUE("plate")
);

ALTER TABLE "driver_licenses" ADD CONSTRAINT "driver_licenses_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "driver_licenses" ADD CONSTRAINT "driver_licenses_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "insurances" ADD CONSTRAINT "insurances_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "padron_change_requests" ADD CONSTRAINT "padron_change_requests_source_vehicle_id_vehicles_id_fk" FOREIGN KEY ("source_vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "padron_change_requests" ADD CONSTRAINT "padron_change_requests_target_vehicle_id_vehicles_id_fk" FOREIGN KEY ("target_vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "road_safety_courses" ADD CONSTRAINT "road_safety_courses_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "road_safety_courses" ADD CONSTRAINT "road_safety_courses_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "route_group_members" ADD CONSTRAINT "route_group_members_group_id_route_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."route_groups"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "route_group_members" ADD CONSTRAINT "route_group_members_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "route_rotations" ADD CONSTRAINT "route_rotations_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "route_rotations" ADD CONSTRAINT "route_rotations_group_id_route_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."route_groups"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "technical_inspections" ADD CONSTRAINT "technical_inspections_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "vehicle_attachments" ADD CONSTRAINT "vehicle_attachments_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "vehicle_drivers" ADD CONSTRAINT "vehicle_drivers_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "vehicle_drivers" ADD CONSTRAINT "vehicle_drivers_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "vehicle_owners" ADD CONSTRAINT "vehicle_owners_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "vehicle_owners" ADD CONSTRAINT "vehicle_owners_person_id_persons_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."persons"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "vehicle_padron_history" ADD CONSTRAINT "vehicle_padron_history_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "vehicle_padron_history" ADD CONSTRAINT "vehicle_padron_history_related_vehicle_id_vehicles_id_fk" FOREIGN KEY ("related_vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_driver_id_persons_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."persons"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_route_id_routes_id_fk" FOREIGN KEY ("route_id") REFERENCES "public"."routes"("id") ON DELETE set null ON UPDATE no action;
CREATE UNIQUE INDEX "route_group_member_unique" ON "route_group_members" USING btree ("group_id","person_id");
CREATE UNIQUE INDEX "route_rotation_unique" ON "route_rotations" USING btree ("route_id","group_id","week_start");
CREATE UNIQUE INDEX "users_google_sub_unique" ON "users" USING btree ("google_sub");
CREATE UNIQUE INDEX "vehicle_attachment_op_unique" ON "vehicle_attachments" USING btree ("vehicle_id","client_operation_id");
