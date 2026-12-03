import { API_URL } from "@/config/env";
import { AuthApiError } from "@/lib/auth";

export type PlanTier = "free" | "founding_pilot" | "credit_pack" | "center_pass";
export type TenantStatus = "active" | "suspended";
export type InquiryType = "founding_pilot" | "school_center" | "partner_embed" | "general";
export type InquiryStatus = "new" | "contacted" | "approved" | "archived";

export interface PlatformOverview {
  total_tenants: number;
  active_tenants: number;
  suspended_tenants: number;
  founding_pilot_tenants: number;
  total_users: number;
  platform_admins: number;
  total_lessons: number;
  total_whiteboards: number;
  total_activities: number;
  total_activity_runs: number;
  active_collab_sessions: number;
  total_resources: number;
  total_storage_bytes: number;
  quarantined_resources: number;
  pending_scan_resources: number;
  unread_inquiries: number;
  total_live_credits_minutes: number;
  completed_bachs_orders: number;
}

export interface SystemHealthResponse {
  status: string;
  environment: string;
  timestamp: string;
  checks: Record<string, Record<string, unknown>>;
}

export interface AdminTenantSummary {
  id: string;
  name: string;
  slug: string;
  status: TenantStatus;
  suspended_at?: string | null;
  suspended_reason?: string | null;
  plan_tier: PlanTier;
  live_credit_minutes_balance: number;
  member_count: number;
  lesson_count: number;
  whiteboard_count: number;
  activity_count: number;
  storage_bytes: number;
  created_at: string;
  updated_at: string;
}

export interface AdminUserSummary {
  id: string;
  display_name: string;
  email: string;
  is_platform_admin: boolean;
  workspace_count: number;
  created_at: string;
  updated_at: string;
}

export interface AdminResourceQueueItem {
  id: string;
  tenant_id: string;
  tenant_name: string;
  tenant_slug: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  upload_status: string;
  scan_status: string;
  uploaded_by_email: string;
  created_at: string;
  updated_at: string;
}

export interface ContactInquiry {
  id: string;
  inquiry_type: InquiryType;
  name: string;
  email: string;
  organization: string;
  role_title: string;
  subject: string;
  message: string;
  status: InquiryStatus;
  admin_notes: string;
  reviewed_by_user_id?: string | null;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminAuditLog {
  id: string;
  actor_user_id: string;
  actor_email: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string;
  reason: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CreditLedgerEntry {
  id: string;
  tenant_id: string;
  delta_minutes: number;
  balance_after_minutes: number;
  source: string;
  external_provider?: string | null;
  external_payment_ref?: string | null;
  reason: string;
  actor_user_id?: string | null;
  actor_email?: string;
  created_at: string;
}

async function requestAdminJSON<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
    ...init,
  });

  const payload = (await response.json().catch(() => ({}))) as T & {
    code?: string;
    message?: string;
    error?: { code?: string; message?: string };
  };

  if (!response.ok) {
    throw new AuthApiError(
      response.status,
      payload.error?.code ?? payload.code ?? "REQUEST_FAILED",
      payload.error?.message ?? payload.message ?? `Request failed (HTTP ${response.status})`,
    );
  }
  return payload;
}

export interface SubmitContactPayload {
  inquiry_type: InquiryType;
  name: string;
  email: string;
  organization: string;
  role_title: string;
  subject: string;
  message: string;
}

export function submitPublicContact(payload: SubmitContactPayload): Promise<{
  inquiry: { id: string; inquiry_type: InquiryType; status: InquiryStatus; created_at: string };
  message: string;
}> {
  return requestAdminJSON("/api/v1/public/contact", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchAdminOverview(): Promise<{ overview: PlatformOverview }> {
  return requestAdminJSON("/api/v1/admin/overview");
}

export function fetchAdminHealth(): Promise<SystemHealthResponse> {
  return requestAdminJSON("/api/v1/admin/health");
}

export function fetchAdminTenants(params?: {
  search?: string;
  status?: string;
  plan?: string;
}): Promise<{ tenants: AdminTenantSummary[] }> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.status) qs.set("status", params.status);
  if (params?.plan) qs.set("plan", params.plan);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestAdminJSON(`/api/v1/admin/tenants${suffix}`);
}

