package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/tutorgrid/tutorgrid/internal/database"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

var (
	ErrReusableItemNotFound = errors.New("reusable_library: item not found")
)

type ReusableLibraryRepository struct {
	pool *pgxpool.Pool
}

func NewReusableLibraryRepository(pool *pgxpool.Pool) *ReusableLibraryRepository {
	return &ReusableLibraryRepository{pool: pool}
}

func scanReusableItem(row pgx.Row) (model.ReusableLibraryItem, error) {
	var item model.ReusableLibraryItem
	var typeStr, scopeStr string
	var tags []string
	var payloadRaw []byte

	err := row.Scan(
		&item.ID,
		&item.TenantID,
		&item.CreatedByUserID,
		&typeStr,
		&scopeStr,
		&item.Title,
		&item.Description,
		&item.Subject,
		&item.GradeBand,
		&tags,
		&item.SchemaVersion,
		&payloadRaw,
		&item.CreatedAt,
		&item.UpdatedAt,
	)
	if err != nil {
		return model.ReusableLibraryItem{}, err
	}
	if tags == nil {
		tags = []string{}
	}
	item.ItemType = model.ReusableItemType(typeStr)
	item.Scope = model.ReusableScope(scopeStr)
	item.Tags = tags
	item.Payload = json.RawMessage(payloadRaw)
	return item, nil
}

func (r *ReusableLibraryRepository) CreateItem(
	ctx context.Context,
	tc model.TenantContext,
	item model.ReusableLibraryItem,
) (model.ReusableLibraryItem, error) {
	tags := item.Tags
	if tags == nil {
		tags = []string{}
	}
	schemaVer := item.SchemaVersion
	if schemaVer < 1 {
		schemaVer = 1
	}

	var created model.ReusableLibraryItem
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		created, err = scanReusableItem(tx.QueryRow(ctx, `
			INSERT INTO public.lesson_reusable_items (
				id, tenant_id, created_by_user_id, item_type, scope,
				title, description, subject, grade_band, tags, schema_version, payload
			)
			VALUES (
				@id, @tenant_id, @created_by_user_id, @item_type, @scope,
				@title, @description, @subject, @grade_band, @tags, @schema_version, @payload
			)
			RETURNING id, tenant_id, created_by_user_id, item_type, scope,
			          title, description, subject, grade_band, tags, schema_version, payload,
			          created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":                 item.ID,
			"tenant_id":          tc.TenantID,
			"created_by_user_id": tc.UserID,
			"item_type":          string(item.ItemType),
			"scope":              string(item.Scope),
			"title":              item.Title,
			"description":        item.Description,
			"subject":            item.Subject,
			"grade_band":         item.GradeBand,
			"tags":               tags,
			"schema_version":     schemaVer,
			"payload":            []byte(item.Payload),
		}))
		return err
	})
	if err != nil {
		return model.ReusableLibraryItem{}, fmt.Errorf("repository: create reusable item: %w", err)
	}
	return created, nil
}

func (r *ReusableLibraryRepository) ListItems(
	ctx context.Context,
	tc model.TenantContext,
	filter model.ListReusableItemsFilter,
	isAdmin bool,
) ([]model.ReusableLibraryItem, error) {
	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	itemTypeFilter := strings.TrimSpace(strings.ToLower(filter.ItemType))
	scopeFilter := strings.TrimSpace(strings.ToLower(filter.Scope))
	searchPattern := "%"
	if s := strings.TrimSpace(filter.Search); s != "" {
		searchPattern = "%" + s + "%"
	}

	items := make([]model.ReusableLibraryItem, 0)
	err := database.RunInTenantTx(ctx, r.pool, tc.TenantID, func(ctx context.Context, tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `
			SELECT id, tenant_id, created_by_user_id, item_type, scope,
			       title, description, subject, grade_band, tags, schema_version, payload,
			       created_at, updated_at
			FROM public.lesson_reusable_items
			WHERE (
				scope = 'workspace'
				OR created_by_user_id = @user_id
				OR @is_admin
			)
			  AND (@item_type = '' OR item_type = @item_type)
			  AND (
				@scope = ''
				OR (@scope = 'personal' AND scope = 'personal' AND created_by_user_id = @user_id)
				OR (@scope = 'workspace' AND scope = 'workspace')
			  )
			  AND (
				title ILIKE @search
				OR description ILIKE @search
				OR subject ILIKE @search
			  )
			ORDER BY updated_at DESC, id DESC
			LIMIT @limit OFFSET @offset
		`, pgx.StrictNamedArgs{
			"user_id":   tc.UserID,
			"is_admin":  isAdmin,
			"item_type": itemTypeFilter,
			"scope":     scopeFilter,
			"search":    searchPattern,
			"limit":     limit,
			"offset":    offset,
		})
		if err != nil {
			return err
		}
		defer rows.Close()

		for rows.Next() {
			item, err := scanReusableItem(rows)
			if err != nil {
				return err
			}
			items = append(items, item)
		}
		return rows.Err()
	})
	if err != nil {
		return nil, fmt.Errorf("repository: list reusable items: %w", err)
	}
	return items, nil
}

func (r *ReusableLibraryRepository) GetItem(
	ctx context.Context,
	tenantID, itemID uuid.UUID,
) (model.ReusableLibraryItem, error) {
	var item model.ReusableLibraryItem
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		item, err = scanReusableItem(tx.QueryRow(ctx, `
			SELECT id, tenant_id, created_by_user_id, item_type, scope,
			       title, description, subject, grade_band, tags, schema_version, payload,
			       created_at, updated_at
			FROM public.lesson_reusable_items
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": itemID,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrReusableItemNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.ReusableLibraryItem{}, err
	}
	return item, nil
}

func (r *ReusableLibraryRepository) UpdateItem(
	ctx context.Context,
	tenantID uuid.UUID,
	item model.ReusableLibraryItem,
) (model.ReusableLibraryItem, error) {
	tags := item.Tags
	if tags == nil {
		tags = []string{}
	}
	var updated model.ReusableLibraryItem
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		var err error
		updated, err = scanReusableItem(tx.QueryRow(ctx, `
			UPDATE public.lesson_reusable_items
			SET scope = @scope,
			    title = @title,
			    description = @description,
			    subject = @subject,
			    grade_band = @grade_band,
			    tags = @tags,
			    updated_at = NOW()
			WHERE id = @id
			RETURNING id, tenant_id, created_by_user_id, item_type, scope,
			          title, description, subject, grade_band, tags, schema_version, payload,
			          created_at, updated_at
		`, pgx.StrictNamedArgs{
			"id":          item.ID,
			"scope":       string(item.Scope),
			"title":       item.Title,
			"description": item.Description,
			"subject":     item.Subject,
			"grade_band":  item.GradeBand,
			"tags":        tags,
		}))
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrReusableItemNotFound
			}
			return err
		}
		return nil
	})
	if err != nil {
		return model.ReusableLibraryItem{}, err
	}
	return updated, nil
}

func (r *ReusableLibraryRepository) DeleteItem(
	ctx context.Context,
	tenantID, itemID uuid.UUID,
) (bool, error) {
	var affected int64
	err := database.RunInTenantTx(ctx, r.pool, tenantID, func(ctx context.Context, tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `
			DELETE FROM public.lesson_reusable_items
			WHERE id = @id
		`, pgx.StrictNamedArgs{
			"id": itemID,
		})
		if err != nil {
			return err
		}
		affected = tag.RowsAffected()
		return nil
	})
	if err != nil {
		return false, fmt.Errorf("repository: delete reusable item: %w", err)
	}
	return affected > 0, nil
}
