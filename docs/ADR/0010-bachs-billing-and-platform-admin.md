# ADR 0010: Bachs.io Hybrid Credits Billing & Defense-in-Depth Platform Admin Portal

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Product Owner, Engineering

## Context
TutorGrid requires:
1. A cross-tenant **Platform Operator Admin Portal (`/admin`)** for managing workspaces, plans, Founding Pilot grants, user operator access, Backblaze B2 malware moderation queues, public contact/pilot inquiries, and live system health — without weakening PostgreSQL `FORCE ROW LEVEL SECURITY` (`tutorgrid_app` with `NOBYPASSRLS`) for normal tenant traffic.
2. A **Hybrid Monetization Model** (*Author Free Forever + Starter Monthly Live Hours + Rollover Live Credit Packs with zero per-seat tax + Optional Tutoring Center / School Pass*) supporting global cards alongside African bank transfers, mobile money, and stablecoin settlements.
3. A **Public Company Website** (`/`, `/product`, `/pricing`, `/about`, `/security`, `/contact`, `/privacy`, `/terms`) connected directly to PostgreSQL & Resend for Founding Pilot applications and live billing checkout.

## Decision

### 1. Billing & Checkout Provider: Bachs.io (`bachs.io`)
- Adopt **Bachs.io** as TutorGrid's payment & checkout provider via standard Go `net/http` + `crypto/hmac` + `crypto/sha256` (zero extra third-party Go SDK dependencies):
  - Sandbox keys (`sk_sandbox_*`) automatically route to `https://sandbox-api.bachs.io`; live keys (`sk_live_*`) route to `https://api.bachs.io`.
  - Checkout sessions are created exclusively server-side (`POST /v1/checkout-sessions`) from server-defined pack SKUs (`pack_25h`, `pack_100h`, `center_pass_monthly`) — client-supplied prices or credit counts are never accepted.
  - Fulfillment runs through an **atomic, idempotent credit ledger** (`billing_checkout_sessions` + append-only `tenant_credit_ledger` with unique `external_payment_ref`) driven by:
    1. Signed webhooks at `POST /api/v1/webhooks/bachs` verified via `X-Bachs-Signature-V2` (`t=...,v1=...`) or `X-Bachs-Timestamp` + `X-Bachs-Signature` (`HMAC-SHA256(secret, "{timestamp}.{raw_body}")`) with a 300-second replay window (fail-closed when invalid or unconfigured).
    2. Server-side return verification (`POST /api/v1/billing/checkout/:checkoutId/verify`) querying Bachs `GET /v1/checkout-sessions/{id}` directly.

### 2. Defense-in-Depth Platform Admin & Billing System RLS
- Never grant `BYPASSRLS` to `tutorgrid_app`.
- Add `users.is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE`, bootstrapped idempotently from `TUTORGRID_ADMIN.PLATFORM_ADMIN_EMAILS` on OAuth sync and manageable in `/admin` (with self-demotion protection).
- Introduce `public.is_verified_platform_admin()` in PostgreSQL, which requires **both** a transaction-local `app.platform_admin_mode = 'true'` setting (applied exclusively by `database.RunInPlatformAdminTx` behind `RequirePlatformAdmin` middleware) **and** an in-database check confirming `app.current_user_id` has `users.is_platform_admin = TRUE`.
- Normal workspace requests never set `app.platform_admin_mode`, keeping platform admins strictly tenant-isolated when teaching inside a workspace.
- Webhook fulfillment uses a narrow `app.billing_system_mode = 'true'` transaction context scoped exclusively to `billing_checkout_sessions`, `tenants`, and `tenant_credit_ledger` (no access to lessons, whiteboards, resources, or learner responses).
- `admin_audit_logs` and `tenant_credit_ledger` revoke `UPDATE, DELETE` from `tutorgrid_app` (enforced both in Migration `018` and `deployments/postgres/post-restore-acls.sql`).

### 3. Tenant Suspension Enforcement
- Add `tenants.status ('active' | 'suspended')`, `suspended_at`, and `suspended_reason`.
- `RequireTenant` middleware enforces `403 TENANT_SUSPENDED` immediately for suspended workspaces across all tenant-scoped API routes until reactivated by a platform operator.

## Consequences
- **Positive:** Tutors and tutoring centers globally and across Africa can buy rollover Live Credit Packs without monthly subscription lock-in; double-crediting is prevented at the database constraint level; cross-tenant admin operations are audited and impossible to reach without a verified DB platform admin user.
- **Trade-offs:** Live webhook delivery requires configuring `TUTORGRID_BILLING.BACHS_WEBHOOK_SECRET` in production/staging (local sandbox development can use either `bachs listen` or return-URL server verification).
