-- ============================================================================
-- Migration 018: Platform Operator Admin Portal, Tenant Plans & Live Credits,
--                Bachs.io Checkout Sessions, Public Contact Inquiries &
--                Immutable Admin Audit Logs (ADR 0010)
-- ============================================================================

-- 1. Global Platform Operator flag on users (bootstrapped via env allowlist or /admin)
ALTER TABLE public.users
    ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_users_is_platform_admin
    ON public.users(is_platform_admin)
    WHERE is_platform_admin = TRUE;

-- 2. Tenant operational status, monetization plan tier, and Live Teaching Credit balance
--    New workspaces start with 300 free starter live minutes (5 hrs).
ALTER TABLE public.tenants
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ NULL,
    ADD COLUMN IF NOT EXISTS suspended_reason TEXT NULL,
    ADD COLUMN IF NOT EXISTS plan_tier TEXT NOT NULL DEFAULT 'free',
    ADD COLUMN IF NOT EXISTS live_credit_minutes_balance INTEGER NOT NULL DEFAULT 300;

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_status_check;
ALTER TABLE public.tenants
    ADD CONSTRAINT tenants_status_check
    CHECK (status IN ('active', 'suspended'));

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_plan_tier_check;
ALTER TABLE public.tenants
    ADD CONSTRAINT tenants_plan_tier_check
    CHECK (plan_tier IN ('free', 'founding_pilot', 'credit_pack', 'center_pass'));

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_live_credit_minutes_nonnegative_check;
ALTER TABLE public.tenants
    ADD CONSTRAINT tenants_live_credit_minutes_nonnegative_check
    CHECK (live_credit_minutes_balance >= 0);

-- 3. Defense-in-depth PostgreSQL RLS helper:
--    Requires BOTH transaction-local app.platform_admin_mode = 'true' AND
--    a verified public.users row with is_platform_admin = TRUE.
CREATE OR REPLACE FUNCTION public.is_verified_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
    SELECT
        current_setting('app.platform_admin_mode', true) = 'true'
        AND EXISTS (
            SELECT 1
            FROM public.users u
            WHERE u.id = NULLIF(current_setting('app.current_user_id', true), '')::uuid
              AND u.is_platform_admin = TRUE
        );
$$;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        GRANT EXECUTE ON FUNCTION public.is_verified_platform_admin() TO tutorgrid_app;
    END IF;
END
$$;

-- 4. Bachs.io Checkout Sessions (tenant-scoped creation + billing system webhook fulfillment)
CREATE TABLE IF NOT EXISTS public.billing_checkout_sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
    pack_sku TEXT NOT NULL CHECK (pack_sku IN ('pack_25h', 'pack_100h', 'center_pass_monthly')),
    credits_minutes INTEGER NOT NULL CHECK (credits_minutes > 0),
    target_plan_tier TEXT NOT NULL CHECK (target_plan_tier IN ('credit_pack', 'center_pass')),
    amount_decimal TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    provider TEXT NOT NULL DEFAULT 'bachs' CHECK (provider IN ('bachs')),
    provider_checkout_id TEXT NOT NULL UNIQUE,
    checkout_url TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'expired', 'cancelled')),
    provider_event_id TEXT NULL,
    paid_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_billing_checkout_sessions_tenant_created
    ON public.billing_checkout_sessions(tenant_id, created_at DESC);

ALTER TABLE public.billing_checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_checkout_sessions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS billing_checkout_sessions_select_policy ON public.billing_checkout_sessions;
CREATE POLICY billing_checkout_sessions_select_policy ON public.billing_checkout_sessions
    FOR SELECT
    TO tutorgrid_app
    USING (
        tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR current_setting('app.billing_system_mode', true) = 'true'
        OR public.is_verified_platform_admin()
    );

DROP POLICY IF EXISTS billing_checkout_sessions_insert_policy ON public.billing_checkout_sessions;
CREATE POLICY billing_checkout_sessions_insert_policy ON public.billing_checkout_sessions
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (
        tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    );

DROP POLICY IF EXISTS billing_checkout_sessions_update_policy ON public.billing_checkout_sessions;
CREATE POLICY billing_checkout_sessions_update_policy ON public.billing_checkout_sessions
    FOR UPDATE
    TO tutorgrid_app
    USING (
        tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR current_setting('app.billing_system_mode', true) = 'true'
        OR public.is_verified_platform_admin()
    )
    WITH CHECK (
        tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR current_setting('app.billing_system_mode', true) = 'true'
        OR public.is_verified_platform_admin()
    );

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.billing_checkout_sessions FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE ON public.billing_checkout_sessions TO tutorgrid_app;
    END IF;
END
$$;

