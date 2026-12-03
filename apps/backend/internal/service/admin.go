package service

import (
	"context"
	"errors"
	"fmt"
	"html"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
	"github.com/rs/zerolog"

	"github.com/tutorgrid/tutorgrid/internal/lib/email"
	"github.com/tutorgrid/tutorgrid/internal/lib/job"
	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/repository"
)

var (
	ErrContactRateLimited      = errors.New("contact: too many submissions from this address; please try again shortly")
	ErrInvalidContactInput     = errors.New("contact: invalid submission fields")
	ErrInvalidAdminInput       = errors.New("admin: invalid input")
	ErrInvalidAdminAuditReason = errors.New("admin: a clear reason (3–300 chars) is required for audit logging")
)

const (
	contactRateLimitWindow = 15 * time.Minute
	contactRateLimitMax    = 5
)

type AdminService struct {
	repo               *repository.AdminRepository
	redis              *redis.Client
	jobSvc             *job.JobService
	emailClient        *email.Client
	contactNotifyEmail string
	logger             *zerolog.Logger
}

func NewAdminService(
	repo *repository.AdminRepository,
	redisClient *redis.Client,
	jobSvc *job.JobService,
	emailClient *email.Client,
	contactNotifyEmail string,
	logger *zerolog.Logger,
) *AdminService {
	return &AdminService{
		repo:               repo,
		redis:              redisClient,
		jobSvc:             jobSvc,
		emailClient:        emailClient,
		contactNotifyEmail: strings.TrimSpace(contactNotifyEmail),
		logger:             logger,
	}
}

type SubmitContactInput struct {
	InquiryType  string
	Name         string
	Email        string
	Organization string
	RoleTitle    string
	Subject      string
	Message      string
	ClientIP     string
}

func (s *AdminService) SubmitPublicContact(ctx context.Context, in SubmitContactInput) (model.ContactInquiry, error) {
	inquiryType := strings.ToLower(strings.TrimSpace(in.InquiryType))
	if inquiryType == "" {
		inquiryType = model.InquiryTypeGeneral
	}
	if !model.ValidInquiryType(inquiryType) {
		return model.ContactInquiry{}, fmt.Errorf("%w: unsupported inquiry type", ErrInvalidContactInput)
	}

	name := strings.TrimSpace(in.Name)
	if n := utf8.RuneCountInString(name); n < 2 || n > 120 {
		return model.ContactInquiry{}, fmt.Errorf("%w: name must be 2-120 characters", ErrInvalidContactInput)
	}

	addr := strings.ToLower(strings.TrimSpace(in.Email))
	if addr == "" || !strings.Contains(addr, "@") || len(addr) > 180 {
		return model.ContactInquiry{}, fmt.Errorf("%w: valid email is required", ErrInvalidContactInput)
	}

	org := strings.TrimSpace(in.Organization)
	if utf8.RuneCountInString(org) > 160 {
		return model.ContactInquiry{}, fmt.Errorf("%w: organization is too long", ErrInvalidContactInput)
	}
	roleTitle := strings.TrimSpace(in.RoleTitle)
	if utf8.RuneCountInString(roleTitle) > 120 {
		return model.ContactInquiry{}, fmt.Errorf("%w: role title is too long", ErrInvalidContactInput)
	}

	subject := strings.TrimSpace(in.Subject)
	if n := utf8.RuneCountInString(subject); n < 3 || n > 160 {
		return model.ContactInquiry{}, fmt.Errorf("%w: subject must be 3-160 characters", ErrInvalidContactInput)
	}

	message := strings.TrimSpace(in.Message)
	if n := utf8.RuneCountInString(message); n < 10 || n > 4000 {
		return model.ContactInquiry{}, fmt.Errorf("%w: message must be 10-4000 characters", ErrInvalidContactInput)
	}

	// Redis IP rate limit (best-effort fail-open only if Redis is completely nil in unit tests).
	if s.redis != nil && strings.TrimSpace(in.ClientIP) != "" {
		key := "tg:rl:public_contact:" + strings.TrimSpace(in.ClientIP)
		count, err := s.redis.Incr(ctx, key).Result()
		if err == nil {
			if count == 1 {
				_ = s.redis.Expire(ctx, key, contactRateLimitWindow).Err()
			}
			if count > contactRateLimitMax {
				return model.ContactInquiry{}, ErrContactRateLimited
			}
		}
	}

	created, err := s.repo.CreateContactInquiry(ctx, inquiryType, name, addr, org, roleTitle, subject, message)
	if err != nil {
		return model.ContactInquiry{}, err
	}

	// Best-effort Resend alert email to operator inbox (never fails the persisted inquiry).
	if s.emailClient != nil && s.contactNotifyEmail != "" {
		go s.sendContactAlertEmail(created)
	}

	return created, nil
}

