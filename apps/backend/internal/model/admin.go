package model

import (
	"time"

	"github.com/google/uuid"
)

const (
	TenantStatusActive    = "active"
	TenantStatusSuspended = "suspended"

	PlanTierFree          = "free"
	PlanTierFoundingPilot = "founding_pilot"
	PlanTierCreditPack    = "credit_pack"
	PlanTierCenterPass    = "center_pass"

	InquiryTypeFoundingPilot = "founding_pilot"
	InquiryTypeSchoolCenter  = "school_center"
	InquiryTypePartnerEmbed  = "partner_embed"
	InquiryTypeGeneral       = "general"

	InquiryStatusNew       = "new"
	InquiryStatusContacted = "contacted"
	InquiryStatusApproved  = "approved"
	InquiryStatusArchived  = "archived"
)

func ValidPlanTier(tier string) bool {
	switch tier {
	case PlanTierFree, PlanTierFoundingPilot, PlanTierCreditPack, PlanTierCenterPass:
		return true
	default:
		return false
	}
}

func ValidTenantStatus(status string) bool {
	return status == TenantStatusActive || status == TenantStatusSuspended
}

func ValidInquiryType(t string) bool {
	switch t {
	case InquiryTypeFoundingPilot, InquiryTypeSchoolCenter, InquiryTypePartnerEmbed, InquiryTypeGeneral:
		return true
	default:
		return false
	}
}

func ValidInquiryStatus(s string) bool {
	switch s {
	case InquiryStatusNew, InquiryStatusContacted, InquiryStatusApproved, InquiryStatusArchived:
		return true
	default:
		return false
	}
}

type PlatformOverview struct {
	TotalTenants          int64 `json:"total_tenants"`
	ActiveTenants         int64 `json:"active_tenants"`
	SuspendedTenants      int64 `json:"suspended_tenants"`
	FoundingPilotTenants  int64 `json:"founding_pilot_tenants"`
	TotalUsers            int64 `json:"total_users"`
	PlatformAdmins        int64 `json:"platform_admins"`
	TotalLessons          int64 `json:"total_lessons"`
	TotalWhiteboards      int64 `json:"total_whiteboards"`
	TotalActivities       int64 `json:"total_activities"`
	TotalActivityRuns     int64 `json:"total_activity_runs"`
	ActiveCollabSessions  int64 `json:"active_collab_sessions"`
	TotalResources        int64 `json:"total_resources"`
	TotalStorageBytes     int64 `json:"total_storage_bytes"`
	QuarantinedResources  int64 `json:"quarantined_resources"`
	PendingScanResources  int64 `json:"pending_scan_resources"`
	UnreadInquiries       int64 `json:"unread_inquiries"`
	TotalLiveCreditsMins  int64 `json:"total_live_credits_minutes"`
	CompletedBachsOrders  int64 `json:"completed_bachs_orders"`
}

type AdminTenantSummary struct {
	ID                       uuid.UUID  `json:"id"`
	Name                     string     `json:"name"`
	Slug                     string     `json:"slug"`
	Status                   string     `json:"status"`
	SuspendedAt              *time.Time `json:"suspended_at,omitempty"`
	SuspendedReason          *string    `json:"suspended_reason,omitempty"`
	PlanTier                 string     `json:"plan_tier"`
	LiveCreditMinutesBalance int        `json:"live_credit_minutes_balance"`
	MemberCount              int64      `json:"member_count"`
	LessonCount              int64      `json:"lesson_count"`
	WhiteboardCount          int64      `json:"whiteboard_count"`
	ActivityCount            int64      `json:"activity_count"`
	StorageBytes             int64      `json:"storage_bytes"`
	CreatedAt                time.Time  `json:"created_at"`
	UpdatedAt                time.Time  `json:"updated_at"`
}

type AdminUserSummary struct {
	ID              uuid.UUID `json:"id"`
	DisplayName     string    `json:"display_name"`
	Email           string    `json:"email"`
	IsPlatformAdmin bool      `json:"is_platform_admin"`
	WorkspaceCount  int64     `json:"workspace_count"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

type AdminResourceQueueItem struct {
	ID            uuid.UUID  `json:"id"`
	TenantID      uuid.UUID  `json:"tenant_id"`
	TenantName    string     `json:"tenant_name"`
	TenantSlug    string     `json:"tenant_slug"`
	FileName      string     `json:"file_name"`
	MimeType      string     `json:"mime_type"`
	SizeBytes     int64      `json:"size_bytes"`
	UploadStatus  string     `json:"upload_status"`
	ScanStatus    string     `json:"scan_status"`
	UploadedBy    string     `json:"uploaded_by_email"`
	CreatedAt     time.Time  `json:"created_at"`
	UpdatedAt     time.Time  `json:"updated_at"`
}

type ContactInquiry struct {
	ID               uuid.UUID  `json:"id"`
	InquiryType      string     `json:"inquiry_type"`
	Name             string     `json:"name"`
	Email            string     `json:"email"`
	Organization     string     `json:"organization"`
	RoleTitle        string     `json:"role_title"`
	Subject          string     `json:"subject"`
	Message          string     `json:"message"`
	Status           string     `json:"status"`
	AdminNotes       string     `json:"admin_notes"`
	ReviewedByUserID *uuid.UUID `json:"reviewed_by_user_id,omitempty"`
	ReviewedAt       *time.Time `json:"reviewed_at,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
}

type AdminAuditLog struct {
	ID          uuid.UUID      `json:"id"`
	ActorUserID uuid.UUID      `json:"actor_user_id"`
	ActorEmail  string         `json:"actor_email"`
	ActorName   string         `json:"actor_name"`
	Action      string         `json:"action"`
	TargetType  string         `json:"target_type"`
	TargetID    string         `json:"target_id"`
	Reason      string         `json:"reason"`
	Metadata    map[string]any `json:"metadata"`
	CreatedAt   time.Time      `json:"created_at"`
}

type CreditLedgerEntry struct {
	ID                  uuid.UUID  `json:"id"`
	TenantID            uuid.UUID  `json:"tenant_id"`
	DeltaMinutes        int        `json:"delta_minutes"`
	BalanceAfterMinutes int        `json:"balance_after_minutes"`
	Source              string     `json:"source"`
	ExternalProvider    *string    `json:"external_provider,omitempty"`
	ExternalPaymentRef  *string    `json:"external_payment_ref,omitempty"`
	Reason              string     `json:"reason"`
	ActorUserID         *uuid.UUID `json:"actor_user_id,omitempty"`
	ActorEmail          string     `json:"actor_email,omitempty"`
	CreatedAt           time.Time  `json:"created_at"`
}
