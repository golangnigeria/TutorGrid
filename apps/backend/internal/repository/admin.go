package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

var (
	ErrAdminTenantNotFound      = errors.New("admin: workspace not found")
	ErrAdminUserNotFound        = errors.New("admin: user not found")
	ErrAdminInquiryNotFound     = errors.New("admin: contact inquiry not found")
	ErrAdminResourceNotFound    = errors.New("admin: resource not found")
	ErrInsufficientCredits      = errors.New("admin: credit adjustment would result in a negative balance")
	ErrCannotDemoteSelf         = errors.New("admin: platform operators cannot revoke their own admin access")
)

type AdminRepository struct {
	pool *pgxpool.Pool
}

func NewAdminRepository(pool *pgxpool.Pool) *AdminRepository {
	return &AdminRepository{pool: pool}
}

func (r *AdminRepository) CreateContactInquiry(
	ctx context.Context,
	inquiryType, name, email, organization, roleTitle, subject, message string,
) (model.ContactInquiry, error) {
	id := uuid.New()
	now := time.Now().UTC()
	normalizedEmail := strings.ToLower(strings.TrimSpace(email))
	err := database.RunInPublicContactTx(ctx, r.pool, func(ctx context.Context, tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `
			INSERT INTO contact_inquiries (
				id, inquiry_type, name, email, organization, role_title, subject, message, status, created_at, updated_at
			)
			VALUES (
				@id, @inquiry_type, @name, @email, @organization, @role_title, @subject, @message, 'new', @created_at, @updated_at
			)
		`, pgx.StrictNamedArgs{
			"id":           id,
			"inquiry_type": inquiryType,
			"name":         name,
			"email":        normalizedEmail,
			"organization": organization,
			"role_title":   roleTitle,
			"subject":      subject,
			"message":      message,
			"created_at":   now,
			"updated_at":   now,
		})
		return err
	})
	if err != nil {
		return model.ContactInquiry{}, fmt.Errorf("repository: create contact inquiry: %w", err)
	}
	return model.ContactInquiry{
		ID:           id,
		InquiryType:  inquiryType,
		Name:         name,
		Email:        normalizedEmail,
		Organization: organization,
		RoleTitle:    roleTitle,
		Subject:      subject,
		Message:      message,
		Status:       model.InquiryStatusNew,
		CreatedAt:    now,
		UpdatedAt:    now,
	}, nil
}

func (r *AdminRepository) GetPlatformOverview(ctx context.Context, adminUserID uuid.UUID) (model.PlatformOverview, error) {
	var ov model.PlatformOverview
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		return tx.QueryRow(ctx, `
			SELECT
				(SELECT COUNT(*) FROM tenants),
				(SELECT COUNT(*) FROM tenants WHERE status = 'active'),
				(SELECT COUNT(*) FROM tenants WHERE status = 'suspended'),
				(SELECT COUNT(*) FROM tenants WHERE plan_tier = 'founding_pilot'),
				(SELECT COUNT(*) FROM users),
				(SELECT COUNT(*) FROM users WHERE is_platform_admin = TRUE),
				(SELECT COUNT(*) FROM lessons),
				(SELECT COUNT(*) FROM whiteboard_documents),
				(SELECT COUNT(*) FROM activities),
				(SELECT COUNT(*) FROM activity_runs),
				(SELECT COUNT(*) FROM whiteboard_sessions WHERE status = 'active'),
				(SELECT COUNT(*) FROM resources WHERE status = 'ready'),
				(SELECT COALESCE(SUM(size_bytes), 0) FROM resources WHERE status = 'ready'),
				(SELECT COUNT(*) FROM resources WHERE malware_scan_status = 'infected'),
				(SELECT COUNT(*) FROM resources WHERE status = 'ready' AND malware_scan_status IN ('pending', 'skipped')),
				(SELECT COUNT(*) FROM contact_inquiries WHERE status = 'new'),
				(SELECT COALESCE(SUM(live_credit_minutes_balance), 0) FROM tenants),
				(SELECT COUNT(*) FROM billing_checkout_sessions WHERE status = 'completed')
		`).Scan(
			&ov.TotalTenants,
			&ov.ActiveTenants,
			&ov.SuspendedTenants,
			&ov.FoundingPilotTenants,
			&ov.TotalUsers,
			&ov.PlatformAdmins,
			&ov.TotalLessons,
			&ov.TotalWhiteboards,
			&ov.TotalActivities,
			&ov.TotalActivityRuns,
			&ov.ActiveCollabSessions,
			&ov.TotalResources,
			&ov.TotalStorageBytes,
			&ov.QuarantinedResources,
			&ov.PendingScanResources,
			&ov.UnreadInquiries,
			&ov.TotalLiveCreditsMins,
			&ov.CompletedBachsOrders,
		)
	})
	if err != nil {
		return model.PlatformOverview{}, fmt.Errorf("repository: get platform overview: %w", err)
	}
	return ov, nil
}