export function fetchAdminTenantCreditLedger(
  tenantId: string,
): Promise<{ ledger: CreditLedgerEntry[] }> {
  return requestAdminJSON(`/api/v1/admin/tenants/${encodeURIComponent(tenantId)}/credits`);
}

export function updateAdminTenantPlan(
  tenantId: string,
  plan_tier: PlanTier,
  reason: string,
): Promise<{ tenant: AdminTenantSummary }> {
  return requestAdminJSON(`/api/v1/admin/tenants/${encodeURIComponent(tenantId)}/plan`, {
    method: "PATCH",
    body: JSON.stringify({ plan_tier, reason }),
  });
}

export function adjustAdminTenantCredits(
  tenantId: string,
  delta_minutes: number,
  source: "founding_pilot_grant" | "admin_adjustment" | "monthly_allowance",
  reason: string,
): Promise<{ entry: CreditLedgerEntry; live_credit_minutes_balance: number }> {
  return requestAdminJSON(`/api/v1/admin/tenants/${encodeURIComponent(tenantId)}/credits`, {
    method: "POST",
    body: JSON.stringify({ delta_minutes, source, reason }),
  });
}

export function updateAdminTenantStatus(
  tenantId: string,
  status: TenantStatus,
  reason: string,
): Promise<{ tenant: AdminTenantSummary }> {
  return requestAdminJSON(`/api/v1/admin/tenants/${encodeURIComponent(tenantId)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status, reason }),
  });
}

export function fetchAdminUsers(params?: {
  search?: string;
  onlyAdmins?: boolean;
}): Promise<{ users: AdminUserSummary[] }> {
  const qs = new URLSearchParams();
  if (params?.search) qs.set("search", params.search);
  if (params?.onlyAdmins) qs.set("only_admins", "true");
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return requestAdminJSON(`/api/v1/admin/users${suffix}`);
}

export function setUserPlatformAdmin(
  userId: string,
  is_platform_admin: boolean,
  reason: string,
): Promise<{ user: AdminUserSummary }> {
  return requestAdminJSON(`/api/v1/admin/users/${encodeURIComponent(userId)}/platform-admin`, {
    method: "PATCH",
    body: JSON.stringify({ is_platform_admin, reason }),
  });
}

export function fetchAdminSecurityResources(
  scanStatus?: string,
): Promise<{ resources: AdminResourceQueueItem[] }> {
  const suffix = scanStatus ? `?scan_status=${encodeURIComponent(scanStatus)}` : "";
  return requestAdminJSON(`/api/v1/admin/security/resources${suffix}`);
}

export function triggerAdminResourceRescan(
  resourceId: string,
  reason = "Platform operator requested malware rescan",
): Promise<{ status: string }> {
  return requestAdminJSON(
    `/api/v1/admin/security/resources/${encodeURIComponent(resourceId)}/rescan`,
    {
      method: "POST",
      body: JSON.stringify({ reason }),
    },
  );
}

export function fetchAdminInquiries(status?: string): Promise<{ inquiries: ContactInquiry[] }> {
  const suffix = status ? `?status=${encodeURIComponent(status)}` : "";
  return requestAdminJSON(`/api/v1/admin/inquiries${suffix}`);
}

export function updateAdminInquiry(
  inquiryId: string,
  status: InquiryStatus,
  admin_notes: string,
): Promise<{ inquiry: ContactInquiry }> {
  return requestAdminJSON(`/api/v1/admin/inquiries/${encodeURIComponent(inquiryId)}`, {
    method: "PATCH",
    body: JSON.stringify({ status, admin_notes }),
  });
}

export function fetchAdminAuditLogs(): Promise<{ audit_logs: AdminAuditLog[] }> {
  return requestAdminJSON("/api/v1/admin/audit-logs");
}
