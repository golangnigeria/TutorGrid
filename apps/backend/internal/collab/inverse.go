package collab

import (
	"encoding/json"

	"github.com/google/uuid"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

// ComputeInverseCommand produces a canonical inverse command from the pre-mutation document state
// so actor-scoped individual undo and teacher global undo execute through the same Go-validated command path.
func ComputeInverseCommand(prevDoc model.WhiteboardDocument, cmd model.WhiteboardCommand) *model.WhiteboardCommand {
	switch cmd.Type {
	case "object.upsert":
		var obj model.WhiteboardObject
		if err := json.Unmarshal(cmd.Payload, &obj); err != nil {
			return nil
		}
		if existing, ok := findPageObject(prevDoc, cmd.PageID, obj.ID); ok {
			raw, err := json.Marshal(existing)
			if err != nil {
				return nil
			}
			return &model.WhiteboardCommand{
				ID:      uuid.NewString(),
				Type:    "object.upsert",
				PageID:  cmd.PageID,
				Payload: raw,
			}
		}
		raw, err := json.Marshal(map[string]any{"object_ids": []string{obj.ID}})
		if err != nil {
			return nil
		}
		return &model.WhiteboardCommand{
			ID:      uuid.NewString(),
			Type:    "object.delete",
			PageID:  cmd.PageID,
			Payload: raw,
		}

	case "object.upsert_many":
		var payload struct {
			Objects []model.WhiteboardObject `json:"objects"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return nil
		}
		restore := make([]model.WhiteboardObject, 0)
		deleteIDs := make([]string, 0)
		for _, o := range payload.Objects {
			if existing, ok := findPageObject(prevDoc, cmd.PageID, o.ID); ok {
				restore = append(restore, existing)
			} else {
				deleteIDs = append(deleteIDs, o.ID)
			}
		}
		if len(restore) > 0 && len(deleteIDs) == 0 {
			raw, err := json.Marshal(map[string]any{"objects": restore})
			if err != nil {
				return nil
			}
			return &model.WhiteboardCommand{
				ID:      uuid.NewString(),
				Type:    "object.upsert_many",
				PageID:  cmd.PageID,
				Payload: raw,
			}
		}
		if len(deleteIDs) > 0 && len(restore) == 0 {
			raw, err := json.Marshal(map[string]any{"object_ids": deleteIDs})
			if err != nil {
				return nil
			}
			return &model.WhiteboardCommand{
				ID:      uuid.NewString(),
				Type:    "object.delete",
				PageID:  cmd.PageID,
				Payload: raw,
			}
		}
		return nil

	case "object.patch":
		var payload struct {
			ObjectIDs []string `json:"object_ids"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return nil
		}
		restore := make([]model.WhiteboardObject, 0, len(payload.ObjectIDs))
		for _, id := range payload.ObjectIDs {
			if existing, ok := findPageObject(prevDoc, cmd.PageID, id); ok {
				restore = append(restore, existing)
			}
		}
		if len(restore) == 0 {
			return nil
		}
		raw, err := json.Marshal(map[string]any{"objects": restore})
		if err != nil {
			return nil
		}
		return &model.WhiteboardCommand{
			ID:      uuid.NewString(),
			Type:    "object.upsert_many",
			PageID:  cmd.PageID,
			Payload: raw,
		}

	case "object.delete":
		var payload struct {
			ObjectIDs []string `json:"object_ids"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return nil
		}
		restore := make([]model.WhiteboardObject, 0, len(payload.ObjectIDs))
		for _, id := range payload.ObjectIDs {
			if existing, ok := findPageObject(prevDoc, cmd.PageID, id); ok {
				restore = append(restore, existing)
			}
		}
		if len(restore) == 0 {
			return nil
		}
		raw, err := json.Marshal(map[string]any{"objects": restore})
		if err != nil {
			return nil
		}
		return &model.WhiteboardCommand{
			ID:      uuid.NewString(),
			Type:    "object.upsert_many",
			PageID:  cmd.PageID,
			Payload: raw,
		}

	case "page.add":
		var p model.WhiteboardPage
		if err := json.Unmarshal(cmd.Payload, &p); err != nil || p.ID == "" {
			return nil
		}
		return &model.WhiteboardCommand{
			ID:      uuid.NewString(),
			Type:    "page.delete",
			PageID:  p.ID,
			Payload: json.RawMessage(`{}`),
		}

	case "page.rename":
		for _, p := range prevDoc.Pages {
			if p.ID == cmd.PageID {
				raw, err := json.Marshal(map[string]any{"name": p.Name})
				if err != nil {
					return nil
				}
				return &model.WhiteboardCommand{
					ID:      uuid.NewString(),
					Type:    "page.rename",
					PageID:  cmd.PageID,
					Payload: raw,
				}
			}
		}
		return nil

	case "page.set_background":
		for _, p := range prevDoc.Pages {
			if p.ID == cmd.PageID {
				raw, err := json.Marshal(p.Background)
				if err != nil {
					return nil
				}
				return &model.WhiteboardCommand{
					ID:      uuid.NewString(),
					Type:    "page.set_background",
					PageID:  cmd.PageID,
					Payload: raw,
				}
			}
		}
		return nil

	case "permission.set_object":
		var payload struct {
			ObjectID string `json:"object_id"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return nil
		}
		if existing, ok := findPageObject(prevDoc, cmd.PageID, payload.ObjectID); ok {
			raw, err := json.Marshal(map[string]any{
				"object_id":   existing.ID,
				"permissions": existing.Permissions,
			})
			if err != nil {
				return nil
			}
			return &model.WhiteboardCommand{
				ID:      uuid.NewString(),
				Type:    "permission.set_object",
				PageID:  cmd.PageID,
				Payload: raw,
			}
		}
		return nil

	default:
		return nil
	}
}