func (r *AdminRepository) ListTenants(
	ctx context.Context,
	adminUserID uuid.UUID,
	search, statusFilter, planFilter string,
	limit int,
) ([]model.AdminTenantSummary, error) {
	items := make([]model.AdminTenantSummary, 0)
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				t.id, t.name, t.slug, t.status, t.suspended_at, t.suspended_reason,
				t.plan_tier, t.live_credit_minutes_balance,
				COALESCE(m.cnt, 0),
				COALESCE(l.cnt, 0),
				COALESCE(w.cnt, 0),
				COALESCE(a.cnt, 0),
				COALESCE(res.bytes, 0),
				t.created_at, t.updated_at
			FROM tenants t
			LEFT JOIN (SELECT tenant_id, COUNT(*) AS cnt FROM tenant_memberships GROUP BY tenant_id) m ON m.tenant_id = t.id
			LEFT JOIN (SELECT tenant_id, COUNT(*) AS cnt FROM lessons GROUP BY tenant_id) l ON l.tenant_id = t.id
			LEFT JOIN (SELECT tenant_id, COUNT(*) AS cnt FROM whiteboard_documents GROUP BY tenant_id) w ON w.tenant_id = t.id
			LEFT JOIN (SELECT tenant_id, COUNT(*) AS cnt FROM activities GROUP BY tenant_id) a ON a.tenant_id = t.id
			LEFT JOIN (SELECT tenant_id, COALESCE(SUM(size_bytes), 0) AS bytes FROM resources WHERE status = 'ready' GROUP BY tenant_id) res ON res.tenant_id = t.id
			WHERE (@search = '' OR LOWER(t.name) LIKE '%' || LOWER(@search) || '%' OR LOWER(t.slug) LIKE '%' || LOWER(@search) || '%')
			  AND (@status_filter = '' OR t.status = @status_filter)
			  AND (@plan_filter = '' OR t.plan_tier = @plan_filter)
			ORDER BY t.created_at DESC
			LIMIT @limit
		`, pgx.StrictNamedArgs{
			"search":        strings.TrimSpace(search),
			"status_filter": strings.TrimSpace(statusFilter),
			"plan_filter":   strings.TrimSpace(planFilter),
			"limit":         limit,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var it model.AdminTenantSummary
			if err := rows.Scan(
				&it.ID, &it.Name, &it.Slug, &it.Status, &it.SuspendedAt, &it.SuspendedReason,
				&it.PlanTier, &it.LiveCreditMinutesBalance,
				&it.MemberCount, &it.LessonCount, &it.WhiteboardCount, &it.ActivityCount, &it.StorageBytes,
				&it.CreatedAt, &it.UpdatedAt,
			); err != nil {
				return err
			}
			items = append(items, it)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list admin tenants: %w", err)
	}
	return items, nil
}

func (r *AdminRepository) ListTenantCreditLedger(
	ctx context.Context,
	adminUserID, tenantID uuid.UUID,
	limit int,
) ([]model.CreditLedgerEntry, error) {
	items := make([]model.CreditLedgerEntry, 0)
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				l.id, l.tenant_id, l.delta_minutes, l.balance_after_minutes,
				l.source, l.external_provider, l.external_payment_ref,
				l.reason, l.actor_user_id, COALESCE(u.email, ''), l.created_at
			FROM tenant_credit_ledger l
			LEFT JOIN users u ON u.id = l.actor_user_id
			WHERE l.tenant_id = @tenant_id
			ORDER BY l.created_at DESC
			LIMIT @limit
		`, pgx.StrictNamedArgs{
			"tenant_id": tenantID,
			"limit":     limit,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var e model.CreditLedgerEntry
			if err := rows.Scan(
				&e.ID, &e.TenantID, &e.DeltaMinutes, &e.BalanceAfterMinutes,
				&e.Source, &e.ExternalProvider, &e.ExternalPaymentRef,
				&e.Reason, &e.ActorUserID, &e.ActorEmail, &e.CreatedAt,
			); err != nil {
				return err
			}
			items = append(items, e)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list tenant credit ledger: %w", err)
	}
	return items, nil
}

