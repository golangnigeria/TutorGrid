package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/tutorgrid/tutorgrid/internal/model"
)

const (
	MaxWhiteboardTitleLen        = 200
	MaxWhiteboardDescLen         = 4000
	MaxWhiteboardShortMetaLen    = 120
	MaxWhiteboardPageNameLen     = 120
	MaxWhiteboardOrderKeyLen     = 64
	MaxWhiteboardPages           = 50
	MaxWhiteboardObjectsPerPage  = 1000
	MaxWhiteboardObjectsPerBoard = 3000
	MaxWhiteboardGroupsPerPage   = 200
	MaxWhiteboardStrokePoints    = 4000
	MaxWhiteboardTextLen         = 8000
	MaxWhiteboardLabelLen        = 400
	MaxWhiteboardPayloadBytes    = 256 * 1024
	MaxWhiteboardDocumentBytes   = 8 * 1024 * 1024
	MinWhiteboardCanvasDim       = 320.0
	MaxWhiteboardCanvasDim       = 8192.0
	MaxWhiteboardCoordAbs        = 50000.0
	DefaultWhiteboardWidth       = 1600.0
	DefaultWhiteboardHeight      = 1000.0
)

var (
	ErrInvalidWhiteboardInput = errors.New("whiteboard: invalid input")
	ErrWhiteboardForbidden    = errors.New("whiteboard: only the board author or an organization admin can modify this board")
	ErrWhiteboardPublishedDel = errors.New("whiteboard: published boards cannot be permanently deleted; archive instead")
	ErrLinkedLessonInvalid    = errors.New("whiteboard: linked lesson not found in workspace")
	ErrLinkedBoardInvalid     = errors.New("lesson: referenced whiteboard not found in workspace")
)

var (
	allowedBoardThemes = map[string]bool{
		"dark_slate":  true,
		"light_paper": true,
		"chalkboard":  true,
	}
	allowedBoardGrids = map[string]bool{
		"none":       true,
		"dot":        true,
		"square":     true,
		"ruled":      true,
		"coordinate": true,
	}
	allowedBoardTemplates = map[string]bool{
		"blank":            true,
		"math_grid":        true,
		"dot_grid":         true,
		"ruled_lines":      true,
		"coordinate_plane": true,
		"storyboard_4":     true,
	}
	allowedStyleModes = map[string]bool{
		"clean":  true,
		"sketch": true,
	}
	allowedStrokeTools = map[string]bool{
		"pen":         true,
		"highlighter": true,
	}
	allowedShapeKinds = map[string]bool{
		"rectangle":     true,
		"rounded_rect":  true,
		"ellipse":       true,
		"triangle":      true,
		"diamond":       true,
		"star":          true,
		"speech_bubble": true,
	}
	allowedLineKinds = map[string]bool{
		"line":         true,
		"arrow":        true,
		"double_arrow": true,
	}
	allowedTextFonts = map[string]bool{
		"Inter":          true,
		"Fredoka":        true,
		"JetBrains Mono": true,
	}
	allowedTextWeights = map[string]bool{
		"normal":   true,
		"medium":   true,
		"semibold": true,
		"bold":     true,
	}
	allowedTextStyles = map[string]bool{
		"normal": true,
		"italic": true,
	}
	allowedTextAligns = map[string]bool{
		"left":   true,
		"center": true,
		"right":  true,
	}
	safeColorPattern = regexp.MustCompile(`^(#[0-9a-fA-F]{3}|#[0-9a-fA-F]{6}|#[0-9a-fA-F]{8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\)|transparent|none)$`)
)

func isFiniteInRange(v, minV, maxV float64) bool {
	return !math.IsNaN(v) && !math.IsInf(v, 0) && v >= minV && v <= maxV
}

func validateSafeColor(raw, fallback string) (string, error) {
	c := strings.TrimSpace(raw)
	if c == "" {
		return fallback, nil
	}
	if !safeColorPattern.MatchString(c) {
		return "", fmt.Errorf("%w: invalid color value %q", ErrInvalidWhiteboardInput, c)
	}
	return c, nil
}

// DefaultWhiteboardDocument builds a clean starter canonical whiteboard-core document.
func DefaultWhiteboardDocument(theme, template string) model.WhiteboardDocument {
	t := strings.ToLower(strings.TrimSpace(theme))
	if !allowedBoardThemes[t] {
		t = "dark_slate"
	}
	tpl := strings.ToLower(strings.TrimSpace(template))
	if !allowedBoardTemplates[tpl] {
		tpl = "blank"
	}

	grid := "none"
	switch tpl {
	case "math_grid":
		grid = "square"
	case "dot_grid":
		grid = "dot"
	case "ruled_lines":
		grid = "ruled"
	case "coordinate_plane":
		grid = "coordinate"
	}

	return model.WhiteboardDocument{
		SchemaVersion: 1,
		Pages: []model.WhiteboardPage{
			{
				ID:       uuid.New().String(),
				Name:     "Page 1",
				OrderKey: "a0",
				Width:    DefaultWhiteboardWidth,
				Height:   DefaultWhiteboardHeight,
				Background: model.WhiteboardPageBackground{
					Theme:    t,
					Grid:     grid,
					GridSize: 32,
					Template: tpl,
				},
				Groups:  []model.WhiteboardGroup{},
				Objects: []model.WhiteboardObject{},
			},
		},
	}
}