-- 5. Append-only Tenant Live Credit Ledger (Bachs purchases + Admin Founding Pilot grants)
CREATE TABLE IF NOT EXISTS public.tenant_credit_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    delta_minutes INTEGER NOT NULL CHECK (delta_minutes <> 0),
    balance_after_minutes INTEGER NOT NULL CHECK (balance_after_minutes >= 0),
    source TEXT NOT NULL CHECK (
        source IN (
            'founding_pilot_grant',
            'admin_adjustment',
            'monthly_allowance',
            'bachs_credit_pack',
            'bachs_center_pass',
            'live_session_usage'
        )
    ),
    external_provider TEXT NULL CHECK (external_provider IS NULL OR external_provider IN ('bachs')),
    external_payment_ref TEXT NULL,
    reason TEXT NOT NULL,
    actor_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tenant_credit_ledger_tenant_created
    ON public.tenant_credit_ledger(tenant_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenant_credit_ledger_external_payment_ref
    ON public.tenant_credit_ledger(external_provider, external_payment_ref)
    WHERE external_payment_ref IS NOT NULL;

ALTER TABLE public.tenant_credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_credit_ledger FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_credit_ledger_select_policy ON public.tenant_credit_ledger;
CREATE POLICY tenant_credit_ledger_select_policy ON public.tenant_credit_ledger
    FOR SELECT
    TO tutorgrid_app
    USING (
        tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
        OR current_setting('app.billing_system_mode', true) = 'true'
        OR public.is_verified_platform_admin()
    );

DROP POLICY IF EXISTS tenant_credit_ledger_insert_policy ON public.tenant_credit_ledger;
CREATE POLICY tenant_credit_ledger_insert_policy ON public.tenant_credit_ledger
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (
        public.is_verified_platform_admin()
        OR current_setting('app.billing_system_mode', true) = 'true'
    );

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.tenant_credit_ledger FROM tutorgrid_app;
        GRANT SELECT, INSERT ON public.tenant_credit_ledger TO tutorgrid_app;
    END IF;
END
$$;

-- 6. Public Contact & Founding Pilot Inquiries (public submit via app.public_contact_submit; admin-only read/update)
CREATE TABLE IF NOT EXISTS public.contact_inquiries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    inquiry_type TEXT NOT NULL CHECK (inquiry_type IN ('founding_pilot', 'school_center', 'partner_embed', 'general')),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    organization TEXT NOT NULL DEFAULT '',
    role_title TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'approved', 'archived')),
    admin_notes TEXT NOT NULL DEFAULT '',
    reviewed_by_user_id UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_contact_inquiries_status_created
    ON public.contact_inquiries(status, created_at DESC);

ALTER TABLE public.contact_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_inquiries FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS contact_inquiries_public_insert_policy ON public.contact_inquiries;
CREATE POLICY contact_inquiries_public_insert_policy ON public.contact_inquiries
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (current_setting('app.public_contact_submit', true) = 'true');

DROP POLICY IF EXISTS contact_inquiries_admin_select_policy ON public.contact_inquiries;
CREATE POLICY contact_inquiries_admin_select_policy ON public.contact_inquiries
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

DROP POLICY IF EXISTS contact_inquiries_admin_update_policy ON public.contact_inquiries;
CREATE POLICY contact_inquiries_admin_update_policy ON public.contact_inquiries
    FOR UPDATE
    TO tutorgrid_app
    USING (public.is_verified_platform_admin())
    WITH CHECK (public.is_verified_platform_admin());

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.contact_inquiries FROM tutorgrid_app;
        GRANT SELECT, INSERT, UPDATE ON public.contact_inquiries TO tutorgrid_app;
    END IF;
END
$$;