func (r *AdminRepository) UpdateTenantPlanTier(
	ctx context.Context,
	adminUserID, tenantID uuid.UUID,
	planTier, reason string,
) (model.AdminTenantSummary, error) {
	var updated model.AdminTenantSummary
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		var prevPlan string
		err := tx.QueryRow(ctx, `
			SELECT plan_tier FROM tenants WHERE id = @tenant_id FOR UPDATE
		`, pgx.StrictNamedArgs{"tenant_id": tenantID}).Scan(&prevPlan)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrAdminTenantNotFound
			}
			return err
		}

		err = tx.QueryRow(ctx, `
			UPDATE tenants
			SET plan_tier = @plan_tier, updated_at = NOW()
			WHERE id = @tenant_id
			RETURNING id, name, slug, status, suspended_at, suspended_reason,
			          plan_tier, live_credit_minutes_balance, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"tenant_id": tenantID,
			"plan_tier": planTier,
		}).Scan(
			&updated.ID, &updated.Name, &updated.Slug, &updated.Status, &updated.SuspendedAt,
			&updated.SuspendedReason, &updated.PlanTier, &updated.LiveCreditMinutesBalance,
			&updated.CreatedAt, &updated.UpdatedAt,
		)
		if err != nil {
			return err
		}

		return insertAuditLogTx(ctx, tx, adminUserID, "tenant.plan_updated", "tenant", tenantID.String(), reason, map[string]any{
			"previous_plan_tier": prevPlan,
			"new_plan_tier":      planTier,
		})
	})
	if err != nil {
		return model.AdminTenantSummary{}, err
	}
	return updated, nil
}

func (r *AdminRepository) AdjustTenantCredits(
	ctx context.Context,
	adminUserID, tenantID uuid.UUID,
	deltaMinutes int,
	source, reason string,
) (model.CreditLedgerEntry, int, error) {
	var entry model.CreditLedgerEntry
	var newBalance int
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		var currentBalance int
		err := tx.QueryRow(ctx, `
			SELECT live_credit_minutes_balance
			FROM tenants
			WHERE id = @tenant_id
			FOR UPDATE
		`, pgx.StrictNamedArgs{"tenant_id": tenantID}).Scan(&currentBalance)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrAdminTenantNotFound
			}
			return err
		}

		newBalance = currentBalance + deltaMinutes
		if newBalance < 0 {
			return ErrInsufficientCredits
		}

		if _, err := tx.Exec(ctx, `
			UPDATE tenants
			SET live_credit_minutes_balance = @balance, updated_at = NOW()
			WHERE id = @tenant_id
		`, pgx.StrictNamedArgs{
			"tenant_id": tenantID,
			"balance":   newBalance,
		}); err != nil {
			return err
		}

		if err := tx.QueryRow(ctx, `
			INSERT INTO tenant_credit_ledger (
				tenant_id, delta_minutes, balance_after_minutes, source, reason, actor_user_id
			)
			VALUES (
				@tenant_id, @delta_minutes, @balance_after_minutes, @source, @reason, @actor_user_id
			)
			RETURNING id, tenant_id, delta_minutes, balance_after_minutes, source,
			          external_provider, external_payment_ref, reason, actor_user_id, created_at
		`, pgx.StrictNamedArgs{
			"tenant_id":             tenantID,
			"delta_minutes":         deltaMinutes,
			"balance_after_minutes": newBalance,
			"source":                source,
			"reason":                reason,
			"actor_user_id":         adminUserID,
		}).Scan(
			&entry.ID, &entry.TenantID, &entry.DeltaMinutes, &entry.BalanceAfterMinutes,
			&entry.Source, &entry.ExternalProvider, &entry.ExternalPaymentRef,
			&entry.Reason, &entry.ActorUserID, &entry.CreatedAt,
		); err != nil {
			return err
		}

		return insertAuditLogTx(ctx, tx, adminUserID, "tenant.credits_adjusted", "tenant", tenantID.String(), reason, map[string]any{
			"delta_minutes":         deltaMinutes,
			"previous_balance":      currentBalance,
			"balance_after_minutes": newBalance,
			"source":                source,
		})
	})
	if err != nil {
		return model.CreditLedgerEntry{}, 0, err
	}
	return entry, newBalance, nil
}

func (r *AdminRepository) SetTenantStatus(
	ctx context.Context,
	adminUserID, tenantID uuid.UUID,
	status, reason string,
) (model.AdminTenantSummary, error) {
	var updated model.AdminTenantSummary
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		var prevStatus string
		err := tx.QueryRow(ctx, `
			SELECT status FROM tenants WHERE id = @tenant_id FOR UPDATE
		`, pgx.StrictNamedArgs{"tenant_id": tenantID}).Scan(&prevStatus)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrAdminTenantNotFound
			}
			return err
		}

		var suspendedAt *time.Time
		var suspendedReason *string
		if status == model.TenantStatusSuspended {
			now := time.Now().UTC()
			suspendedAt = &now
			suspendedReason = &reason
		}

		err = tx.QueryRow(ctx, `
			UPDATE tenants
			SET status = @status,
			    suspended_at = @suspended_at,
			    suspended_reason = @suspended_reason,
			    updated_at = NOW()
			WHERE id = @tenant_id
			RETURNING id, name, slug, status, suspended_at, suspended_reason,
			          plan_tier, live_credit_minutes_balance, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"tenant_id":        tenantID,
			"status":           status,
			"suspended_at":     suspendedAt,
			"suspended_reason": suspendedReason,
		}).Scan(
			&updated.ID, &updated.Name, &updated.Slug, &updated.Status, &updated.SuspendedAt,
			&updated.SuspendedReason, &updated.PlanTier, &updated.LiveCreditMinutesBalance,
			&updated.CreatedAt, &updated.UpdatedAt,
		)
		if err != nil {
			return err
		}

		action := "tenant.reactivated"
		if status == model.TenantStatusSuspended {
			action = "tenant.suspended"
		}
		return insertAuditLogTx(ctx, tx, adminUserID, action, "tenant", tenantID.String(), reason, map[string]any{
			"previous_status": prevStatus,
			"new_status":      status,
		})
	})
	if err != nil {
		return model.AdminTenantSummary{}, err
	}
	return updated, nil
}

