-- Post-Restore Security ACL Hardening (ADR 0009 / Phase 6)
-- PostgreSQL ALTER DEFAULT PRIVILEGES grants SELECT/INSERT/UPDATE/DELETE to tutorgrid_app when
-- pg_restore recreates tables, and pg_dump's additive GRANT statements do not revoke defaults.
-- Always execute this idempotent script immediately after pg_restore.

REVOKE UPDATE, DELETE ON TABLE public.lesson_versions FROM tutorgrid_app;
REVOKE UPDATE, DELETE ON TABLE public.whiteboard_versions FROM tutorgrid_app;
REVOKE UPDATE, DELETE ON TABLE public.activity_versions FROM tutorgrid_app;
REVOKE UPDATE, DELETE ON TABLE public.admin_audit_logs FROM tutorgrid_app;
REVOKE UPDATE, DELETE ON TABLE public.tenant_credit_ledger FROM tutorgrid_app;
REVOKE DELETE ON TABLE public.contact_inquiries FROM tutorgrid_app;
REVOKE DELETE ON TABLE public.billing_checkout_sessions FROM tutorgrid_app;