func ValidateAndNormalizeWhiteboardMetadata(
	title, description, subject, gradeBand string,
	density model.DensityMode,
) (normTitle, normDesc, normSubject, normGrade string, normDensity model.DensityMode, err error) {
	normTitle = strings.TrimSpace(title)
	if normTitle == "" || utf8.RuneCountInString(normTitle) > MaxWhiteboardTitleLen {
		return "", "", "", "", "", fmt.Errorf("%w: title is required and must be at most %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardTitleLen)
	}
	normDesc = strings.TrimSpace(description)
	if utf8.RuneCountInString(normDesc) > MaxWhiteboardDescLen {
		return "", "", "", "", "", fmt.Errorf("%w: description exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardDescLen)
	}
	normSubject = strings.TrimSpace(subject)
	normGrade = strings.TrimSpace(gradeBand)
	if utf8.RuneCountInString(normSubject) > MaxWhiteboardShortMetaLen {
		return "", "", "", "", "", fmt.Errorf("%w: subject exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardShortMetaLen)
	}
	if utf8.RuneCountInString(normGrade) > MaxWhiteboardShortMetaLen {
		return "", "", "", "", "", fmt.Errorf("%w: grade_band exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardShortMetaLen)
	}

	if density == "" {
		normDensity = model.DensityMiddle
	} else if !density.Valid() {
		return "", "", "", "", "", fmt.Errorf("%w: unsupported density_mode %q", ErrInvalidWhiteboardInput, density)
	} else {
		normDensity = density
	}
	return normTitle, normDesc, normSubject, normGrade, normDensity, nil
}

// ValidateWhiteboardDocument strictly validates and normalizes TutorGrid's canonical
// whiteboard-core document (bounds, finite transforms, typed object payloads, group integrity).
func ValidateWhiteboardDocument(doc model.WhiteboardDocument) (model.WhiteboardDocument, error) {
	if doc.SchemaVersion <= 0 {
		doc.SchemaVersion = 1
	}
	if doc.SchemaVersion != 1 {
		return model.WhiteboardDocument{}, fmt.Errorf("%w: unsupported schema_version %d", ErrInvalidWhiteboardInput, doc.SchemaVersion)
	}
	if len(doc.Pages) < 1 || len(doc.Pages) > MaxWhiteboardPages {
		return model.WhiteboardDocument{}, fmt.Errorf("%w: whiteboard must contain between 1 and %d pages", ErrInvalidWhiteboardInput, MaxWhiteboardPages)
	}

	pageIDs := make(map[string]struct{}, len(doc.Pages))
	totalObjects := 0
	normPages := make([]model.WhiteboardPage, 0, len(doc.Pages))

	for pIdx, p := range doc.Pages {
		pageID := strings.TrimSpace(p.ID)
		if _, err := uuid.Parse(pageID); err != nil {
			if pageID == "" {
				pageID = uuid.New().String()
			} else {
				return model.WhiteboardDocument{}, fmt.Errorf("%w: page %d has invalid UUID %q", ErrInvalidWhiteboardInput, pIdx+1, p.ID)
			}
		}
		if _, dup := pageIDs[pageID]; dup {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: duplicate page id %s", ErrInvalidWhiteboardInput, pageID)
		}
		pageIDs[pageID] = struct{}{}

		name := strings.TrimSpace(p.Name)
		if name == "" {
			name = fmt.Sprintf("Page %d", pIdx+1)
		}
		if utf8.RuneCountInString(name) > MaxWhiteboardPageNameLen {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page name exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardPageNameLen)
		}

		orderKey := strings.TrimSpace(p.OrderKey)
		if orderKey == "" {
			orderKey = fmt.Sprintf("a%04d", pIdx)
		}
		if len(orderKey) > MaxWhiteboardOrderKeyLen {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page order_key exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardOrderKeyLen)
		}

		w := p.Width
		if w == 0 {
			w = DefaultWhiteboardWidth
		}
		h := p.Height
		if h == 0 {
			h = DefaultWhiteboardHeight
		}
		if !isFiniteInRange(w, MinWhiteboardCanvasDim, MaxWhiteboardCanvasDim) ||
			!isFiniteInRange(h, MinWhiteboardCanvasDim, MaxWhiteboardCanvasDim) {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page dimensions must be between %.0f and %.0f", ErrInvalidWhiteboardInput, MinWhiteboardCanvasDim, MaxWhiteboardCanvasDim)
		}

		bg, err := validatePageBackground(p.Background)
		if err != nil {
			return model.WhiteboardDocument{}, err
		}

		if len(p.Objects) > MaxWhiteboardObjectsPerPage {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page %q exceeds maximum of %d objects", ErrInvalidWhiteboardInput, name, MaxWhiteboardObjectsPerPage)
		}
		totalObjects += len(p.Objects)
		if totalObjects > MaxWhiteboardObjectsPerBoard {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: board exceeds maximum of %d total objects", ErrInvalidWhiteboardInput, MaxWhiteboardObjectsPerBoard)
		}

		if len(p.Groups) > MaxWhiteboardGroupsPerPage {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page %q exceeds maximum of %d groups", ErrInvalidWhiteboardInput, name, MaxWhiteboardGroupsPerPage)
		}

		objIDs := make(map[string]struct{}, len(p.Objects))
		groupIDs := make(map[string]struct{}, len(p.Groups))

		for _, g := range p.Groups {
			gid := strings.TrimSpace(g.ID)
			if _, err := uuid.Parse(gid); err != nil {
				return model.WhiteboardDocument{}, fmt.Errorf("%w: group has invalid UUID %q", ErrInvalidWhiteboardInput, g.ID)
			}
			if _, dup := groupIDs[gid]; dup {
				return model.WhiteboardDocument{}, fmt.Errorf("%w: duplicate group id %s", ErrInvalidWhiteboardInput, gid)
			}
			groupIDs[gid] = struct{}{}
		}

		normObjects := make([]model.WhiteboardObject, 0, len(p.Objects))
		for oIdx, obj := range p.Objects {
			normObj, err := validateWhiteboardObject(obj, oIdx, objIDs, groupIDs)
			if err != nil {
				return model.WhiteboardDocument{}, err
			}
			objIDs[normObj.ID] = struct{}{}
			normObjects = append(normObjects, normObj)
		}

		normGroups := make([]model.WhiteboardGroup, 0, len(p.Groups))
		for gIdx, g := range p.Groups {
			gName := strings.TrimSpace(g.Name)
			if gName == "" {
				gName = fmt.Sprintf("Group %d", gIdx+1)
			}
			if utf8.RuneCountInString(gName) > MaxWhiteboardPageNameLen {
				return model.WhiteboardDocument{}, fmt.Errorf("%w: group name exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardPageNameLen)
			}
			cleanMemberIDs := make([]string, 0, len(g.ObjectIDs))
			seenMembers := make(map[string]struct{}, len(g.ObjectIDs))
			for _, oid := range g.ObjectIDs {
				trimmed := strings.TrimSpace(oid)
				if _, ok := objIDs[trimmed]; !ok {
					continue
				}
				if _, seen := seenMembers[trimmed]; seen {
					continue
				}
				seenMembers[trimmed] = struct{}{}
				cleanMemberIDs = append(cleanMemberIDs, trimmed)
			}
			normGroups = append(normGroups, model.WhiteboardGroup{
				ID:        strings.TrimSpace(g.ID),
				Name:      gName,
				ObjectIDs: cleanMemberIDs,
				Locked:    g.Locked,
			})
		}

		normPages = append(normPages, model.WhiteboardPage{
			ID:         pageID,
			Name:       name,
			OrderKey:   orderKey,
			Width:      w,
			Height:     h,
			Background: bg,
			Groups:     normGroups,
			Objects:    normObjects,
		})
	}

	out := model.WhiteboardDocument{
		SchemaVersion: doc.SchemaVersion,
		Pages:         normPages,
	}

	if encoded, err := json.Marshal(out); err != nil {
		return model.WhiteboardDocument{}, fmt.Errorf("%w: failed to serialize board document: %v", ErrInvalidWhiteboardInput, err)
	} else if len(encoded) > MaxWhiteboardDocumentBytes {
		return model.WhiteboardDocument{}, fmt.Errorf("%w: board document exceeds maximum size of %d bytes", ErrInvalidWhiteboardInput, MaxWhiteboardDocumentBytes)
	}

	return out, nil
}

func validatePageBackground(bg model.WhiteboardPageBackground) (model.WhiteboardPageBackground, error) {
	theme := strings.ToLower(strings.TrimSpace(bg.Theme))
	if theme == "" {
		theme = "dark_slate"
	}
	if !allowedBoardThemes[theme] {
		return model.WhiteboardPageBackground{}, fmt.Errorf("%w: unsupported page theme %q", ErrInvalidWhiteboardInput, theme)
	}

	grid := strings.ToLower(strings.TrimSpace(bg.Grid))
	if grid == "" {
		grid = "none"
	}
	if !allowedBoardGrids[grid] {
		return model.WhiteboardPageBackground{}, fmt.Errorf("%w: unsupported page grid %q", ErrInvalidWhiteboardInput, grid)
	}

	gridSize := bg.GridSize
	if gridSize == 0 {
		gridSize = 32
	}
	if !isFiniteInRange(gridSize, 8, 256) {
		return model.WhiteboardPageBackground{}, fmt.Errorf("%w: grid_size must be between 8 and 256", ErrInvalidWhiteboardInput)
	}

	tpl := strings.ToLower(strings.TrimSpace(bg.Template))
	if tpl == "" {
		tpl = "blank"
	}
	if !allowedBoardTemplates[tpl] {
		return model.WhiteboardPageBackground{}, fmt.Errorf("%w: unsupported page template %q", ErrInvalidWhiteboardInput, tpl)
	}

	canvasMode := strings.ToLower(strings.TrimSpace(bg.CanvasMode))
	if canvasMode == "" {
		canvasMode = "infinite"
	}
	if canvasMode != "infinite" && canvasMode != "frame" {
		return model.WhiteboardPageBackground{}, fmt.Errorf("%w: unsupported canvas_mode %q", ErrInvalidWhiteboardInput, canvasMode)
	}

	return model.WhiteboardPageBackground{
		Theme:      theme,
		Grid:       grid,
		GridSize:   gridSize,
		Template:   tpl,
		CanvasMode: canvasMode,
	}, nil
}

func validateWhiteboardObject(
	obj model.WhiteboardObject,
	idx int,
	existingObjIDs map[string]struct{},
	groupIDs map[string]struct{},
) (model.WhiteboardObject, error) {
	id := strings.TrimSpace(obj.ID)
	if _, err := uuid.Parse(id); err != nil {
		return model.WhiteboardObject{}, fmt.Errorf("%w: object at index %d has invalid UUID %q", ErrInvalidWhiteboardInput, idx, obj.ID)
	}
	if _, dup := existingObjIDs[id]; dup {
		return model.WhiteboardObject{}, fmt.Errorf("%w: duplicate object id %s", ErrInvalidWhiteboardInput, id)
	}

	if !obj.Type.Valid() {
		return model.WhiteboardObject{}, fmt.Errorf("%w: unsupported object type %q", ErrInvalidWhiteboardInput, obj.Type)
	}

	orderKey := strings.TrimSpace(obj.OrderKey)
	if orderKey == "" {
		orderKey = fmt.Sprintf("a%04d", idx)
	}
	if len(orderKey) > MaxWhiteboardOrderKeyLen {
		return model.WhiteboardObject{}, fmt.Errorf("%w: object order_key exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardOrderKeyLen)
	}

	if !isFiniteInRange(obj.X, -MaxWhiteboardCoordAbs, MaxWhiteboardCoordAbs) ||
		!isFiniteInRange(obj.Y, -MaxWhiteboardCoordAbs, MaxWhiteboardCoordAbs) ||
		!isFiniteInRange(obj.Width, 0, MaxWhiteboardCoordAbs) ||
		!isFiniteInRange(obj.Height, 0, MaxWhiteboardCoordAbs) ||
		!isFiniteInRange(obj.Rotation, -36000, 36000) {
		return model.WhiteboardObject{}, fmt.Errorf("%w: object %s has invalid coordinates or dimensions", ErrInvalidWhiteboardInput, id)
	}

	opacity := obj.Opacity
	if opacity == 0 {
		opacity = 1
	}
	if !isFiniteInRange(opacity, 0.05, 1.0) {
		return model.WhiteboardObject{}, fmt.Errorf("%w: object %s opacity must be between 0.05 and 1", ErrInvalidWhiteboardInput, id)
	}

	styleMode := strings.ToLower(strings.TrimSpace(obj.StyleMode))
	if styleMode == "" {
		styleMode = "clean"
	}
	if !allowedStyleModes[styleMode] {
		return model.WhiteboardObject{}, fmt.Errorf("%w: unsupported style_mode %q", ErrInvalidWhiteboardInput, styleMode)
	}

	var groupIDPtr *string
	if obj.GroupID != nil && strings.TrimSpace(*obj.GroupID) != "" {
		gid := strings.TrimSpace(*obj.GroupID)
		if _, ok := groupIDs[gid]; ok {
			groupIDPtr = &gid
		}
	}

	if len(obj.Payload) == 0 || len(obj.Payload) > MaxWhiteboardPayloadBytes {
		return model.WhiteboardObject{}, fmt.Errorf("%w: object %s payload size out of bounds", ErrInvalidWhiteboardInput, id)
	}

	var cleanPayload json.RawMessage
	var err error
	switch obj.Type {
	case model.WhiteboardObjStroke:
		cleanPayload, err = validateStrokePayload(obj.Payload)
	case model.WhiteboardObjShape:
		cleanPayload, err = validateShapePayload(obj.Payload)
	case model.WhiteboardObjLineArrow:
		cleanPayload, err = validateLineArrowPayload(obj.Payload)
	case model.WhiteboardObjText:
		cleanPayload, err = validateTextPayload(obj.Payload)
	case model.WhiteboardObjMathEquation:
		cleanPayload, err = validateWhiteboardMathEquationPayload(obj.Payload)
	case model.WhiteboardObjNumberLine:
		cleanPayload, err = validateNumberLinePayload(obj.Payload)
	case model.WhiteboardObjCoordinatePlane:
		cleanPayload, err = validateCoordinatePlanePayload(obj.Payload)
	case model.WhiteboardObjGeometryTool:
		cleanPayload, err = validateGeometryToolPayload(obj.Payload)
	case model.WhiteboardObjDiagramNode:
		cleanPayload, err = validateDiagramNodePayload(obj.Payload)
	case model.WhiteboardObjChart:
		cleanPayload, err = validateChartPayload(obj.Payload)
	case model.WhiteboardObjEnglishTiles:
		cleanPayload, err = validateEnglishTilesPayload(obj.Payload)
	case model.WhiteboardObjSticker:
		cleanPayload, err = validateStickerPayload(obj.Payload)
	case model.WhiteboardObjResourceObject:
		cleanPayload, err = validateResourceObjectPayload(obj.Payload)
	case model.WhiteboardObjActivityObject:
		cleanPayload, err = validateActivityObjectPayload(obj.Payload)
	default:
		// Future schema-reserved objects (e.g. assessment_ref): ensure valid JSON object.
		var generic map[string]any
		if uErr := json.Unmarshal(obj.Payload, &generic); uErr != nil || generic == nil {
			err = fmt.Errorf("%w: object %s payload must be a valid JSON object", ErrInvalidWhiteboardInput, id)
		} else {
			cleanPayload, err = json.Marshal(generic)
		}
	}
	if err != nil {
		return model.WhiteboardObject{}, err
	}

	var cleanClocks map[string]string
	if len(obj.FieldClocks) > 0 {
		if len(obj.FieldClocks) > 64 {
			return model.WhiteboardObject{}, fmt.Errorf("%w: field_clocks exceeds limit", ErrInvalidWhiteboardInput)
		}
		cleanClocks = make(map[string]string, len(obj.FieldClocks))
		for k, v := range obj.FieldClocks {
			if len(k) > 64 || len(v) > 64 {
				return model.WhiteboardObject{}, fmt.Errorf("%w: invalid field_clocks entry", ErrInvalidWhiteboardInput)
			}
			cleanClocks[k] = v
		}
	}

	return model.WhiteboardObject{
		ID:          id,
		Type:        obj.Type,
		OrderKey:    orderKey,
		X:           obj.X,
		Y:           obj.Y,
		Width:       obj.Width,
		Height:      obj.Height,
		Rotation:    obj.Rotation,
		Opacity:     opacity,
		Locked:      obj.Locked,
		GroupID:     groupIDPtr,
		StyleMode:   styleMode,
		CreatedBy:   strings.TrimSpace(obj.CreatedBy),
		Permissions: obj.Permissions,
		FieldClocks: cleanClocks,
		Payload:     cleanPayload,
	}, nil
}

func validateStrokePayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.StrokePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed stroke payload: %v", ErrInvalidWhiteboardInput, err)
	}
	tool := strings.ToLower(strings.TrimSpace(p.Tool))
	if tool == "" {
		tool = "pen"
	}
	if !allowedStrokeTools[tool] {
		return nil, fmt.Errorf("%w: unsupported stroke tool %q", ErrInvalidWhiteboardInput, tool)
	}
	p.Tool = tool

	color, err := validateSafeColor(p.Color, "#F3F0E8")
	if err != nil {
		return nil, err
	}
	p.Color = color

	if p.Size == 0 {
		p.Size = 4
	}
	if !isFiniteInRange(p.Size, 1, 64) {
		return nil, fmt.Errorf("%w: stroke size must be between 1 and 64", ErrInvalidWhiteboardInput)
	}
	if p.Opacity == 0 {
		p.Opacity = 1
	}
	if !isFiniteInRange(p.Opacity, 0.05, 1.0) {
		return nil, fmt.Errorf("%w: stroke opacity must be between 0.05 and 1", ErrInvalidWhiteboardInput)
	}
	if !isFiniteInRange(p.Smoothing, 0, 1) || !isFiniteInRange(p.Thinning, -1, 1) || !isFiniteInRange(p.Streamline, 0, 1) {
		return nil, fmt.Errorf("%w: stroke dynamics out of range", ErrInvalidWhiteboardInput)
	}

	if len(p.Points) < 1 || len(p.Points) > MaxWhiteboardStrokePoints {
		return nil, fmt.Errorf("%w: stroke must contain between 1 and %d points", ErrInvalidWhiteboardInput, MaxWhiteboardStrokePoints)
	}
	normPts := make([][]float64, len(p.Points))
	for i, pt := range p.Points {
		if len(pt) < 2 || len(pt) > 3 {
			return nil, fmt.Errorf("%w: stroke point %d must have 2 or 3 numbers", ErrInvalidWhiteboardInput, i)
		}
		if !isFiniteInRange(pt[0], -MaxWhiteboardCoordAbs, MaxWhiteboardCoordAbs) ||
			!isFiniteInRange(pt[1], -MaxWhiteboardCoordAbs, MaxWhiteboardCoordAbs) {
			return nil, fmt.Errorf("%w: stroke point %d out of bounds", ErrInvalidWhiteboardInput, i)
		}
		if len(pt) == 3 {
			if !isFiniteInRange(pt[2], 0, 1) {
				return nil, fmt.Errorf("%w: stroke point %d pressure must be between 0 and 1", ErrInvalidWhiteboardInput, i)
			}
			normPts[i] = []float64{pt[0], pt[1], pt[2]}
		} else {
			normPts[i] = []float64{pt[0], pt[1]}
		}
	}
	p.Points = normPts
	return json.Marshal(p)
}

func validateShapePayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.ShapePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed shape payload: %v", ErrInvalidWhiteboardInput, err)
	}
	kind := strings.ToLower(strings.TrimSpace(p.ShapeKind))
	if kind == "" {
		kind = "rectangle"
	}
	if !allowedShapeKinds[kind] {
		return nil, fmt.Errorf("%w: unsupported shape_kind %q", ErrInvalidWhiteboardInput, kind)
	}
	p.ShapeKind = kind

	fill, err := validateSafeColor(p.Fill, "transparent")
	if err != nil {
		return nil, err
	}
	p.Fill = fill

	stroke, err := validateSafeColor(p.Stroke, "#8FAF94")
	if err != nil {
		return nil, err
	}
	p.Stroke = stroke

	if !isFiniteInRange(p.StrokeWidth, 0, 32) {
		return nil, fmt.Errorf("%w: shape stroke_width must be between 0 and 32", ErrInvalidWhiteboardInput)
	}
	if !isFiniteInRange(p.CornerRadius, 0, 200) {
		return nil, fmt.Errorf("%w: shape corner_radius out of range", ErrInvalidWhiteboardInput)
	}
	if len(p.Dash) > 8 {
		return nil, fmt.Errorf("%w: shape dash pattern too long", ErrInvalidWhiteboardInput)
	}
	for _, d := range p.Dash {
		if !isFiniteInRange(d, 0, 128) {
			return nil, fmt.Errorf("%w: shape dash segment out of range", ErrInvalidWhiteboardInput)
		}
	}
	p.Label = strings.TrimSpace(p.Label)
	if utf8.RuneCountInString(p.Label) > MaxWhiteboardLabelLen {
		return nil, fmt.Errorf("%w: shape label exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardLabelLen)
	}
	labelColor, err := validateSafeColor(p.LabelColor, "#F3F0E8")
	if err != nil {
		return nil, err
	}
	p.LabelColor = labelColor
	if p.LabelFontSize == 0 {
		p.LabelFontSize = 18
	}
	if !isFiniteInRange(p.LabelFontSize, 10, 96) {
		return nil, fmt.Errorf("%w: shape label_font_size must be between 10 and 96", ErrInvalidWhiteboardInput)
	}
	if err := normalizeOptionalTypography(&p.FontFamily, &p.FontWeight, &p.FontStyle, &p.TextDecoration, &p.TextAlign); err != nil {
		return nil, err
	}
	return json.Marshal(p)
}

func validateLineArrowPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.LineArrowPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed line_arrow payload: %v", ErrInvalidWhiteboardInput, err)
	}
	kind := strings.ToLower(strings.TrimSpace(p.Kind))
	if kind == "" {
		kind = "arrow"
	}
	if !allowedLineKinds[kind] {
		return nil, fmt.Errorf("%w: unsupported line_arrow kind %q", ErrInvalidWhiteboardInput, kind)
	}
	p.Kind = kind

	if len(p.Points) < 4 || len(p.Points) > 20 || len(p.Points)%2 != 0 {
		return nil, fmt.Errorf("%w: line_arrow points must contain an even number between 4 and 20 coordinates", ErrInvalidWhiteboardInput)
	}
	for _, coord := range p.Points {
		if !isFiniteInRange(coord, -MaxWhiteboardCoordAbs, MaxWhiteboardCoordAbs) {
			return nil, fmt.Errorf("%w: line_arrow coordinate out of bounds", ErrInvalidWhiteboardInput)
		}
	}

	stroke, err := validateSafeColor(p.Stroke, "#D6C29F")
	if err != nil {
		return nil, err
	}
	p.Stroke = stroke

	if p.StrokeWidth == 0 {
		p.StrokeWidth = 3
	}
	if !isFiniteInRange(p.StrokeWidth, 1, 32) {
		return nil, fmt.Errorf("%w: line_arrow stroke_width must be between 1 and 32", ErrInvalidWhiteboardInput)
	}
	if len(p.Dash) > 8 {
		return nil, fmt.Errorf("%w: line_arrow dash pattern too long", ErrInvalidWhiteboardInput)
	}
	for _, d := range p.Dash {
		if !isFiniteInRange(d, 0, 128) {
			return nil, fmt.Errorf("%w: line_arrow dash segment out of range", ErrInvalidWhiteboardInput)
		}
	}
	p.Label = strings.TrimSpace(p.Label)
	if utf8.RuneCountInString(p.Label) > MaxWhiteboardLabelLen {
		return nil, fmt.Errorf("%w: line_arrow label exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardLabelLen)
	}
	p.FromObjectID = strings.TrimSpace(p.FromObjectID)
	if p.FromObjectID != "" {
		if _, err := uuid.Parse(p.FromObjectID); err != nil {
			return nil, fmt.Errorf("%w: line_arrow from_object_id must be a valid UUID", ErrInvalidWhiteboardInput)
		}
	}
	p.ToObjectID = strings.TrimSpace(p.ToObjectID)
	if p.ToObjectID != "" {
		if _, err := uuid.Parse(p.ToObjectID); err != nil {
			return nil, fmt.Errorf("%w: line_arrow to_object_id must be a valid UUID", ErrInvalidWhiteboardInput)
		}
	}
	routing := strings.ToLower(strings.TrimSpace(p.Routing))
	if routing == "" {
		routing = "straight"
	}
	if routing != "straight" && routing != "curved" && routing != "elbow" {
		return nil, fmt.Errorf("%w: unsupported line_arrow routing %q", ErrInvalidWhiteboardInput, routing)
	}
	p.Routing = routing
	for _, portPtr := range []*string{&p.FromPort, &p.ToPort} {
		pt := strings.ToLower(strings.TrimSpace(*portPtr))
		if pt != "" && pt != "auto" && pt != "n" && pt != "e" && pt != "s" && pt != "w" {
			return nil, fmt.Errorf("%w: unsupported connector port %q", ErrInvalidWhiteboardInput, pt)
		}
		*portPtr = pt
	}
	return json.Marshal(p)
}

func validateTextPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.TextPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed text payload: %v", ErrInvalidWhiteboardInput, err)
	}
	if utf8.RuneCountInString(p.Text) > MaxWhiteboardTextLen {
		return nil, fmt.Errorf("%w: text exceeds %d characters", ErrInvalidWhiteboardInput, MaxWhiteboardTextLen)
	}

	font := strings.TrimSpace(p.FontFamily)
	if font == "" {
		font = "Inter"
	}
	if !allowedTextFonts[font] {
		return nil, fmt.Errorf("%w: unsupported font_family %q", ErrInvalidWhiteboardInput, font)
	}
	p.FontFamily = font

	if p.FontSize == 0 {
		p.FontSize = 22
	}
	if !isFiniteInRange(p.FontSize, 10, 144) {
		return nil, fmt.Errorf("%w: font_size must be between 10 and 144", ErrInvalidWhiteboardInput)
	}

	weight := strings.ToLower(strings.TrimSpace(p.FontWeight))
	if weight == "" {
		weight = "normal"
	}
	if !allowedTextWeights[weight] {
		return nil, fmt.Errorf("%w: unsupported font_weight %q", ErrInvalidWhiteboardInput, weight)
	}
	p.FontWeight = weight

	style := strings.ToLower(strings.TrimSpace(p.FontStyle))
	if style == "" {
		style = "normal"
	}
	if !allowedTextStyles[style] {
		return nil, fmt.Errorf("%w: unsupported font_style %q", ErrInvalidWhiteboardInput, style)
	}
	p.FontStyle = style

	deco := strings.ToLower(strings.TrimSpace(p.TextDecoration))
	if deco == "" {
		deco = "none"
	}
	if deco != "none" && deco != "underline" {
		return nil, fmt.Errorf("%w: unsupported text_decoration %q", ErrInvalidWhiteboardInput, deco)
	}
	p.TextDecoration = deco

	align := strings.ToLower(strings.TrimSpace(p.TextAlign))
	if align == "" {
		align = "left"
	}
	if !allowedTextAligns[align] {
		return nil, fmt.Errorf("%w: unsupported text_align %q", ErrInvalidWhiteboardInput, align)
	}
	p.TextAlign = align

	color, err := validateSafeColor(p.Color, "#F3F0E8")
	if err != nil {
		return nil, err
	}
	p.Color = color

	bg, err := validateSafeColor(p.BackgroundColor, "transparent")
	if err != nil {
		return nil, err
	}
	p.BackgroundColor = bg

	if !isFiniteInRange(p.Padding, 0, 64) {
		return nil, fmt.Errorf("%w: text padding must be between 0 and 64", ErrInvalidWhiteboardInput)
	}

	return json.Marshal(p)
}