func (r *AdminRepository) ListUsers(
	ctx context.Context,
	adminUserID uuid.UUID,
	search string,
	onlyAdmins bool,
	limit int,
) ([]model.AdminUserSummary, error) {
	items := make([]model.AdminUserSummary, 0)
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				u.id, u.display_name, u.email, u.is_platform_admin,
				COALESCE(m.cnt, 0), u.created_at, u.updated_at
			FROM users u
			LEFT JOIN (SELECT user_id, COUNT(*) AS cnt FROM tenant_memberships GROUP BY user_id) m ON m.user_id = u.id
			WHERE (@search = '' OR LOWER(u.email) LIKE '%' || LOWER(@search) || '%' OR LOWER(u.display_name) LIKE '%' || LOWER(@search) || '%')
			  AND (NOT @only_admins OR u.is_platform_admin = TRUE)
			ORDER BY u.is_platform_admin DESC, u.created_at DESC
			LIMIT @limit
		`, pgx.StrictNamedArgs{
			"search":      strings.TrimSpace(search),
			"only_admins": onlyAdmins,
			"limit":       limit,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var u model.AdminUserSummary
			if err := rows.Scan(
				&u.ID, &u.DisplayName, &u.Email, &u.IsPlatformAdmin,
				&u.WorkspaceCount, &u.CreatedAt, &u.UpdatedAt,
			); err != nil {
				return err
			}
			items = append(items, u)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list admin users: %w", err)
	}
	return items, nil
}

func (r *AdminRepository) SetUserPlatformAdmin(
	ctx context.Context,
	adminUserID, targetUserID uuid.UUID,
	isAdmin bool,
	reason string,
) (model.AdminUserSummary, error) {
	if adminUserID == targetUserID && !isAdmin {
		return model.AdminUserSummary{}, ErrCannotDemoteSelf
	}
	var updated model.AdminUserSummary
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		var prev bool
		err := tx.QueryRow(ctx, `
			SELECT is_platform_admin FROM users WHERE id = @user_id FOR UPDATE
		`, pgx.StrictNamedArgs{"user_id": targetUserID}).Scan(&prev)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrAdminUserNotFound
			}
			return err
		}

		err = tx.QueryRow(ctx, `
			UPDATE users
			SET is_platform_admin = @is_platform_admin, updated_at = NOW()
			WHERE id = @user_id
			RETURNING id, display_name, email, is_platform_admin, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"user_id":           targetUserID,
			"is_platform_admin": isAdmin,
		}).Scan(
			&updated.ID, &updated.DisplayName, &updated.Email, &updated.IsPlatformAdmin,
			&updated.CreatedAt, &updated.UpdatedAt,
		)
		if err != nil {
			return err
		}

		action := "user.platform_admin_revoked"
		if isAdmin {
			action = "user.platform_admin_granted"
		}
		return insertAuditLogTx(ctx, tx, adminUserID, action, "user", targetUserID.String(), reason, map[string]any{
			"target_email":       updated.Email,
			"previous_is_admin":  prev,
			"new_is_admin":       isAdmin,
		})
	})
	if err != nil {
		return model.AdminUserSummary{}, err
	}
	return updated, nil
}

