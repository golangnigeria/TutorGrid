package collab

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

func TestCollabSixModesAndObjectPermissions(t *testing.T) {
	teacher := ActorContext{
		UserID: uuid.MustParse("11111111-1111-1111-1111-111111111111"),
		Role:   model.RoleTeacher,
	}
	learnerA := ActorContext{
		UserID: uuid.MustParse("22222222-2222-2222-2222-222222222222"),
		Role:   model.RoleLearner,
	}
	learnerB := ActorContext{
		UserID: uuid.MustParse("33333333-3333-3333-3333-333333333333"),
		Role:   model.RoleLearner,
	}

	teacherRect := model.WhiteboardObject{
		ID:        "obj-teacher-1",
		Type:      model.WhiteboardObjShape,
		CreatedBy: teacher.UserID.String(),
		Permissions: model.WhiteboardObjectPermissions{
			TeacherOnly: true,
		},
	}
	movableShape := model.WhiteboardObject{
		ID:        "obj-movable-1",
		Type:      model.WhiteboardObjShape,
		CreatedBy: teacher.UserID.String(),
		X:         10,
		Y:         20,
		Permissions: model.WhiteboardObjectPermissions{
			LearnerCanMove:   true,
			LearnerCanEdit:   false,
			LearnerCanDelete: false,
			TeacherOnly:      false,
		},
	}
	learnerStroke := model.WhiteboardObject{
		ID:        "obj-learner-a-1",
		Type:      model.WhiteboardObjStroke,
		CreatedBy: learnerA.UserID.String(),
		Permissions: model.WhiteboardObjectPermissions{
			LearnerCanMove:   true,
			LearnerCanEdit:   true,
			LearnerCanDelete: true,
		},
	}

	doc := model.WhiteboardDocument{
		SchemaVersion: 1,
		Pages: []model.WhiteboardPage{
			{
				ID:      "page-1",
				Name:    "Page 1",
				Objects: []model.WhiteboardObject{teacherRect, movableShape, learnerStroke},
			},
		},
	}

	mainWS := WorkspaceDescriptor{Kind: WorkspaceMain}
	indAWS := WorkspaceDescriptor{Kind: WorkspaceIndividual, OwnerUserID: &learnerA.UserID}
	grpWS := WorkspaceDescriptor{Kind: WorkspaceGroup, MemberUserIDs: []uuid.UUID{learnerA.UserID}}

	newStrokeBytes, _ := json.Marshal(model.WhiteboardObject{
		ID:   "obj-new-stroke",
		Type: model.WhiteboardObjStroke,
	})
	newStrokeCmd := model.WhiteboardCommand{
		ID:      "cmd-1",
		Type:    "object.upsert",
		PageID:  "page-1",
		Payload: newStrokeBytes,
	}

	// 1. teacher_only & learner_view_only block learner commands
	if _, err := AuthorizeWhiteboardCommand(learnerA, ModeTeacherOnly, mainWS, doc, newStrokeCmd); !errors.Is(err, ErrCollabForbidden) {
		t.Fatalf("expected forbidden in teacher_only, got %v", err)
	}
	if _, err := AuthorizeWhiteboardCommand(learnerA, ModeLearnerViewOnly, mainWS, doc, newStrokeCmd); !errors.Is(err, ErrCollabForbidden) {
		t.Fatalf("expected forbidden in learner_view_only, got %v", err)
	}

	// 2. learner_annotate lets learner create own stroke, edit own stroke, blocks editing teacherRect
	normCmd, err := AuthorizeWhiteboardCommand(learnerA, ModeLearnerAnnotate, mainWS, doc, newStrokeCmd)
	if err != nil {
		t.Fatalf("expected learner_annotate stroke create allowed: %v", err)
	}
	var stamped model.WhiteboardObject
	_ = json.Unmarshal(normCmd.Payload, &stamped)
	if stamped.CreatedBy != learnerA.UserID.String() {
		t.Fatalf("expected CreatedBy stamped to learnerA, got %s", stamped.CreatedBy)
	}

	editTeacherBytes, _ := json.Marshal(teacherRect)
	editTeacherCmd := model.WhiteboardCommand{ID: "cmd-2", Type: "object.upsert", PageID: "page-1", Payload: editTeacherBytes}
	if _, err := AuthorizeWhiteboardCommand(learnerA, ModeLearnerAnnotate, mainWS, doc, editTeacherCmd); !errors.Is(err, ErrCollabForbidden) {
		t.Fatalf("expected forbidden modifying teacher object in learner_annotate, got %v", err)
	}

	// 3. selected_objects: move-only patch succeeds, edit payload/opacity or delete rejected
	movePatchCmd := model.WhiteboardCommand{
		ID:      "cmd-3",
		Type:    "object.patch",
		PageID:  "page-1",
		Payload: json.RawMessage(`{"object_ids":["obj-movable-1"],"patch":{"x":120,"y":240}}`),
	}
	if _, err := AuthorizeWhiteboardCommand(learnerA, ModeSelectedObjects, mainWS, doc, movePatchCmd); err != nil {
		t.Fatalf("expected move patch allowed in selected_objects, got %v", err)
	}

	stylePatchCmd := model.WhiteboardCommand{
		ID:      "cmd-4",
		Type:    "object.patch",
		PageID:  "page-1",
		Payload: json.RawMessage(`{"object_ids":["obj-movable-1"],"patch":{"opacity":0.5}}`),
	}
	if _, err := AuthorizeWhiteboardCommand(learnerA, ModeSelectedObjects, mainWS, doc, stylePatchCmd); !errors.Is(err, ErrCollabForbidden) {
		t.Fatalf("expected style patch rejected on move-only object, got %v", err)
	}

	// 4. individual_workspaces: learnerA can edit own individual workspace, learnerB cannot read or write it
	if _, err := AuthorizeWhiteboardCommand(learnerA, ModeIndividualWorkspaces, indAWS, doc, newStrokeCmd); err != nil {
		t.Fatalf("expected learnerA allowed in own individual workspace, got %v", err)
	}
	if _, err := AuthorizeWhiteboardCommand(learnerB, ModeIndividualWorkspaces, indAWS, doc, newStrokeCmd); !errors.Is(err, ErrCollabForbidden) {
		t.Fatalf("expected learnerB blocked from learnerA individual workspace, got %v", err)
	}

	// 5. group_workspaces: member learnerA allowed, non-member learnerB rejected
	if _, err := AuthorizeWhiteboardCommand(learnerA, ModeGroupWorkspaces, grpWS, doc, newStrokeCmd); err != nil {
		t.Fatalf("expected member learnerA allowed in group workspace, got %v", err)
	}
	if _, err := AuthorizeWhiteboardCommand(learnerB, ModeGroupWorkspaces, grpWS, doc, newStrokeCmd); !errors.Is(err, ErrCollabForbidden) {
		t.Fatalf("expected non-member learnerB rejected from group workspace, got %v", err)
	}

	// 6. Teacher always allowed across modes/workspaces
	if _, err := AuthorizeWhiteboardCommand(teacher, ModeTeacherOnly, mainWS, doc, editTeacherCmd); err != nil {
		t.Fatalf("expected teacher always allowed, got %v", err)
	}
}