func (s *AdminService) sendContactAlertEmail(inq model.ContactInquiry) {
	subject := fmt.Sprintf("[TutorGrid %s] %s", strings.ToUpper(strings.ReplaceAll(inq.InquiryType, "_", " ")), inq.Subject)
	body := fmt.Sprintf(
		`<div style="font-family:Inter,Arial,sans-serif;background:#101411;color:#F3F0E8;padding:24px;border-radius:12px;">
			<h2 style="margin:0 0 12px;color:#8FAF94;">New TutorGrid Inquiry (%s)</h2>
			<p style="margin:4px 0;"><strong>From:</strong> %s &lt;%s&gt;</p>
			<p style="margin:4px 0;"><strong>Organization:</strong> %s (%s)</p>
			<p style="margin:4px 0;"><strong>Subject:</strong> %s</p>
			<hr style="border:none;border-top:1px solid rgba(243,240,232,0.14);margin:16px 0;" />
			<p style="white-space:pre-wrap;line-height:1.5;color:#F3F0E8;">%s</p>
			<p style="margin-top:18px;font-size:12px;color:#A6B0A8;">Inquiry ID: %s &middot; Manage in /admin &rarr; Pilot &amp; Contact Inbox.</p>
		</div>`,
		html.EscapeString(inq.InquiryType),
		html.EscapeString(inq.Name),
		html.EscapeString(inq.Email),
		html.EscapeString(inq.Organization),
		html.EscapeString(inq.RoleTitle),
		html.EscapeString(inq.Subject),
		html.EscapeString(inq.Message),
		html.EscapeString(inq.ID.String()),
	)
	if err := s.emailClient.SendRawHTML(s.contactNotifyEmail, subject, body); err != nil && s.logger != nil {
		s.logger.Warn().Err(err).Str("inquiry_id", inq.ID.String()).Msg("failed to send contact alert email via Resend")
	}
}

func (s *AdminService) GetOverview(ctx context.Context, adminUserID uuid.UUID) (model.PlatformOverview, error) {
	return s.repo.GetPlatformOverview(ctx, adminUserID)
}

func (s *AdminService) ListTenants(
	ctx context.Context,
	adminUserID uuid.UUID,
	search, statusFilter, planFilter string,
	limit int,
) ([]model.AdminTenantSummary, error) {
	limit = clampLimit(limit, 50, 100)
	if statusFilter != "" && !model.ValidTenantStatus(statusFilter) {
		return nil, fmt.Errorf("%w: invalid status filter", ErrInvalidAdminInput)
	}
	if planFilter != "" && !model.ValidPlanTier(planFilter) {
		return nil, fmt.Errorf("%w: invalid plan filter", ErrInvalidAdminInput)
	}
	return s.repo.ListTenants(ctx, adminUserID, search, statusFilter, planFilter, limit)
}

func (s *AdminService) ListTenantCreditLedger(
	ctx context.Context,
	adminUserID, tenantID uuid.UUID,
	limit int,
) ([]model.CreditLedgerEntry, error) {
	limit = clampLimit(limit, 40, 100)
	return s.repo.ListTenantCreditLedger(ctx, adminUserID, tenantID, limit)
}

func (s *AdminService) UpdateTenantPlanTier(
	ctx context.Context,
	adminUserID, tenantID uuid.UUID,
	planTier, reason string,
) (model.AdminTenantSummary, error) {
	tier := strings.ToLower(strings.TrimSpace(planTier))
	if !model.ValidPlanTier(tier) {
		return model.AdminTenantSummary{}, fmt.Errorf("%w: plan_tier must be free, founding_pilot, credit_pack, or center_pass", ErrInvalidAdminInput)
	}
	cleanReason, err := validateAuditReason(reason)
	if err != nil {
		return model.AdminTenantSummary{}, err
	}
	return s.repo.UpdateTenantPlanTier(ctx, adminUserID, tenantID, tier, cleanReason)
}

func (s *AdminService) AdjustTenantCredits(
	ctx context.Context,
	adminUserID, tenantID uuid.UUID,
	deltaMinutes int,
	source, reason string,
) (model.CreditLedgerEntry, int, error) {
	if deltaMinutes == 0 || deltaMinutes > 600000 || deltaMinutes < -600000 {
		return model.CreditLedgerEntry{}, 0, fmt.Errorf("%w: delta_minutes must be non-zero within +/-600000", ErrInvalidAdminInput)
	}
	cleanSource := strings.ToLower(strings.TrimSpace(source))
	if cleanSource == "" {
		if deltaMinutes > 0 {
			cleanSource = model.CreditSourceFoundingPilotGrant
		} else {
			cleanSource = model.CreditSourceAdminAdjustment
		}
	}
	switch cleanSource {
	case model.CreditSourceFoundingPilotGrant, model.CreditSourceAdminAdjustment, model.CreditSourceMonthlyAllowance:
	default:
		return model.CreditLedgerEntry{}, 0, fmt.Errorf("%w: unsupported admin credit source", ErrInvalidAdminInput)
	}
	cleanReason, err := validateAuditReason(reason)
	if err != nil {
		return model.CreditLedgerEntry{}, 0, err
	}
	return s.repo.AdjustTenantCredits(ctx, adminUserID, tenantID, deltaMinutes, cleanSource, cleanReason)
}