func (r *AdminRepository) ListSecurityResources(
	ctx context.Context,
	adminUserID uuid.UUID,
	scanFilter string,
	limit int,
) ([]model.AdminResourceQueueItem, error) {
	items := make([]model.AdminResourceQueueItem, 0)
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				r.id, r.tenant_id, t.name, t.slug, r.filename, r.content_type,
				r.size_bytes, r.status, r.malware_scan_status, u.email,
				r.created_at, r.updated_at
			FROM resources r
			INNER JOIN tenants t ON t.id = r.tenant_id
			INNER JOIN users u ON u.id = r.uploaded_by_user_id
			WHERE (
				(@scan_filter = '' AND r.malware_scan_status IN ('infected', 'pending', 'skipped'))
				OR (@scan_filter = 'all')
				OR (r.malware_scan_status = @scan_filter)
			)
			ORDER BY
				CASE r.malware_scan_status
					WHEN 'infected' THEN 0
					WHEN 'pending' THEN 1
					WHEN 'skipped' THEN 2
					ELSE 3
				END ASC,
				r.updated_at DESC
			LIMIT @limit
		`, pgx.StrictNamedArgs{
			"scan_filter": strings.TrimSpace(scanFilter),
			"limit":       limit,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var it model.AdminResourceQueueItem
			if err := rows.Scan(
				&it.ID, &it.TenantID, &it.TenantName, &it.TenantSlug,
				&it.FileName, &it.MimeType, &it.SizeBytes, &it.UploadStatus,
				&it.ScanStatus, &it.UploadedBy, &it.CreatedAt, &it.UpdatedAt,
			); err != nil {
				return err
			}
			items = append(items, it)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list security resources: %w", err)
	}
	return items, nil
}

func (r *AdminRepository) MarkResourceForRescan(
	ctx context.Context,
	adminUserID, resourceID uuid.UUID,
	reason string,
) (uuid.UUID, error) {
	var tenantID uuid.UUID
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		var filename, prevStatus string
		err := tx.QueryRow(ctx, `
			SELECT tenant_id, filename, malware_scan_status
			FROM resources
			WHERE id = @resource_id
			FOR UPDATE
		`, pgx.StrictNamedArgs{"resource_id": resourceID}).Scan(&tenantID, &filename, &prevStatus)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrAdminResourceNotFound
			}
			return err
		}

		if _, err := tx.Exec(ctx, `
			UPDATE resources
			SET malware_scan_status = 'pending', updated_at = NOW()
			WHERE id = @resource_id
		`, pgx.StrictNamedArgs{"resource_id": resourceID}); err != nil {
			return err
		}

		return insertAuditLogTx(ctx, tx, adminUserID, "resource.rescan_triggered", "resource", resourceID.String(), reason, map[string]any{
			"tenant_id":            tenantID.String(),
			"filename":             filename,
			"previous_scan_status": prevStatus,
		})
	})
	if err != nil {
		return uuid.Nil, err
	}
	return tenantID, nil
}

func (r *AdminRepository) ListContactInquiries(
	ctx context.Context,
	adminUserID uuid.UUID,
	statusFilter string,
	limit int,
) ([]model.ContactInquiry, error) {
	items := make([]model.ContactInquiry, 0)
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				id, inquiry_type, name, email, organization, role_title, subject, message,
				status, admin_notes, reviewed_by_user_id, reviewed_at, created_at, updated_at
			FROM contact_inquiries
			WHERE (@status_filter = '' OR status = @status_filter)
			ORDER BY
				CASE status WHEN 'new' THEN 0 WHEN 'contacted' THEN 1 WHEN 'approved' THEN 2 ELSE 3 END ASC,
				created_at DESC
			LIMIT @limit
		`, pgx.StrictNamedArgs{
			"status_filter": strings.TrimSpace(statusFilter),
			"limit":         limit,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var inq model.ContactInquiry
			if err := rows.Scan(
				&inq.ID, &inq.InquiryType, &inq.Name, &inq.Email, &inq.Organization, &inq.RoleTitle,
				&inq.Subject, &inq.Message, &inq.Status, &inq.AdminNotes,
				&inq.ReviewedByUserID, &inq.ReviewedAt, &inq.CreatedAt, &inq.UpdatedAt,
			); err != nil {
				return err
			}
			items = append(items, inq)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list contact inquiries: %w", err)
	}
	return items, nil
}