// CloneWhiteboardDocumentWithFreshIDs deep-copies a canonical WhiteboardDocument with fresh
// UUIDs for every page, group, and object while preserving group memberships.
func CloneWhiteboardDocumentWithFreshIDs(src model.WhiteboardDocument) model.WhiteboardDocument {
	pages := make([]model.WhiteboardPage, 0, len(src.Pages))
	for _, p := range src.Pages {
		groupMap := make(map[string]string, len(p.Groups))
		for _, g := range p.Groups {
			groupMap[g.ID] = uuid.New().String()
		}
		objMap := make(map[string]string, len(p.Objects))
		for _, o := range p.Objects {
			objMap[o.ID] = uuid.New().String()
		}

		clonedObjects := make([]model.WhiteboardObject, 0, len(p.Objects))
		for _, o := range p.Objects {
			var newGroupID *string
			if o.GroupID != nil {
				if mapped, ok := groupMap[*o.GroupID]; ok {
					gid := mapped
					newGroupID = &gid
				}
			}
			var clocks map[string]string
			if len(o.FieldClocks) > 0 {
				clocks = make(map[string]string, len(o.FieldClocks))
				for k, v := range o.FieldClocks {
					clocks[k] = v
				}
			}
			payloadCopy := make(json.RawMessage, len(o.Payload))
			copy(payloadCopy, o.Payload)

			clonedObjects = append(clonedObjects, model.WhiteboardObject{
				ID:          objMap[o.ID],
				Type:        o.Type,
				OrderKey:    o.OrderKey,
				X:           o.X,
				Y:           o.Y,
				Width:       o.Width,
				Height:      o.Height,
				Rotation:    o.Rotation,
				Opacity:     o.Opacity,
				Locked:      o.Locked,
				GroupID:     newGroupID,
				StyleMode:   o.StyleMode,
				CreatedBy:   o.CreatedBy,
				Permissions: o.Permissions,
				FieldClocks: clocks,
				Payload:     payloadCopy,
			})
		}

		clonedGroups := make([]model.WhiteboardGroup, 0, len(p.Groups))
		for _, g := range p.Groups {
			mappedIDs := make([]string, 0, len(g.ObjectIDs))
			for _, oid := range g.ObjectIDs {
				if mapped, ok := objMap[oid]; ok {
					mappedIDs = append(mappedIDs, mapped)
				}
			}
			clonedGroups = append(clonedGroups, model.WhiteboardGroup{
				ID:        groupMap[g.ID],
				Name:      g.Name,
				ObjectIDs: mappedIDs,
				Locked:    g.Locked,
			})
		}

		pages = append(pages, model.WhiteboardPage{
			ID:         uuid.New().String(),
			Name:       p.Name,
			OrderKey:   p.OrderKey,
			Width:      p.Width,
			Height:     p.Height,
			Background: p.Background,
			Groups:     clonedGroups,
			Objects:    clonedObjects,
		})
	}
	return model.WhiteboardDocument{
		SchemaVersion: src.SchemaVersion,
		Pages:         pages,
	}
}

