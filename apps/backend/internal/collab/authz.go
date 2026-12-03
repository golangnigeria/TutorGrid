package collab

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"

	"github.com/google/uuid"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

var (
	ErrCollabForbidden = errors.New("collaboration permission denied")
	ErrCollabConflict  = errors.New("collaboration state conflict")
	ErrCollabInvalid   = errors.New("invalid collaboration command")
)

type CollaborationMode string

const (
	ModeTeacherOnly          CollaborationMode = "teacher_only"
	ModeLearnerViewOnly      CollaborationMode = "learner_view_only"
	ModeLearnerAnnotate      CollaborationMode = "learner_annotate"
	ModeSelectedObjects      CollaborationMode = "selected_objects"
	ModeIndividualWorkspaces CollaborationMode = "individual_workspaces"
	ModeGroupWorkspaces      CollaborationMode = "group_workspaces"
)

func (m CollaborationMode) Valid() bool {
	switch m {
	case ModeTeacherOnly,
		ModeLearnerViewOnly,
		ModeLearnerAnnotate,
		ModeSelectedObjects,
		ModeIndividualWorkspaces,
		ModeGroupWorkspaces:
		return true
	default:
		return false
	}
}

type WorkspaceKind string

const (
	WorkspaceMain       WorkspaceKind = "main"
	WorkspaceIndividual WorkspaceKind = "individual"
	WorkspaceGroup      WorkspaceKind = "group"
)

func (k WorkspaceKind) Valid() bool {
	switch k {
	case WorkspaceMain, WorkspaceIndividual, WorkspaceGroup:
		return true
	default:
		return false
	}
}

type ActorContext struct {
	UserID      uuid.UUID
	Role        model.Role
	DisplayName string
}

func (a ActorContext) IsTeacherOrAdmin() bool {
	return a.Role == model.RolePlatformAdmin || a.Role == model.RoleOrgAdmin || a.Role == model.RoleTeacher
}

type WorkspaceDescriptor struct {
	Kind          WorkspaceKind
	OwnerUserID   *uuid.UUID
	MemberUserIDs []uuid.UUID
	Locked        bool
}

// AuthorizeWorkspaceRead enforces workspace supervision and isolation rules across all 6 modes.
func AuthorizeWorkspaceRead(actor ActorContext, ws WorkspaceDescriptor) error {
	if actor.IsTeacherOrAdmin() {
		return nil
	}
	switch ws.Kind {
	case WorkspaceMain:
		return nil
	case WorkspaceIndividual:
		if ws.OwnerUserID != nil && *ws.OwnerUserID == actor.UserID {
			return nil
		}
		return fmt.Errorf("%w: learners can only view their own individual workspace", ErrCollabForbidden)
	case WorkspaceGroup:
		if slices.Contains(ws.MemberUserIDs, actor.UserID) {
			return nil
		}
		return fmt.Errorf("%w: learner is not assigned to this group workspace", ErrCollabForbidden)
	default:
		return fmt.Errorf("%w: unsupported workspace kind", ErrCollabForbidden)
	}
}

