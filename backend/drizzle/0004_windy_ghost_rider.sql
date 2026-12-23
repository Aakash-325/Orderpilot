ALTER TABLE "tenants" ADD COLUMN "status" text DEFAULT 'active' NOT NULL;--> statement-breakpoint
DO $$
BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'orderpilot_app') THEN
		CREATE ROLE orderpilot_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
	END IF;
END
$$;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO orderpilot_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO orderpilot_app;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public
	GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO orderpilot_app;--> statement-breakpoint
ALTER TABLE "tenant_memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "tenant_memberships" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant_memberships_select_policy" ON "tenant_memberships"
	FOR SELECT
	USING (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
		OR user_id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
	);--> statement-breakpoint
CREATE POLICY "tenant_memberships_insert_policy" ON "tenant_memberships"
	FOR INSERT
	WITH CHECK (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
	);--> statement-breakpoint
CREATE POLICY "tenant_memberships_update_policy" ON "tenant_memberships"
	FOR UPDATE
	USING (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
	)
	WITH CHECK (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
	);--> statement-breakpoint
CREATE POLICY "tenant_memberships_delete_policy" ON "tenant_memberships"
	FOR DELETE
	USING (
		tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
	);