func (r *AdminRepository) UpdateContactInquiry(
	ctx context.Context,
	adminUserID, inquiryID uuid.UUID,
	status, adminNotes string,
) (model.ContactInquiry, error) {
	var inq model.ContactInquiry
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		var prevStatus string
		err := tx.QueryRow(ctx, `
			SELECT status FROM contact_inquiries WHERE id = @id FOR UPDATE
		`, pgx.StrictNamedArgs{"id": inquiryID}).Scan(&prevStatus)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrAdminInquiryNotFound
			}
			return err
		}

		err = tx.QueryRow(ctx, `
			UPDATE contact_inquiries
			SET status = @status,
			    admin_notes = @admin_notes,
			    reviewed_by_user_id = @actor_user_id,
			    reviewed_at = NOW(),
			    updated_at = NOW()
			WHERE id = @id
			RETURNING id, inquiry_type, name, email, organization, role_title, subject, message,
			          status, admin_notes, reviewed_by_user_id, reviewed_at, created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":            inquiryID,
			"status":        status,
			"admin_notes":   adminNotes,
			"actor_user_id": adminUserID,
		}).Scan(
			&inq.ID, &inq.InquiryType, &inq.Name, &inq.Email, &inq.Organization, &inq.RoleTitle,
			&inq.Subject, &inq.Message, &inq.Status, &inq.AdminNotes,
			&inq.ReviewedByUserID, &inq.ReviewedAt, &inq.CreatedAt, &inq.UpdatedAt,
		)
		if err != nil {
			return err
		}

		return insertAuditLogTx(ctx, tx, adminUserID, "inquiry.updated", "contact_inquiry", inquiryID.String(), adminNotes, map[string]any{
			"previous_status": prevStatus,
			"new_status":      status,
			"sender_email":    inq.Email,
		})
	})
	if err != nil {
		return model.ContactInquiry{}, err
	}
	return inq, nil
}

func (r *AdminRepository) ListAdminAuditLogs(
	ctx context.Context,
	adminUserID uuid.UUID,
	limit int,
) ([]model.AdminAuditLog, error) {
	items := make([]model.AdminAuditLog, 0)
	err := database.RunInPlatformAdminTx(ctx, r.pool, adminUserID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT
				l.id, l.actor_user_id, u.email, u.display_name,
				l.action, l.target_type, l.target_id, l.reason, l.metadata, l.created_at
			FROM admin_audit_logs l
			INNER JOIN users u ON u.id = l.actor_user_id
			ORDER BY l.created_at DESC
			LIMIT @limit
		`, pgx.StrictNamedArgs{"limit": limit})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			var logItem model.AdminAuditLog
			var metaRaw []byte
			if err := rows.Scan(
				&logItem.ID, &logItem.ActorUserID, &logItem.ActorEmail, &logItem.ActorName,
				&logItem.Action, &logItem.TargetType, &logItem.TargetID, &logItem.Reason,
				&metaRaw, &logItem.CreatedAt,
			); err != nil {
				return err
			}
			logItem.Metadata = map[string]any{}
			if len(metaRaw) > 0 {
				_ = json.Unmarshal(metaRaw, &logItem.Metadata)
			}
			items = append(items, logItem)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list admin audit logs: %w", err)
	}
	return items, nil
}

func insertAuditLogTx(
	ctx context.Context,
	tx pgx.Tx,
	actorUserID uuid.UUID,
	action, targetType, targetID, reason string,
	metadata map[string]any,
) error {
	if metadata == nil {
		metadata = map[string]any{}
	}
	metaJSON, err := json.Marshal(metadata)
	if err != nil {
		return fmt.Errorf("repository: marshal audit metadata: %w", err)
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO admin_audit_logs (
			actor_user_id, action, target_type, target_id, reason, metadata
		)
		VALUES (
			@actor_user_id, @action, @target_type, @target_id, @reason, @metadata
		)
	`, pgx.StrictNamedArgs{
		"actor_user_id": actorUserID,
		"action":        action,
		"target_type":   targetType,
		"target_id":     targetID,
		"reason":        strings.TrimSpace(reason),
		"metadata":      metaJSON,
	})
	return err
}