// AuthorizeWhiteboardCommand enforces Go-authoritative RBAC and object-level rules for persistent commands.
// If authorized for a learner annotation create, it returns a normalized command copy stamped with actor ownership.
func AuthorizeWhiteboardCommand(
	actor ActorContext,
	mode CollaborationMode,
	ws WorkspaceDescriptor,
	doc model.WhiteboardDocument,
	cmd model.WhiteboardCommand,
) (model.WhiteboardCommand, error) {
	if err := AuthorizeWorkspaceRead(actor, ws); err != nil {
		return cmd, err
	}

	if actor.IsTeacherOrAdmin() {
		return cmd, nil
	}

	if ws.Locked {
		return cmd, fmt.Errorf("%w: workspace is locked by teacher", ErrCollabForbidden)
	}

	switch mode {
	case ModeTeacherOnly:
		return cmd, fmt.Errorf("%w: whiteboard is currently in teacher-only mode", ErrCollabForbidden)

	case ModeLearnerViewOnly:
		return cmd, fmt.Errorf("%w: whiteboard is currently view-only for learners", ErrCollabForbidden)

	case ModeIndividualWorkspaces:
		if ws.Kind != WorkspaceIndividual || ws.OwnerUserID == nil || *ws.OwnerUserID != actor.UserID {
			return cmd, fmt.Errorf("%w: learners can only edit their own individual workspace in this mode", ErrCollabForbidden)
		}
		if cmd.Type == "permission.set_object" {
			return cmd, fmt.Errorf("%w: only teachers can change object permissions", ErrCollabForbidden)
		}
		return cmd, nil

	case ModeGroupWorkspaces:
		if ws.Kind != WorkspaceGroup || !slices.Contains(ws.MemberUserIDs, actor.UserID) {
			return cmd, fmt.Errorf("%w: learners can only edit their assigned group workspace", ErrCollabForbidden)
		}
		if cmd.Type == "permission.set_object" {
			return cmd, fmt.Errorf("%w: only teachers can change object permissions", ErrCollabForbidden)
		}
		return cmd, nil

	case ModeLearnerAnnotate:
		if ws.Kind != WorkspaceMain {
			return cmd, fmt.Errorf("%w: annotation mode targets the shared main workspace", ErrCollabForbidden)
		}
		return authorizeLearnerAnnotate(actor, doc, cmd)

	case ModeSelectedObjects:
		if ws.Kind != WorkspaceMain {
			return cmd, fmt.Errorf("%w: selected-objects mode targets the shared main workspace", ErrCollabForbidden)
		}
		return authorizeSelectedObjects(actor, doc, cmd)

	default:
		return cmd, fmt.Errorf("%w: unsupported collaboration mode", ErrCollabForbidden)
	}
}

func isAnnotationAllowedType(t model.WhiteboardObjectType) bool {
	switch t {
	case model.WhiteboardObjStroke,
		model.WhiteboardObjShape,
		model.WhiteboardObjLineArrow,
		model.WhiteboardObjText,
		model.WhiteboardObjSticker:
		return true
	default:
		return false
	}
}

func findPageObject(doc model.WhiteboardDocument, pageID, objectID string) (model.WhiteboardObject, bool) {
	for _, p := range doc.Pages {
		if p.ID != pageID {
			continue
		}
		for _, o := range p.Objects {
			if o.ID == objectID {
				return o, true
			}
		}
	}
	return model.WhiteboardObject{}, false
}

func authorizeLearnerAnnotate(actor ActorContext, doc model.WhiteboardDocument, cmd model.WhiteboardCommand) (model.WhiteboardCommand, error) {
	actorID := actor.UserID.String()
	switch cmd.Type {
	case "object.upsert":
		var obj model.WhiteboardObject
		if err := json.Unmarshal(cmd.Payload, &obj); err != nil {
			return cmd, fmt.Errorf("%w: invalid object.upsert payload", ErrCollabInvalid)
		}
		if existing, exists := findPageObject(doc, cmd.PageID, obj.ID); exists {
			if existing.CreatedBy != actorID || existing.Locked || existing.Permissions.TeacherOnly {
				return cmd, fmt.Errorf("%w: learners can only modify their own unlocked annotations", ErrCollabForbidden)
			}
			obj.CreatedBy = actorID
			obj.Permissions.TeacherOnly = false
		} else {
			if !isAnnotationAllowedType(obj.Type) {
				return cmd, fmt.Errorf("%w: object type %q is not allowed in learner annotation mode", ErrCollabForbidden, obj.Type)
			}
			obj.CreatedBy = actorID
			obj.Locked = false
			obj.Permissions = model.WhiteboardObjectPermissions{
				LearnerCanMove:   true,
				LearnerCanEdit:   true,
				LearnerCanDelete: true,
				TeacherOnly:      false,
			}
		}
		normalized, err := json.Marshal(obj)
		if err != nil {
			return cmd, err
		}
		cmd.Payload = normalized
		return cmd, nil

	case "object.patch":
		var payload struct {
			ObjectIDs []string        `json:"object_ids"`
			Patch     json.RawMessage `json:"patch"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return cmd, fmt.Errorf("%w: invalid object.patch payload", ErrCollabInvalid)
		}
		for _, id := range payload.ObjectIDs {
			existing, exists := findPageObject(doc, cmd.PageID, id)
			if !exists || existing.CreatedBy != actorID || existing.Locked || existing.Permissions.TeacherOnly {
				return cmd, fmt.Errorf("%w: learners can only patch their own unlocked annotations", ErrCollabForbidden)
			}
		}
		return cmd, nil

	case "object.delete":
		var payload struct {
			ObjectIDs []string `json:"object_ids"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return cmd, fmt.Errorf("%w: invalid object.delete payload", ErrCollabInvalid)
		}
		for _, id := range payload.ObjectIDs {
			existing, exists := findPageObject(doc, cmd.PageID, id)
			if !exists || existing.CreatedBy != actorID || existing.Locked || existing.Permissions.TeacherOnly {
				return cmd, fmt.Errorf("%w: learners can only delete their own unlocked annotations", ErrCollabForbidden)
			}
		}
		return cmd, nil

	default:
		return cmd, fmt.Errorf("%w: command %q is not allowed in learner annotation mode", ErrCollabForbidden, cmd.Type)
	}
}