-- 7. Immutable Platform Admin Audit Logs
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
    ON public.admin_audit_logs(created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_audit_logs_admin_select_policy ON public.admin_audit_logs;
CREATE POLICY admin_audit_logs_admin_select_policy ON public.admin_audit_logs
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

DROP POLICY IF EXISTS admin_audit_logs_admin_insert_policy ON public.admin_audit_logs;
CREATE POLICY admin_audit_logs_admin_insert_policy ON public.admin_audit_logs
    FOR INSERT
    TO tutorgrid_app
    WITH CHECK (public.is_verified_platform_admin());

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tutorgrid_app') THEN
        REVOKE ALL ON public.admin_audit_logs FROM tutorgrid_app;
        GRANT SELECT, INSERT ON public.admin_audit_logs TO tutorgrid_app;
    END IF;
END
$$;

-- 8. Narrow Platform Admin & Billing System RLS Policies on Existing Tenant Tables
--    Normal users remain 100% bound to their active tenant.

-- tenants: platform admin read/update + billing system read/update
DROP POLICY IF EXISTS tenants_platform_admin_select ON public.tenants;
CREATE POLICY tenants_platform_admin_select ON public.tenants
    FOR SELECT
    TO tutorgrid_app
    USING (
        public.is_verified_platform_admin()
        OR current_setting('app.billing_system_mode', true) = 'true'
    );

DROP POLICY IF EXISTS tenants_platform_admin_update ON public.tenants;
CREATE POLICY tenants_platform_admin_update ON public.tenants
    FOR UPDATE
    TO tutorgrid_app
    USING (
        public.is_verified_platform_admin()
        OR current_setting('app.billing_system_mode', true) = 'true'
    )
    WITH CHECK (
        public.is_verified_platform_admin()
        OR current_setting('app.billing_system_mode', true) = 'true'
    );

-- tenant_memberships: platform admin read-only
DROP POLICY IF EXISTS tenant_memberships_platform_admin_select ON public.tenant_memberships;
CREATE POLICY tenant_memberships_platform_admin_select ON public.tenant_memberships
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

-- lessons: platform admin read-only counts
DROP POLICY IF EXISTS lessons_platform_admin_select ON public.lessons;
CREATE POLICY lessons_platform_admin_select ON public.lessons
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

-- whiteboard_documents: platform admin read-only counts
DROP POLICY IF EXISTS whiteboard_documents_platform_admin_select ON public.whiteboard_documents;
CREATE POLICY whiteboard_documents_platform_admin_select ON public.whiteboard_documents
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

-- activities & activity_runs: platform admin read-only counts
DROP POLICY IF EXISTS activities_platform_admin_select ON public.activities;
CREATE POLICY activities_platform_admin_select ON public.activities
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

DROP POLICY IF EXISTS activity_runs_platform_admin_select ON public.activity_runs;
CREATE POLICY activity_runs_platform_admin_select ON public.activity_runs
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

-- whiteboard_sessions: platform admin read-only counts
DROP POLICY IF EXISTS whiteboard_sessions_platform_admin_select ON public.whiteboard_sessions;
CREATE POLICY whiteboard_sessions_platform_admin_select ON public.whiteboard_sessions
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

-- resources: platform admin read + update (for malware rescan moderation queue)
DROP POLICY IF EXISTS resources_platform_admin_select ON public.resources;
CREATE POLICY resources_platform_admin_select ON public.resources
    FOR SELECT
    TO tutorgrid_app
    USING (public.is_verified_platform_admin());

DROP POLICY IF EXISTS resources_platform_admin_update ON public.resources;
CREATE POLICY resources_platform_admin_update ON public.resources
    FOR UPDATE
    TO tutorgrid_app
    USING (public.is_verified_platform_admin())
    WITH CHECK (public.is_verified_platform_admin());

---- create above / drop below ----

DROP POLICY IF EXISTS resources_platform_admin_update ON public.resources;
DROP POLICY IF EXISTS resources_platform_admin_select ON public.resources;
DROP POLICY IF EXISTS whiteboard_sessions_platform_admin_select ON public.whiteboard_sessions;
DROP POLICY IF EXISTS activity_runs_platform_admin_select ON public.activity_runs;
DROP POLICY IF EXISTS activities_platform_admin_select ON public.activities;
DROP POLICY IF EXISTS whiteboard_documents_platform_admin_select ON public.whiteboard_documents;
DROP POLICY IF EXISTS lessons_platform_admin_select ON public.lessons;
DROP POLICY IF EXISTS tenant_memberships_platform_admin_select ON public.tenant_memberships;
DROP POLICY IF EXISTS tenants_platform_admin_update ON public.tenants;
DROP POLICY IF EXISTS tenants_platform_admin_select ON public.tenants;

DROP POLICY IF EXISTS admin_audit_logs_admin_insert_policy ON public.admin_audit_logs;
DROP POLICY IF EXISTS admin_audit_logs_admin_select_policy ON public.admin_audit_logs;
DROP TABLE IF EXISTS public.admin_audit_logs;

DROP POLICY IF EXISTS contact_inquiries_admin_update_policy ON public.contact_inquiries;
DROP POLICY IF EXISTS contact_inquiries_admin_select_policy ON public.contact_inquiries;
DROP POLICY IF EXISTS contact_inquiries_public_insert_policy ON public.contact_inquiries;
DROP TABLE IF EXISTS public.contact_inquiries;

DROP POLICY IF EXISTS tenant_credit_ledger_insert_policy ON public.tenant_credit_ledger;
DROP POLICY IF EXISTS tenant_credit_ledger_select_policy ON public.tenant_credit_ledger;
DROP TABLE IF EXISTS public.tenant_credit_ledger;

DROP POLICY IF EXISTS billing_checkout_sessions_update_policy ON public.billing_checkout_sessions;
DROP POLICY IF EXISTS billing_checkout_sessions_insert_policy ON public.billing_checkout_sessions;
DROP POLICY IF EXISTS billing_checkout_sessions_select_policy ON public.billing_checkout_sessions;
DROP TABLE IF EXISTS public.billing_checkout_sessions;

DROP FUNCTION IF EXISTS public.is_verified_platform_admin();

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_live_credit_minutes_nonnegative_check;
ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_plan_tier_check;
ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_status_check;

ALTER TABLE public.tenants
    DROP COLUMN IF EXISTS live_credit_minutes_balance,
    DROP COLUMN IF EXISTS plan_tier,
    DROP COLUMN IF EXISTS suspended_reason,
    DROP COLUMN IF EXISTS suspended_at,
    DROP COLUMN IF EXISTS status;

DROP INDEX IF EXISTS public.idx_users_is_platform_admin;
ALTER TABLE public.users DROP COLUMN IF EXISTS is_platform_admin;