// ApplyWhiteboardCommand applies a canonical renderer-independent command to a WhiteboardDocument
// and validates the resulting document. Shared foundation for Slice 5d Go Collaboration Core.
func ApplyWhiteboardCommand(doc model.WhiteboardDocument, cmd model.WhiteboardCommand) (model.WhiteboardDocument, error) {
	nextBytes, err := json.Marshal(doc)
	if err != nil {
		return model.WhiteboardDocument{}, err
	}
	var next model.WhiteboardDocument
	if err := json.Unmarshal(nextBytes, &next); err != nil {
		return model.WhiteboardDocument{}, err
	}

	switch cmd.Type {
	case "page.add":
		var p model.WhiteboardPage
		if err := json.Unmarshal(cmd.Payload, &p); err != nil {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: invalid page.add payload", ErrInvalidWhiteboardInput)
		}
		next.Pages = append(next.Pages, p)

	case "page.rename":
		var payload struct {
			Name string `json:"name"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: invalid page.rename payload", ErrInvalidWhiteboardInput)
		}
		found := false
		for i := range next.Pages {
			if next.Pages[i].ID == cmd.PageID {
				next.Pages[i].Name = payload.Name
				found = true
				break
			}
		}
		if !found {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page %s not found", ErrInvalidWhiteboardInput, cmd.PageID)
		}

	case "page.delete":
		filtered := make([]model.WhiteboardPage, 0, len(next.Pages))
		for _, p := range next.Pages {
			if p.ID != cmd.PageID {
				filtered = append(filtered, p)
			}
		}
		next.Pages = filtered

	case "page.set_background":
		var bg model.WhiteboardPageBackground
		if err := json.Unmarshal(cmd.Payload, &bg); err != nil {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: invalid page.set_background payload", ErrInvalidWhiteboardInput)
		}
		found := false
		for i := range next.Pages {
			if next.Pages[i].ID == cmd.PageID {
				next.Pages[i].Background = bg
				found = true
				break
			}
		}
		if !found {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page %s not found", ErrInvalidWhiteboardInput, cmd.PageID)
		}

	case "object.upsert":
		var obj model.WhiteboardObject
		if err := json.Unmarshal(cmd.Payload, &obj); err != nil {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: invalid object.upsert payload", ErrInvalidWhiteboardInput)
		}
		foundPage := false
		for i := range next.Pages {
			if next.Pages[i].ID != cmd.PageID {
				continue
			}
			foundPage = true
			replaced := false
			for j := range next.Pages[i].Objects {
				if next.Pages[i].Objects[j].ID == obj.ID {
					next.Pages[i].Objects[j] = obj
					replaced = true
					break
				}
			}
			if !replaced {
				next.Pages[i].Objects = append(next.Pages[i].Objects, obj)
			}
			break
		}
		if !foundPage {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page %s not found", ErrInvalidWhiteboardInput, cmd.PageID)
		}

	case "object.upsert_many":
		var payload struct {
			Objects []model.WhiteboardObject `json:"objects"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: invalid object.upsert_many payload", ErrInvalidWhiteboardInput)
		}
		foundPage := false
		for i := range next.Pages {
			if next.Pages[i].ID != cmd.PageID {
				continue
			}
			foundPage = true
			for _, obj := range payload.Objects {
				replaced := false
				for j := range next.Pages[i].Objects {
					if next.Pages[i].Objects[j].ID == obj.ID {
						next.Pages[i].Objects[j] = obj
						replaced = true
						break
					}
				}
				if !replaced {
					next.Pages[i].Objects = append(next.Pages[i].Objects, obj)
				}
			}
			break
		}
		if !foundPage {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page %s not found", ErrInvalidWhiteboardInput, cmd.PageID)
		}

	case "object.patch":
		var payload struct {
			ObjectIDs []string `json:"object_ids"`
			Patch     struct {
				X         *float64 `json:"x"`
				Y         *float64 `json:"y"`
				Width     *float64 `json:"width"`
				Height    *float64 `json:"height"`
				Rotation  *float64 `json:"rotation"`
				Opacity   *float64 `json:"opacity"`
				Locked    *bool    `json:"locked"`
				StyleMode *string  `json:"style_mode"`
			} `json:"patch"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: invalid object.patch payload", ErrInvalidWhiteboardInput)
		}
		patchSet := make(map[string]struct{}, len(payload.ObjectIDs))
		for _, id := range payload.ObjectIDs {
			patchSet[id] = struct{}{}
		}
		foundPage := false
		for i := range next.Pages {
			if next.Pages[i].ID != cmd.PageID {
				continue
			}
			foundPage = true
			for j := range next.Pages[i].Objects {
				if _, ok := patchSet[next.Pages[i].Objects[j].ID]; !ok {
					continue
				}
				if payload.Patch.X != nil {
					next.Pages[i].Objects[j].X = *payload.Patch.X
				}
				if payload.Patch.Y != nil {
					next.Pages[i].Objects[j].Y = *payload.Patch.Y
				}
				if payload.Patch.Width != nil {
					next.Pages[i].Objects[j].Width = *payload.Patch.Width
				}
				if payload.Patch.Height != nil {
					next.Pages[i].Objects[j].Height = *payload.Patch.Height
				}
				if payload.Patch.Rotation != nil {
					next.Pages[i].Objects[j].Rotation = *payload.Patch.Rotation
				}
				if payload.Patch.Opacity != nil {
					next.Pages[i].Objects[j].Opacity = *payload.Patch.Opacity
				}
				if payload.Patch.Locked != nil {
					next.Pages[i].Objects[j].Locked = *payload.Patch.Locked
				}
				if payload.Patch.StyleMode != nil {
					next.Pages[i].Objects[j].StyleMode = *payload.Patch.StyleMode
				}
			}
			break
		}
		if !foundPage {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: page %s not found", ErrInvalidWhiteboardInput, cmd.PageID)
		}

	case "object.delete":
		var payload struct {
			ObjectIDs []string `json:"object_ids"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: invalid object.delete payload", ErrInvalidWhiteboardInput)
		}
		delSet := make(map[string]struct{}, len(payload.ObjectIDs))
		for _, id := range payload.ObjectIDs {
			delSet[id] = struct{}{}
		}
		for i := range next.Pages {
			if next.Pages[i].ID != cmd.PageID {
				continue
			}
			kept := make([]model.WhiteboardObject, 0, len(next.Pages[i].Objects))
			for _, o := range next.Pages[i].Objects {
				if _, del := delSet[o.ID]; !del {
					kept = append(kept, o)
				}
			}
			next.Pages[i].Objects = kept
			break
		}

	case "permission.set_object":
		var payload struct {
			ObjectID    string                            `json:"object_id"`
			Permissions model.WhiteboardObjectPermissions `json:"permissions"`
		}
		if err := json.Unmarshal(cmd.Payload, &payload); err != nil {
			return model.WhiteboardDocument{}, fmt.Errorf("%w: invalid permission.set_object payload", ErrInvalidWhiteboardInput)
		}
		for i := range next.Pages {
			if next.Pages[i].ID != cmd.PageID {
				continue
			}
			for j := range next.Pages[i].Objects {
				if next.Pages[i].Objects[j].ID == payload.ObjectID {
					next.Pages[i].Objects[j].Permissions = payload.Permissions
					break
				}
			}
			break
		}

	default:
		return model.WhiteboardDocument{}, fmt.Errorf("%w: unsupported whiteboard command %q", ErrInvalidWhiteboardInput, cmd.Type)
	}

	return ValidateWhiteboardDocument(next)
}
