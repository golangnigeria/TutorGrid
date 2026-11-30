package service_test

import (
	"encoding/json"
	"math"
	"testing"

	"github.com/google/uuid"

	"github.com/tutorgrid/tutorgrid/internal/model"
	"github.com/tutorgrid/tutorgrid/internal/service"
)

func TestValidateWhiteboardDocumentAndBounds(t *testing.T) {
	t.Run("default starter documents normalize cleanly", func(t *testing.T) {
		doc := service.DefaultWhiteboardDocument("chalkboard", "math_grid")
		norm, err := service.ValidateWhiteboardDocument(doc)
		if err != nil {
			t.Fatalf("expected valid default doc, got error: %v", err)
		}
		if len(norm.Pages) != 1 {
			t.Fatalf("expected 1 page, got %d", len(norm.Pages))
		}
		if norm.Pages[0].Background.Theme != "chalkboard" || norm.Pages[0].Background.Grid != "square" {
			t.Fatalf("unexpected background: %+v", norm.Pages[0].Background)
		}
	})

	t.Run("rejects empty pages and NaN coordinates and unsafe colors", func(t *testing.T) {
		if _, err := service.ValidateWhiteboardDocument(model.WhiteboardDocument{SchemaVersion: 1}); err == nil {
			t.Fatal("expected error for zero pages")
		}

		badCoordDoc := service.DefaultWhiteboardDocument("dark_slate", "blank")
		badCoordDoc.Pages[0].Objects = []model.WhiteboardObject{
			{
				ID:       uuid.New().String(),
				Type:     model.WhiteboardObjShape,
				OrderKey: "a0",
				X:        math.NaN(),
				Y:        10,
				Width:    100,
				Height:   80,
				Opacity:  1,
				Payload:  json.RawMessage(`{"shape_kind":"rectangle","fill":"#181F1A","stroke":"#8FAF94","stroke_width":2}`),
			},
		}
		if _, err := service.ValidateWhiteboardDocument(badCoordDoc); err == nil {
			t.Fatal("expected error for NaN coordinate")
		}

		badColorDoc := service.DefaultWhiteboardDocument("dark_slate", "blank")
		badColorDoc.Pages[0].Objects = []model.WhiteboardObject{
			{
				ID:       uuid.New().String(),
				Type:     model.WhiteboardObjShape,
				OrderKey: "a0",
				X:        10,
				Y:        10,
				Width:    100,
				Height:   80,
				Opacity:  1,
				Payload:  json.RawMessage(`{"shape_kind":"rectangle","fill":"url(javascript:alert(1))","stroke":"#8FAF94","stroke_width":2}`),
			},
		}
		if _, err := service.ValidateWhiteboardDocument(badColorDoc); err == nil {
			t.Fatal("expected error for unsafe CSS color")
		}
	})

	t.Run("accepts Slice 5a objects and schema-reserved educational types", func(t *testing.T) {
		doc := service.DefaultWhiteboardDocument("light_paper", "coordinate_plane")
		groupID := uuid.New().String()
		shapeID := uuid.New().String()
		strokeID := uuid.New().String()
		textID := uuid.New().String()
		mathID := uuid.New().String()

		doc.Pages[0].Groups = []model.WhiteboardGroup{
			{ID: groupID, Name: "Diagram Cluster", ObjectIDs: []string{shapeID, textID}},
		}
		doc.Pages[0].Objects = []model.WhiteboardObject{
			{
				ID:        strokeID,
				Type:      model.WhiteboardObjStroke,
				OrderKey:  "a0",
				X:         40,
				Y:         50,
				Width:     120,
				Height:    60,
				Opacity:   1,
				StyleMode: "clean",
				Payload:   json.RawMessage(`{"tool":"pen","color":"#101411","size":4,"opacity":1,"smoothing":0.5,"thinning":0.5,"streamline":0.5,"points":[[0,0,0.5],[40,20,0.7],[120,60,0.4]]}`),
			},
			{
				ID:        shapeID,
				Type:      model.WhiteboardObjShape,
				OrderKey:  "a1",
				X:         200,
				Y:         120,
				Width:     180,
				Height:    110,
				Opacity:   1,
				GroupID:   &groupID,
				StyleMode: "sketch",
				Permissions: model.WhiteboardObjectPermissions{
					LearnerCanMove: true,
				},
				Payload: json.RawMessage(`{"shape_kind":"speech_bubble","fill":"#D6C29F","stroke":"#101411","stroke_width":2,"label":"Compare!"}`),
			},
			{
				ID:       textID,
				Type:     model.WhiteboardObjText,
				OrderKey: "a2",
				X:        420,
				Y:        140,
				Width:    260,
				Height:   80,
				Opacity:  1,
				GroupID:  &groupID,
				Payload:  json.RawMessage(`{"text":"Slope m = rise / run","font_family":"Fredoka","font_size":24,"font_weight":"semibold","text_align":"left","color":"#101411"}`),
			},
			{
				ID:       mathID,
				Type:     model.WhiteboardObjMathEquation,
				OrderKey: "a3",
				X:        420,
				Y:        260,
				Width:    260,
				Height:   80,
				Opacity:  1,
				Payload:  json.RawMessage(`{"latex":"y = mx + b"}`),
			},
		}

		norm, err := service.ValidateWhiteboardDocument(doc)
		if err != nil {
			t.Fatalf("expected valid rich whiteboard document, got error: %v", err)
		}
		if norm.ObjectCount() != 4 {
			t.Fatalf("expected 4 objects, got %d", norm.ObjectCount())
		}

		cloned := service.CloneWhiteboardDocumentWithFreshIDs(norm)
		if cloned.Pages[0].ID == norm.Pages[0].ID {
			t.Fatal("expected cloned page to have fresh UUID")
		}
		if cloned.Pages[0].Objects[0].ID == norm.Pages[0].Objects[0].ID {
			t.Fatal("expected cloned objects to have fresh UUIDs")
		}
		if cloned.Pages[0].Groups[0].ID == norm.Pages[0].Groups[0].ID {
			t.Fatal("expected cloned groups to have fresh UUIDs")
		}
		if cloned.Pages[0].Objects[1].GroupID == nil || *cloned.Pages[0].Objects[1].GroupID != cloned.Pages[0].Groups[0].ID {
			t.Fatal("expected cloned object group_id to stay linked to cloned group")
		}
	})

	t.Run("ApplyWhiteboardCommand applies upsert, permission update, and delete deterministically", func(t *testing.T) {
		doc := service.DefaultWhiteboardDocument("dark_slate", "blank")
		pageID := doc.Pages[0].ID
		objID := uuid.New().String()

		upsertPayload, _ := json.Marshal(model.WhiteboardObject{
			ID:       objID,
			Type:     model.WhiteboardObjLineArrow,
			OrderKey: "a0",
			X:        100,
			Y:        100,
			Width:    200,
			Height:   50,
			Opacity:  1,
			Payload:  json.RawMessage(`{"kind":"arrow","points":[0,0,200,50],"stroke":"#8FAF94","stroke_width":3}`),
		})

		next, err := service.ApplyWhiteboardCommand(doc, model.WhiteboardCommand{
			ID:      uuid.New().String(),
			Type:    "object.upsert",
			PageID:  pageID,
			Payload: upsertPayload,
		})
		if err != nil || len(next.Pages[0].Objects) != 1 {
			t.Fatalf("expected object.upsert to add 1 object, got len=%d err=%v", len(next.Pages[0].Objects), err)
		}

		permPayload, _ := json.Marshal(map[string]any{
			"object_id": objID,
			"permissions": model.WhiteboardObjectPermissions{
				LearnerCanMove: true,
				LearnerCanEdit: true,
			},
		})
		next, err = service.ApplyWhiteboardCommand(next, model.WhiteboardCommand{
			ID:      uuid.New().String(),
			Type:    "permission.set_object",
			PageID:  pageID,
			Payload: permPayload,
		})
		if err != nil || !next.Pages[0].Objects[0].Permissions.LearnerCanMove {
			t.Fatalf("expected permission.set_object to update permissions, got %+v err=%v", next.Pages[0].Objects[0].Permissions, err)
		}

		delPayload, _ := json.Marshal(map[string]any{"object_ids": []string{objID}})
		next, err = service.ApplyWhiteboardCommand(next, model.WhiteboardCommand{
			ID:      uuid.New().String(),
			Type:    "object.delete",
			PageID:  pageID,
			Payload: delPayload,
		})
		if err != nil || len(next.Pages[0].Objects) != 0 {
			t.Fatalf("expected object.delete to remove object, got len=%d err=%v", len(next.Pages[0].Objects), err)
		}
	})

	t.Run("ValidateWhiteboardRefPayload requires non-nil board_id", func(t *testing.T) {
		if _, _, err := service.ValidateWhiteboardRefPayload(json.RawMessage(`{"title":"Missing ID"}`)); err == nil {
			t.Fatal("expected error for missing board_id")
		}
		validID := uuid.New()
		parsed, _, err := service.ValidateWhiteboardRefPayload(json.RawMessage(`{"board_id":"` + validID.String() + `","title":"Geometry Board","page_count":3,"caption":"Warmup"}`))
		if err != nil || parsed.BoardID != validID || parsed.PageCount != 3 {
			t.Fatalf("unexpected whiteboard_ref parse result: %+v err=%v", parsed, err)
		}
	})
}
