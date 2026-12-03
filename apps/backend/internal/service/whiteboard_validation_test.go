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

	t.Run("validates all 8 Slice 5b educational primitives and rejects malformed/unsafe payloads", func(t *testing.T) {
		doc := service.DefaultWhiteboardDocument("dark_slate", "blank")
		nodeA := uuid.New().String()
		nodeB := uuid.New().String()
		doc.Pages[0].Objects = []model.WhiteboardObject{
			{
				ID: uuid.New().String(), Type: model.WhiteboardObjMathEquation, OrderKey: "a0",
				X: 40, Y: 40, Width: 300, Height: 90, Opacity: 1,
				Payload: json.RawMessage(`{"latex":"\\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}","display_mode":"block","font_size":28,"color":"#F3F0E8"}`),
			},
			{
				ID: uuid.New().String(), Type: model.WhiteboardObjNumberLine, OrderKey: "a1",
				X: 40, Y: 160, Width: 520, Height: 120, Opacity: 1,
				Payload: json.RawMessage(`{"min":-5,"max":5,"step":1,"mode":"integers","denominator":4,"show_labels":true,"markers":[{"id":"m1","value":2,"label":"A","color":"#D6C29F"}],"jumps":[{"id":"j1","from":-1,"to":2,"label":"+3","color":"#8FAF94"}]}`),
			},
			{
				ID: uuid.New().String(), Type: model.WhiteboardObjCoordinatePlane, OrderKey: "a2",
				X: 600, Y: 40, Width: 380, Height: 380, Opacity: 1,
				Payload: json.RawMessage(`{"x_min":-6,"x_max":6,"y_min":-6,"y_max":6,"grid_step":1,"show_grid":true,"show_labels":true,"points":[{"id":"p1","x":2,"y":3,"label":"(2,3)","color":"#D6C29F"}],"functions":[{"id":"f1","expression":"2*x + 1","label":"y = 2x + 1","color":"#8FAF94","visible":true}]}`),
			},
			{
				ID: uuid.New().String(), Type: model.WhiteboardObjGeometryTool, OrderKey: "a3",
				X: 40, Y: 320, Width: 320, Height: 220, Opacity: 1,
				Payload: json.RawMessage(`{"tool_kind":"polygon","vertices":[[0.5,0.1],[0.9,0.85],[0.1,0.85]],"show_measurements":true,"accent_color":"#8FAF94","stroke_color":"#F3F0E8"}`),
			},
			{
				ID: nodeA, Type: model.WhiteboardObjDiagramNode, OrderKey: "a4",
				X: 400, Y: 460, Width: 200, Height: 90, Opacity: 1,
				Payload: json.RawMessage(`{"node_kind":"start_end","title":"Hypothesis","subtitle":"Observe pattern","fill":"#181F1A","stroke":"#8FAF94","text_color":"#F3F0E8"}`),
			},
			{
				ID: nodeB, Type: model.WhiteboardObjDiagramNode, OrderKey: "a5",
				X: 700, Y: 460, Width: 200, Height: 90, Opacity: 1,
				Payload: json.RawMessage(`{"node_kind":"process","title":"Experiment","fill":"#181F1A","stroke":"#D6C29F","text_color":"#F3F0E8"}`),
			},
			{
				ID: uuid.New().String(), Type: model.WhiteboardObjLineArrow, OrderKey: "a6",
				X: 600, Y: 500, Width: 100, Height: 24, Opacity: 1,
				Payload: json.RawMessage(`{"kind":"arrow","points":[0,12,100,12],"stroke":"#8FAF94","stroke_width":3,"from_object_id":"` + nodeA + `","to_object_id":"` + nodeB + `"}`),
			},
			{
				ID: uuid.New().String(), Type: model.WhiteboardObjChart, OrderKey: "a7",
				X: 40, Y: 580, Width: 340, Height: 240, Opacity: 1,
				Payload: json.RawMessage(`{"chart_kind":"bar","title":"Plant Growth (cm)","show_values":true,"show_legend":false,"data":[{"label":"Week 1","value":4,"color":"#8FAF94"},{"label":"Week 2","value":9,"color":"#D6C29F"}]}`),
			},
			{
				ID: uuid.New().String(), Type: model.WhiteboardObjEnglishTiles, OrderKey: "a8",
				X: 420, Y: 600, Width: 520, Height: 140, Opacity: 1,
				Payload: json.RawMessage(`{"sentence":"The curious owl reads quickly.","mode":"both","show_pos_colors":true,"speech_rate":0.95,"tiles":[{"id":"t1","text":"curious","pos":"Adjective","syllables":["cu","ri","ous"],"highlighted":true}]}`),
			},
			{
				ID: uuid.New().String(), Type: model.WhiteboardObjSticker, OrderKey: "a9",
				X: 980, Y: 600, Width: 140, Height: 140, Opacity: 1,
				Payload: json.RawMessage(`{"sticker_id":"owl_mentor","label":"Great thinking!","accent_color":"#D6C29F","show_label":true}`),
			},
		}

		norm, err := service.ValidateWhiteboardDocument(doc)
		if err != nil {
			t.Fatalf("expected all 8 Slice 5b primitives to validate cleanly, got error: %v", err)
		}
		if norm.ObjectCount() != 10 {
			t.Fatalf("expected 10 objects, got %d", norm.ObjectCount())
		}

		// Reject unsafe function expression injection
		badExpr := service.DefaultWhiteboardDocument("dark_slate", "blank")
		badExpr.Pages[0].Objects = []model.WhiteboardObject{{
			ID: uuid.New().String(), Type: model.WhiteboardObjCoordinatePlane, OrderKey: "a0",
			X: 0, Y: 0, Width: 300, Height: 300, Opacity: 1,
			Payload: json.RawMessage(`{"x_min":-5,"x_max":5,"y_min":-5,"y_max":5,"grid_step":1,"functions":[{"id":"f1","expression":"alert(1); window.location='evil'","visible":true}]}`),
		}}
		if _, err := service.ValidateWhiteboardDocument(badExpr); err == nil {
			t.Fatal("expected rejection of unsafe coordinate function expression")
		}

		// Reject negative pie chart value
		badPie := service.DefaultWhiteboardDocument("dark_slate", "blank")
		badPie.Pages[0].Objects = []model.WhiteboardObject{{
			ID: uuid.New().String(), Type: model.WhiteboardObjChart, OrderKey: "a0",
			X: 0, Y: 0, Width: 300, Height: 300, Opacity: 1,
			Payload: json.RawMessage(`{"chart_kind":"pie","title":"Bad Pie","data":[{"label":"A","value":-5}]}`),
		}}
		if _, err := service.ValidateWhiteboardDocument(badPie); err == nil {
			t.Fatal("expected rejection of negative pie chart value")
		}

		// Reject disallowed sticker_id
		badSticker := service.DefaultWhiteboardDocument("dark_slate", "blank")
		badSticker.Pages[0].Objects = []model.WhiteboardObject{{
			ID: uuid.New().String(), Type: model.WhiteboardObjSticker, OrderKey: "a0",
			X: 0, Y: 0, Width: 120, Height: 120, Opacity: 1,
			Payload: json.RawMessage(`{"sticker_id":"<script>alert(1)</script>"}`),
		}}
		if _, err := service.ValidateWhiteboardDocument(badSticker); err == nil {
			t.Fatal("expected rejection of unknown sticker_id")
		}
	})
}