func authorizeSelectedObjects(_ ActorContext, doc model.WhiteboardDocument, cmd model.WhiteboardCommand) (model.WhiteboardCommand, error) {
	switch cmd.Type {
	case "object.upsert":
		var obj model.WhiteboardObject
		if err := json.Unmarshal(cmd.Payload, &obj); err != nil {
			return cmd, fmt.Errorf("%w: invalid object.upsert payload", ErrCollabInvalid)
		}
		existing, exists := findPageObject(doc, cmd.PageID, obj.ID)
		if !exists {
			return cmd, fmt.Errorf("%w: cannot create new objects in selected-objects mode", ErrCollabForbidden)
		}
		if existing.Locked || existing.Permissions.TeacherOnly {
			return cmd, fmt.Errorf("%w: object is teacher-locked", ErrCollabForbidden)
		}
		if !existing.Permissions.LearnerCanEdit && !existing.Permissions.LearnerCanMove {
			return cmd, fmt.Errorf("%w: object is not permitted for learner interaction", ErrCollabForbidden)
		}
		// Preserve server-authoritative permissions & ownership
		obj.Permissions = existing.Permissions
		obj.Locked = existing.Locked
		obj.CreatedBy = existing.CreatedBy
		if !existing.Permissions.LearnerCanEdit {
			// Move-only permission: keep original payload, type, style_mode, opacity
			obj.Payload = existing.Payload
			obj.Type = existing.Type
			obj.StyleMode = existing.StyleMode
			obj.Opacity = existing.Opacity
		}
		normalized, err := json.Marshal(obj)
		if err != nil {
			return cmd, err
		}
		cmd.Payload = normalized
		return cmd, nil

	case "object.patch":
		var payload struct {
			ObjectIDs []string           `json:"object_ids"`
			Patch     map[string]any     `json:"patch"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return cmd, fmt.Errorf("%w: invalid object.patch payload", ErrCollabInvalid)
		}
		touchesEditFields := false
		for k := range payload.Patch {
			if k != "x" && k != "y" && k != "width" && k != "height" && k != "rotation" {
				touchesEditFields = true
				break
			}
		}
		for _, id := range payload.ObjectIDs {
			existing, exists := findPageObject(doc, cmd.PageID, id)
			if !exists || existing.Locked || existing.Permissions.TeacherOnly {
				return cmd, fmt.Errorf("%w: object is teacher-locked", ErrCollabForbidden)
			}
			if touchesEditFields && !existing.Permissions.LearnerCanEdit {
				return cmd, fmt.Errorf("%w: object is move-only for learners", ErrCollabForbidden)
			}
			if !existing.Permissions.LearnerCanMove && !existing.Permissions.LearnerCanEdit {
				return cmd, fmt.Errorf("%w: object is not permitted for learner interaction", ErrCollabForbidden)
			}
		}
		return cmd, nil

	case "object.delete":
		var payload struct {
			ObjectIDs []string `json:"object_ids"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return cmd, fmt.Errorf("%w: invalid object.delete payload", ErrCollabInvalid)
		}
		for _, id := range payload.ObjectIDs {
			existing, exists := findPageObject(doc, cmd.PageID, id)
			if !exists || existing.Locked || existing.Permissions.TeacherOnly || !existing.Permissions.LearnerCanDelete {
				return cmd, fmt.Errorf("%w: object cannot be deleted by learners", ErrCollabForbidden)
			}
		}
		return cmd, nil

	default:
		return cmd, fmt.Errorf("%w: command %q is not allowed in selected-objects mode", ErrCollabForbidden, cmd.Type)
	}
}