func (s *AdminService) SetTenantStatus(
	ctx context.Context,
	adminUserID, tenantID uuid.UUID,
	status, reason string,
) (model.AdminTenantSummary, error) {
	cleanStatus := strings.ToLower(strings.TrimSpace(status))
	if !model.ValidTenantStatus(cleanStatus) {
		return model.AdminTenantSummary{}, fmt.Errorf("%w: status must be active or suspended", ErrInvalidAdminInput)
	}
	cleanReason, err := validateAuditReason(reason)
	if err != nil {
		return model.AdminTenantSummary{}, err
	}
	return s.repo.SetTenantStatus(ctx, adminUserID, tenantID, cleanStatus, cleanReason)
}

func (s *AdminService) ListUsers(
	ctx context.Context,
	adminUserID uuid.UUID,
	search string,
	onlyAdmins bool,
	limit int,
) ([]model.AdminUserSummary, error) {
	limit = clampLimit(limit, 50, 100)
	return s.repo.ListUsers(ctx, adminUserID, search, onlyAdmins, limit)
}

func (s *AdminService) SetUserPlatformAdmin(
	ctx context.Context,
	adminUserID, targetUserID uuid.UUID,
	isAdmin bool,
	reason string,
) (model.AdminUserSummary, error) {
	cleanReason, err := validateAuditReason(reason)
	if err != nil {
		return model.AdminUserSummary{}, err
	}
	return s.repo.SetUserPlatformAdmin(ctx, adminUserID, targetUserID, isAdmin, cleanReason)
}

func (s *AdminService) ListSecurityResources(
	ctx context.Context,
	adminUserID uuid.UUID,
	scanFilter string,
	limit int,
) ([]model.AdminResourceQueueItem, error) {
	limit = clampLimit(limit, 50, 100)
	sf := strings.ToLower(strings.TrimSpace(scanFilter))
	switch sf {
	case "", "all", "infected", "pending", "skipped", "clean":
	default:
		return nil, fmt.Errorf("%w: invalid scan_status filter", ErrInvalidAdminInput)
	}
	return s.repo.ListSecurityResources(ctx, adminUserID, sf, limit)
}

func (s *AdminService) TriggerResourceRescan(
	ctx context.Context,
	adminUserID, resourceID uuid.UUID,
	reason string,
) error {
	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		cleanReason = "Platform operator requested malware rescan"
	}
	tenantID, err := s.repo.MarkResourceForRescan(ctx, adminUserID, resourceID, cleanReason)
	if err != nil {
		return err
	}
	if s.jobSvc != nil {
		if err := s.jobSvc.Publish(ctx, job.SubjectResourceScan, tenantID, resourceID.String(), job.ResourceJobPayload{
			TenantID:   tenantID,
			ResourceID: resourceID,
		}); err != nil && s.logger != nil {
			s.logger.Warn().Err(err).Str("resource_id", resourceID.String()).Msg("failed to publish admin rescan job to NATS")
		}
	}
	return nil
}

func (s *AdminService) ListContactInquiries(
	ctx context.Context,
	adminUserID uuid.UUID,
	statusFilter string,
	limit int,
) ([]model.ContactInquiry, error) {
	limit = clampLimit(limit, 50, 100)
	sf := strings.ToLower(strings.TrimSpace(statusFilter))
	if sf != "" && !model.ValidInquiryStatus(sf) {
		return nil, fmt.Errorf("%w: invalid inquiry status filter", ErrInvalidAdminInput)
	}
	return s.repo.ListContactInquiries(ctx, adminUserID, sf, limit)
}

func (s *AdminService) UpdateContactInquiry(
	ctx context.Context,
	adminUserID, inquiryID uuid.UUID,
	status, adminNotes string,
) (model.ContactInquiry, error) {
	cleanStatus := strings.ToLower(strings.TrimSpace(status))
	if !model.ValidInquiryStatus(cleanStatus) {
		return model.ContactInquiry{}, fmt.Errorf("%w: invalid inquiry status", ErrInvalidAdminInput)
	}
	cleanNotes := strings.TrimSpace(adminNotes)
	if utf8.RuneCountInString(cleanNotes) > 2000 {
		return model.ContactInquiry{}, fmt.Errorf("%w: admin_notes exceeds 2000 characters", ErrInvalidAdminInput)
	}
	return s.repo.UpdateContactInquiry(ctx, adminUserID, inquiryID, cleanStatus, cleanNotes)
}

func (s *AdminService) ListAdminAuditLogs(
	ctx context.Context,
	adminUserID uuid.UUID,
	limit int,
) ([]model.AdminAuditLog, error) {
	limit = clampLimit(limit, 60, 100)
	return s.repo.ListAdminAuditLogs(ctx, adminUserID, limit)
}

func validateAuditReason(reason string) (string, error) {
	trimmed := strings.TrimSpace(reason)
	if n := utf8.RuneCountInString(trimmed); n < 3 || n > 300 {
		return "", ErrInvalidAdminAuditReason
	}
	return trimmed, nil
}

func clampLimit(limit, defaultVal, maxVal int) int {
	if limit <= 0 {
		return defaultVal
	}
	if limit > maxVal {
		return maxVal
	}
	return limit
}
