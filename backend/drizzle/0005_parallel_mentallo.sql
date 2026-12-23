CREATE TABLE "tenant_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tenant_invitations_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "currency" text DEFAULT 'INR' NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "timezone" text DEFAULT 'Asia/Kolkata' NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "settings" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_invitations" ADD CONSTRAINT "tenant_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenant_invitations_tenant_id_email_idx" ON "tenant_invitations" USING btree ("tenant_id","email");--> statement-breakpoint
CREATE INDEX "tenant_invitations_role_id_idx" ON "tenant_invitations" USING btree ("role_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_invitations_pending_unique_idx"
	ON "tenant_invitations" ("tenant_id", "email")
	WHERE "accepted_at" IS NULL AND "revoked_at" IS NULL;--> statement-breakpoint
ALTER TABLE "tenant_invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant_invitations_select_policy" ON "tenant_invitations"
	FOR SELECT
	USING (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
		OR token_hash = NULLIF(current_setting('app.invite_token_hash', true), '')
	);--> statement-breakpoint
CREATE POLICY "tenant_invitations_insert_policy" ON "tenant_invitations"
	FOR INSERT
	WITH CHECK (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
	);--> statement-breakpoint
CREATE POLICY "tenant_invitations_update_policy" ON "tenant_invitations"
	FOR UPDATE
	USING (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
	)
	WITH CHECK (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
	);--> statement-breakpoint
CREATE POLICY "tenant_invitations_delete_policy" ON "tenant_invitations"
	FOR DELETE
	USING (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
	);