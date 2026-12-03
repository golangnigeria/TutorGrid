package service

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/tutorgrid/tutorgrid/internal/model"
)

const (
	MaxLessonTitleLen      = 200
	MaxLessonDescLen       = 4000
	MaxShortMetaLen        = 120
	MaxMethodologyLen      = 1000
	MaxTeacherPrepNotesLen = 10000
	MaxSubtopicsCount      = 20
	MaxMetaListCount       = 30
	MaxMetaItemLen         = 300
	MaxCurriculumMappings  = 20
	MaxLessonSections      = 60
	MaxLessonBlocks        = 200
	MaxBlockPayloadBytes   = 128 * 1024
	MaxTiptapDepth         = 16
	MaxTiptapNodeCount     = 2000
	MaxSectionTitleLen     = 160
	MaxCaptionLen          = 500
	MaxDurationMinutes     = 1440
	MaxSectionMinutes      = 600
	MaxLatexBytes          = 8 * 1024
	MaxCodeSnippetBytes    = 32 * 1024
	MaxTableColumns        = 12
	MaxTableRows           = 50
	MaxTableCellLen        = 1000
	MaxWorkedExampleSteps  = 20
	MaxWorkedExampleText   = 2000
	MaxStepLatexBytes      = 2 * 1024
	MaxChangeSummaryLen    = 500
)

var allowedCodeLanguages = map[string]bool{
	"plaintext":  true,
	"python":     true,
	"javascript": true,
	"typescript": true,
	"go":         true,
	"java":       true,
	"c":          true,
	"cpp":        true,
	"csharp":     true,
	"sql":        true,
	"html":       true,
	"css":        true,
	"json":       true,
	"bash":       true,
	"rust":       true,
	"ruby":       true,
	"r":          true,
	"matlab":     true,
	"pseudocode": true,
}

var allowedTeacherNoteTypes = map[string]bool{
	"prep":            true,
	"pacing":          true,
	"differentiation": true,
	"answer_key":      true,
}

var (
	ErrInvalidLessonInput      = errors.New("lesson: invalid input")
	ErrLessonOutlineDepth      = errors.New("lesson: outline supports a maximum nesting depth of 2 levels")
	ErrInvalidBlockPayload     = errors.New("lesson: invalid content block payload")
	ErrAttachedResourceInvalid = errors.New("lesson: attached resource not found or not ready in workspace")
)

var allowedTiptapNodes = map[string]bool{
	"doc":            true,
	"paragraph":      true,
	"heading":        true,
	"bulletList":     true,
	"orderedList":    true,
	"listItem":       true,
	"blockquote":     true,
	"hardBreak":      true,
	"horizontalRule": true,
	"text":           true,
}

var allowedTiptapMarks = map[string]bool{
	"bold":      true,
	"italic":    true,
	"underline": true,
	"strike":    true,
	"code":      true,
	"link":      true,
}

type tiptapNode struct {
	Type    string         `json:"type"`
	Text    string         `json:"text,omitempty"`
	Attrs   map[string]any `json:"attrs,omitempty"`
	Marks   []tiptapMark   `json:"marks,omitempty"`
	Content []tiptapNode   `json:"content,omitempty"`
}

type tiptapMark struct {
	Type  string         `json:"type"`
	Attrs map[string]any `json:"attrs,omitempty"`
}

func DefaultEmptyRichTextPayload() json.RawMessage {
	return json.RawMessage(`{"type":"doc","content":[{"type":"paragraph"}]}`)
}

func ValidateAndNormalizeLessonMetadata(
	title, description, subject, gradeBand, ageRange, topic string,
	subtopics []string,
	estimatedDuration *int,
	density model.DensityMode,
	meta model.InstructionalMeta,
) (
	normTitle, normDesc, normSubject, normGrade, normAge, normTopic string,
	normSubtopics []string,
	normDuration *int,
	normDensity model.DensityMode,
	normMeta model.InstructionalMeta,
	err error,
) {
	normTitle = strings.TrimSpace(title)
	if normTitle == "" || utf8.RuneCountInString(normTitle) > MaxLessonTitleLen {
		return "", "", "", "", "", "", nil, nil, "", model.InstructionalMeta{}, fmt.Errorf("%w: title is required and must be at most %d characters", ErrInvalidLessonInput, MaxLessonTitleLen)
	}

	normDesc = strings.TrimSpace(description)
	if utf8.RuneCountInString(normDesc) > MaxLessonDescLen {
		return "", "", "", "", "", "", nil, nil, "", model.InstructionalMeta{}, fmt.Errorf("%w: description exceeds %d characters", ErrInvalidLessonInput, MaxLessonDescLen)
	}

	normSubject = strings.TrimSpace(subject)
	normGrade = strings.TrimSpace(gradeBand)
	normAge = strings.TrimSpace(ageRange)
	normTopic = strings.TrimSpace(topic)
	for label, val := range map[string]string{
		"subject":    normSubject,
		"grade_band": normGrade,
		"age_range":  normAge,
		"topic":      normTopic,
	} {
		if utf8.RuneCountInString(val) > MaxShortMetaLen {
			return "", "", "", "", "", "", nil, nil, "", model.InstructionalMeta{}, fmt.Errorf("%w: %s exceeds %d characters", ErrInvalidLessonInput, label, MaxShortMetaLen)
		}
	}

	normSubtopics, err = normalizeStringList(subtopics, MaxSubtopicsCount, MaxShortMetaLen, "subtopics")
	if err != nil {
		return "", "", "", "", "", "", nil, nil, "", model.InstructionalMeta{}, err
	}

	if estimatedDuration != nil {
		if *estimatedDuration < 0 || *estimatedDuration > MaxDurationMinutes {
			return "", "", "", "", "", "", nil, nil, "", model.InstructionalMeta{}, fmt.Errorf("%w: estimated_duration_minutes must be between 0 and %d", ErrInvalidLessonInput, MaxDurationMinutes)
		}
		v := *estimatedDuration
		normDuration = &v
	}

	if density == "" {
		normDensity = model.DensityMiddle
	} else if !density.Valid() {
		return "", "", "", "", "", "", nil, nil, "", model.InstructionalMeta{}, fmt.Errorf("%w: unsupported density_mode %q", ErrInvalidLessonInput, density)
	} else {
		normDensity = density
	}

	normMeta, err = validateInstructionalMeta(meta)
	if err != nil {
		return "", "", "", "", "", "", nil, nil, "", model.InstructionalMeta{}, err
	}

	return normTitle, normDesc, normSubject, normGrade, normAge, normTopic, normSubtopics, normDuration, normDensity, normMeta, nil
}

func validateInstructionalMeta(meta model.InstructionalMeta) (model.InstructionalMeta, error) {
	objectives, err := normalizeStringList(meta.LearningObjectives, MaxMetaListCount, MaxMetaItemLen, "learning_objectives")
	if err != nil {
		return model.InstructionalMeta{}, err
	}
	outcomes, err := normalizeStringList(meta.ExpectedOutcomes, MaxMetaListCount, MaxMetaItemLen, "expected_outcomes")
	if err != nil {
		return model.InstructionalMeta{}, err
	}
	prereqs, err := normalizeStringList(meta.Prerequisites, MaxMetaListCount, MaxMetaItemLen, "prerequisites")
	if err != nil {
		return model.InstructionalMeta{}, err
	}
	criteria, err := normalizeStringList(meta.AssessmentCriteria, MaxMetaListCount, MaxMetaItemLen, "assessment_criteria")
	if err != nil {
		return model.InstructionalMeta{}, err
	}

	methodology := strings.TrimSpace(meta.TeachingMethodology)
	if utf8.RuneCountInString(methodology) > MaxMethodologyLen {
		return model.InstructionalMeta{}, fmt.Errorf("%w: teaching_methodology exceeds %d characters", ErrInvalidLessonInput, MaxMethodologyLen)
	}

	prepNotes := strings.TrimSpace(meta.TeacherPrepNotes)
	if utf8.RuneCountInString(prepNotes) > MaxTeacherPrepNotesLen {
		return model.InstructionalMeta{}, fmt.Errorf("%w: teacher_prep_notes exceeds %d characters", ErrInvalidLessonInput, MaxTeacherPrepNotesLen)
	}

	if len(meta.CurriculumMappings) > MaxCurriculumMappings {
		return model.InstructionalMeta{}, fmt.Errorf("%w: curriculum_mappings exceeds limit of %d", ErrInvalidLessonInput, MaxCurriculumMappings)
	}
	mappings := make([]model.CurriculumMapping, 0, len(meta.CurriculumMappings))
	for _, cm := range meta.CurriculumMappings {
		fw := strings.TrimSpace(cm.Framework)
		code := strings.TrimSpace(cm.Code)
		label := strings.TrimSpace(cm.Label)
		if fw == "" && code == "" && label == "" {
			continue
		}
		if utf8.RuneCountInString(fw) > MaxShortMetaLen || utf8.RuneCountInString(code) > MaxShortMetaLen || utf8.RuneCountInString(label) > MaxMetaItemLen {
			return model.InstructionalMeta{}, fmt.Errorf("%w: curriculum mapping field exceeds maximum length", ErrInvalidLessonInput)
		}
		mappings = append(mappings, model.CurriculumMapping{
			Framework: fw,
			Code:      code,
			Label:     label,
		})
	}

	return model.InstructionalMeta{
		LearningObjectives:  objectives,
		ExpectedOutcomes:    outcomes,
		Prerequisites:       prereqs,
		TeachingMethodology: methodology,
		AssessmentCriteria:  criteria,
		TeacherPrepNotes:    prepNotes,
		CurriculumMappings:  mappings,
	}, nil
}

func normalizeStringList(items []string, maxCount, maxItemLen int, field string) ([]string, error) {
	if len(items) > maxCount {
		return nil, fmt.Errorf("%w: %s exceeds maximum of %d items", ErrInvalidLessonInput, field, maxCount)
	}
	out := make([]string, 0, len(items))
	for _, raw := range items {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" {
			continue
		}
		if utf8.RuneCountInString(trimmed) > maxItemLen {
			return nil, fmt.Errorf("%w: item in %s exceeds %d characters", ErrInvalidLessonInput, field, maxItemLen)
		}
		out = append(out, trimmed)
	}
	return out, nil
}

// ValidateDraftSectionsAndBlocks validates 2-level outline nesting, stable IDs, bounded counts,
// and each typed content block's payload. It returns normalized sections, normalized blocks,
// and the deduplicated set of attached resource IDs for server-side tenant ownership verification.
func ValidateDraftSectionsAndBlocks(
	sections []model.DraftSectionInput,
	blocks []model.DraftBlockInput,
) ([]model.DraftSectionInput, []model.DraftBlockInput, []uuid.UUID, error) {
	if len(sections) > MaxLessonSections {
		return nil, nil, nil, fmt.Errorf("%w: lesson cannot exceed %d sections", ErrInvalidLessonInput, MaxLessonSections)
	}
	if len(blocks) > MaxLessonBlocks {
		return nil, nil, nil, fmt.Errorf("%w: lesson cannot exceed %d content blocks", ErrInvalidLessonInput, MaxLessonBlocks)
	}

	sectionByID := make(map[uuid.UUID]model.DraftSectionInput, len(sections))
	normSections := make([]model.DraftSectionInput, 0, len(sections))

	for i, s := range sections {
		id := s.ID
		if id == uuid.Nil {
			id = uuid.New()
		}
		if _, dup := sectionByID[id]; dup {
			return nil, nil, nil, fmt.Errorf("%w: duplicate section id %s", ErrInvalidLessonInput, id)
		}
		title := strings.TrimSpace(s.Title)
		if title == "" || utf8.RuneCountInString(title) > MaxSectionTitleLen {
			return nil, nil, nil, fmt.Errorf("%w: section title is required and must be at most %d characters", ErrInvalidLessonInput, MaxSectionTitleLen)
		}
		var stagePtr *model.StageTag
		if s.StageTag != nil && strings.TrimSpace(string(*s.StageTag)) != "" {
			st := model.StageTag(strings.TrimSpace(string(*s.StageTag)))
			if !st.Valid() {
				return nil, nil, nil, fmt.Errorf("%w: invalid section stage_tag %q", ErrInvalidLessonInput, st)
			}
			stagePtr = &st
		}
		var minsPtr *int
		if s.EstimatedMinutes != nil {
			if *s.EstimatedMinutes < 0 || *s.EstimatedMinutes > MaxSectionMinutes {
				return nil, nil, nil, fmt.Errorf("%w: section estimated_minutes must be between 0 and %d", ErrInvalidLessonInput, MaxSectionMinutes)
			}
			v := *s.EstimatedMinutes
			minsPtr = &v
		}
		pos := s.Position
		if pos < 0 {
			pos = i
		}
		var parentPtr *uuid.UUID
		if s.ParentSectionID != nil && *s.ParentSectionID != uuid.Nil {
			pid := *s.ParentSectionID
			parentPtr = &pid
		}

		ns := model.DraftSectionInput{
			ID:               id,
			ParentSectionID:  parentPtr,
			Title:            title,
			StageTag:         stagePtr,
			EstimatedMinutes: minsPtr,
			Position:         pos,
		}
		sectionByID[id] = ns
		normSections = append(normSections, ns)
	}

	// Verify 2-level nesting: parent must exist and parent must itself be a root section.
	for _, s := range normSections {
		if s.ParentSectionID == nil {
			continue
		}
		if *s.ParentSectionID == s.ID {
			return nil, nil, nil, fmt.Errorf("%w: section cannot be its own parent", ErrLessonOutlineDepth)
		}
		parent, ok := sectionByID[*s.ParentSectionID]
		if !ok {
			return nil, nil, nil, fmt.Errorf("%w: parent_section_id %s not found in lesson", ErrInvalidLessonInput, *s.ParentSectionID)
		}
		if parent.ParentSectionID != nil {
			return nil, nil, nil, ErrLessonOutlineDepth
		}
	}

	blockIDs := make(map[uuid.UUID]struct{}, len(blocks))
	attachedSet := make(map[uuid.UUID]struct{})
	attachedIDs := make([]uuid.UUID, 0)
	normBlocks := make([]model.DraftBlockInput, 0, len(blocks))

	for i, b := range blocks {
		id := b.ID
		if id == uuid.Nil {
			id = uuid.New()
		}
		if _, dup := blockIDs[id]; dup {
			return nil, nil, nil, fmt.Errorf("%w: duplicate block id %s", ErrInvalidLessonInput, id)
		}
		blockIDs[id] = struct{}{}

		if _, ok := sectionByID[b.SectionID]; !ok {
			return nil, nil, nil, fmt.Errorf("%w: block %s references unknown section %s", ErrInvalidLessonInput, id, b.SectionID)
		}
		if !b.BlockType.Valid() {
			return nil, nil, nil, fmt.Errorf("%w: unsupported block_type %q", ErrInvalidBlockPayload, b.BlockType)
		}
		if len(b.Payload) == 0 || len(b.Payload) > MaxBlockPayloadBytes {
			return nil, nil, nil, fmt.Errorf("%w: block payload must be between 1 and %d bytes", ErrInvalidBlockPayload, MaxBlockPayloadBytes)
		}

		schemaVer := b.SchemaVersion
		if schemaVer <= 0 {
			schemaVer = 1
		}
		pos := b.Position
		if pos < 0 {
			pos = i
		}

		var cleanPayload json.RawMessage
		var err error
		switch b.BlockType {
		case model.BlockTypeRichText:
			cleanPayload, err = ValidateRichTextPayload(b.Payload)
		case model.BlockTypeResourceAttachment:
			var parsed model.ResourceAttachmentPayload
			parsed, cleanPayload, err = ValidateResourceAttachmentPayload(b.Payload)
			if err == nil {
				if _, seen := attachedSet[parsed.ResourceID]; !seen {
					attachedSet[parsed.ResourceID] = struct{}{}
					attachedIDs = append(attachedIDs, parsed.ResourceID)
				}
			}
		case model.BlockTypeMathEquation:
			cleanPayload, err = ValidateMathEquationPayload(b.Payload)
		case model.BlockTypeCodeSnippet:
			cleanPayload, err = ValidateCodeSnippetPayload(b.Payload)
		case model.BlockTypeTable:
			cleanPayload, err = ValidateTablePayload(b.Payload)
		case model.BlockTypeWorkedExample:
			cleanPayload, err = ValidateWorkedExamplePayload(b.Payload)
		case model.BlockTypeTeacherNote:
			cleanPayload, err = ValidateTeacherNotePayload(b.Payload)
		case model.BlockTypeWhiteboardRef:
			_, cleanPayload, err = ValidateWhiteboardRefPayload(b.Payload)
		case model.BlockTypeActivityRef:
			_, cleanPayload, err = ValidateActivityRefPayload(b.Payload)
		default:
			err = fmt.Errorf("%w: unsupported block_type %q", ErrInvalidBlockPayload, b.BlockType)
		}
		if err != nil {
			return nil, nil, nil, err
		}

		normBlocks = append(normBlocks, model.DraftBlockInput{
			ID:            id,
			SectionID:     b.SectionID,
			BlockType:     b.BlockType,
			SchemaVersion: schemaVer,
			Position:      pos,
			Payload:       cleanPayload,
		})
	}

	return normSections, normBlocks, attachedIDs, nil
}

// ValidateRichTextPayload validates Tiptap/ProseMirror JSON strictly against TutorGrid's
// allowlist of nodes, marks, and safe link URL schemes (https, http, mailto).
func ValidateRichTextPayload(raw json.RawMessage) (json.RawMessage, error) {
	if len(raw) == 0 || len(raw) > MaxBlockPayloadBytes {
		return nil, fmt.Errorf("%w: rich_text payload size out of bounds", ErrInvalidBlockPayload)
	}

	var doc tiptapNode
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&doc); err != nil {
		return nil, fmt.Errorf("%w: malformed rich_text JSON: %v", ErrInvalidBlockPayload, err)
	}
	if doc.Type != "doc" {
		return nil, fmt.Errorf("%w: rich_text root node must have type \"doc\"", ErrInvalidBlockPayload)
	}

	nodeCount := 0
	cleanDoc, err := sanitizeTiptapNode(doc, 0, &nodeCount)
	if err != nil {
		return nil, err
	}

	encoded, err := json.Marshal(cleanDoc)
	if err != nil {
		return nil, fmt.Errorf("%w: failed to serialize rich_text: %v", ErrInvalidBlockPayload, err)
	}
	return json.RawMessage(encoded), nil
}

func sanitizeTiptapNode(n tiptapNode, depth int, count *int) (tiptapNode, error) {
	if depth > MaxTiptapDepth {
		return tiptapNode{}, fmt.Errorf("%w: rich_text exceeds maximum nesting depth", ErrInvalidBlockPayload)
	}
	*count++
	if *count > MaxTiptapNodeCount {
		return tiptapNode{}, fmt.Errorf("%w: rich_text exceeds maximum node count", ErrInvalidBlockPayload)
	}
	if !allowedTiptapNodes[n.Type] {
		return tiptapNode{}, fmt.Errorf("%w: disallowed rich_text node type %q", ErrInvalidBlockPayload, n.Type)
	}
	if n.Type == "doc" && depth > 0 {
		return tiptapNode{}, fmt.Errorf("%w: nested doc nodes are not allowed", ErrInvalidBlockPayload)
	}

	out := tiptapNode{
		Type: n.Type,
	}

	switch n.Type {
	case "text":
		out.Text = n.Text
		if len(n.Content) > 0 {
			return tiptapNode{}, fmt.Errorf("%w: text node cannot have children", ErrInvalidBlockPayload)
		}
		if len(n.Marks) > 0 {
			cleanMarks := make([]tiptapMark, 0, len(n.Marks))
			for _, m := range n.Marks {
				cm, err := sanitizeTiptapMark(m)
				if err != nil {
					return tiptapNode{}, err
				}
				cleanMarks = append(cleanMarks, cm)
			}
			out.Marks = cleanMarks
		}
	case "heading":
		level := 2
		if rawLevel, ok := n.Attrs["level"]; ok {
			if f, ok := rawLevel.(float64); ok && f >= 1 && f <= 4 {
				level = int(f)
			} else {
				return tiptapNode{}, fmt.Errorf("%w: heading level must be between 1 and 4", ErrInvalidBlockPayload)
			}
		}
		out.Attrs = map[string]any{"level": level}
	case "orderedList":
		if rawStart, ok := n.Attrs["start"]; ok {
			if f, ok := rawStart.(float64); ok && f >= 1 && f <= 10000 {
				out.Attrs = map[string]any{"start": int(f)}
			}
		}
	}

	if len(n.Content) > 0 {
		cleanChildren := make([]tiptapNode, 0, len(n.Content))
		for _, child := range n.Content {
			cc, err := sanitizeTiptapNode(child, depth+1, count)
			if err != nil {
				return tiptapNode{}, err
			}
			cleanChildren = append(cleanChildren, cc)
		}
		out.Content = cleanChildren
	}

	return out, nil
}

func sanitizeTiptapMark(m tiptapMark) (tiptapMark, error) {
	if !allowedTiptapMarks[m.Type] {
		return tiptapMark{}, fmt.Errorf("%w: disallowed rich_text mark %q", ErrInvalidBlockPayload, m.Type)
	}
	if m.Type != "link" {
		return tiptapMark{Type: m.Type}, nil
	}

	rawHref, _ := m.Attrs["href"].(string)
	href := strings.TrimSpace(rawHref)
	if href == "" {
		return tiptapMark{}, fmt.Errorf("%w: link mark requires a non-empty href", ErrInvalidBlockPayload)
	}
	parsed, err := url.Parse(href)
	if err != nil {
		return tiptapMark{}, fmt.Errorf("%w: invalid link URL", ErrInvalidBlockPayload)
	}
	scheme := strings.ToLower(strings.TrimSpace(parsed.Scheme))
	if scheme != "https" && scheme != "http" && scheme != "mailto" {
		return tiptapMark{}, fmt.Errorf("%w: disallowed link URL scheme %q", ErrInvalidBlockPayload, scheme)
	}

	return tiptapMark{
		Type: "link",
		Attrs: map[string]any{
			"href":   href,
			"target": "_blank",
			"rel":    "noopener noreferrer nofollow",
		},
	}, nil
}

func ValidateResourceAttachmentPayload(raw json.RawMessage) (model.ResourceAttachmentPayload, json.RawMessage, error) {
	var p model.ResourceAttachmentPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return model.ResourceAttachmentPayload{}, nil, fmt.Errorf("%w: malformed resource_attachment JSON: %v", ErrInvalidBlockPayload, err)
	}
	if p.ResourceID == uuid.Nil {
		return model.ResourceAttachmentPayload{}, nil, fmt.Errorf("%w: resource_id is required", ErrInvalidBlockPayload)
	}
	p.Caption = strings.TrimSpace(p.Caption)
	p.PresentationCue = strings.TrimSpace(p.PresentationCue)
	if utf8.RuneCountInString(p.Caption) > MaxCaptionLen {
		return model.ResourceAttachmentPayload{}, nil, fmt.Errorf("%w: caption exceeds %d characters", ErrInvalidBlockPayload, MaxCaptionLen)
	}
	if utf8.RuneCountInString(p.PresentationCue) > MaxCaptionLen {
		return model.ResourceAttachmentPayload{}, nil, fmt.Errorf("%w: presentation_cue exceeds %d characters", ErrInvalidBlockPayload, MaxCaptionLen)
	}
	encoded, err := json.Marshal(p)
	if err != nil {
		return model.ResourceAttachmentPayload{}, nil, fmt.Errorf("%w: marshal resource_attachment: %v", ErrInvalidBlockPayload, err)
	}
	return p, json.RawMessage(encoded), nil
}

func ValidateMathEquationPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.MathEquationPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed math_equation JSON: %v", ErrInvalidBlockPayload, err)
	}
	p.Latex = strings.TrimSpace(p.Latex)
	if len(p.Latex) > MaxLatexBytes {
		return nil, fmt.Errorf("%w: math_equation latex exceeds %d bytes", ErrInvalidBlockPayload, MaxLatexBytes)
	}
	mode := strings.ToLower(strings.TrimSpace(p.DisplayMode))
	if mode == "" {
		mode = "block"
	}
	if mode != "block" && mode != "inline" {
		return nil, fmt.Errorf("%w: math_equation display_mode must be \"block\" or \"inline\"", ErrInvalidBlockPayload)
	}
	p.DisplayMode = mode
	p.Caption = strings.TrimSpace(p.Caption)
	if utf8.RuneCountInString(p.Caption) > MaxCaptionLen {
		return nil, fmt.Errorf("%w: math_equation caption exceeds %d characters", ErrInvalidBlockPayload, MaxCaptionLen)
	}
	encoded, err := json.Marshal(p)
	if err != nil {
		return nil, fmt.Errorf("%w: marshal math_equation: %v", ErrInvalidBlockPayload, err)
	}
	return json.RawMessage(encoded), nil
}

func ValidateCodeSnippetPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.CodeSnippetPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed code_snippet JSON: %v", ErrInvalidBlockPayload, err)
	}
	lang := strings.ToLower(strings.TrimSpace(p.Language))
	if lang == "" {
		lang = "plaintext"
	}
	if !allowedCodeLanguages[lang] {
		return nil, fmt.Errorf("%w: unsupported code_snippet language %q", ErrInvalidBlockPayload, lang)
	}
	p.Language = lang
	if len(p.Code) > MaxCodeSnippetBytes {
		return nil, fmt.Errorf("%w: code_snippet exceeds %d bytes", ErrInvalidBlockPayload, MaxCodeSnippetBytes)
	}
	p.Filename = strings.TrimSpace(p.Filename)
	if utf8.RuneCountInString(p.Filename) > MaxShortMetaLen {
		return nil, fmt.Errorf("%w: code_snippet filename exceeds %d characters", ErrInvalidBlockPayload, MaxShortMetaLen)
	}
	encoded, err := json.Marshal(p)
	if err != nil {
		return nil, fmt.Errorf("%w: marshal code_snippet: %v", ErrInvalidBlockPayload, err)
	}
	return json.RawMessage(encoded), nil
}

func ValidateTablePayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.TablePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed table JSON: %v", ErrInvalidBlockPayload, err)
	}
	if len(p.Headers) < 1 || len(p.Headers) > MaxTableColumns {
		return nil, fmt.Errorf("%w: table must have between 1 and %d columns", ErrInvalidBlockPayload, MaxTableColumns)
	}
	if len(p.Rows) > MaxTableRows {
		return nil, fmt.Errorf("%w: table cannot exceed %d rows", ErrInvalidBlockPayload, MaxTableRows)
	}
	headers := make([]string, len(p.Headers))
	for i, h := range p.Headers {
		trimmed := strings.TrimSpace(h)
		if utf8.RuneCountInString(trimmed) > MaxTableCellLen {
			return nil, fmt.Errorf("%w: table header exceeds %d characters", ErrInvalidBlockPayload, MaxTableCellLen)
		}
		headers[i] = trimmed
	}
	rows := make([][]string, len(p.Rows))
	for rIdx, row := range p.Rows {
		normRow := make([]string, len(headers))
		for cIdx := 0; cIdx < len(headers); cIdx++ {
			if cIdx < len(row) {
				cell := strings.TrimSpace(row[cIdx])
				if utf8.RuneCountInString(cell) > MaxTableCellLen {
					return nil, fmt.Errorf("%w: table cell exceeds %d characters", ErrInvalidBlockPayload, MaxTableCellLen)
				}
				normRow[cIdx] = cell
			}
		}
		rows[rIdx] = normRow
	}
	p.Headers = headers
	p.Rows = rows
	p.Caption = strings.TrimSpace(p.Caption)
	if utf8.RuneCountInString(p.Caption) > MaxCaptionLen {
		return nil, fmt.Errorf("%w: table caption exceeds %d characters", ErrInvalidBlockPayload, MaxCaptionLen)
	}
	encoded, err := json.Marshal(p)
	if err != nil {
		return nil, fmt.Errorf("%w: marshal table: %v", ErrInvalidBlockPayload, err)
	}
	return json.RawMessage(encoded), nil
}

func ValidateWorkedExamplePayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.WorkedExamplePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed worked_example JSON: %v", ErrInvalidBlockPayload, err)
	}
	p.Prompt = strings.TrimSpace(p.Prompt)
	if utf8.RuneCountInString(p.Prompt) > MaxWorkedExampleText {
		return nil, fmt.Errorf("%w: worked_example prompt exceeds %d characters", ErrInvalidBlockPayload, MaxWorkedExampleText)
	}
	if len(p.Steps) > MaxWorkedExampleSteps {
		return nil, fmt.Errorf("%w: worked_example cannot exceed %d steps", ErrInvalidBlockPayload, MaxWorkedExampleSteps)
	}
	steps := make([]model.WorkedExampleStep, len(p.Steps))
	for i, st := range p.Steps {
		label := strings.TrimSpace(st.Label)
		expl := strings.TrimSpace(st.Explanation)
		latex := strings.TrimSpace(st.Latex)
		if utf8.RuneCountInString(label) > MaxSectionTitleLen {
			return nil, fmt.Errorf("%w: worked_example step label exceeds %d characters", ErrInvalidBlockPayload, MaxSectionTitleLen)
		}
		if utf8.RuneCountInString(expl) > MaxWorkedExampleText {
			return nil, fmt.Errorf("%w: worked_example step explanation exceeds %d characters", ErrInvalidBlockPayload, MaxWorkedExampleText)
		}
		if len(latex) > MaxStepLatexBytes {
			return nil, fmt.Errorf("%w: worked_example step latex exceeds %d bytes", ErrInvalidBlockPayload, MaxStepLatexBytes)
		}
		steps[i] = model.WorkedExampleStep{
			Label:       label,
			Explanation: expl,
			Latex:       latex,
		}
	}
	p.Steps = steps
	p.FinalAnswer = strings.TrimSpace(p.FinalAnswer)
	if utf8.RuneCountInString(p.FinalAnswer) > MaxWorkedExampleText {
		return nil, fmt.Errorf("%w: worked_example final_answer exceeds %d characters", ErrInvalidBlockPayload, MaxWorkedExampleText)
	}
	encoded, err := json.Marshal(p)
	if err != nil {
		return nil, fmt.Errorf("%w: marshal worked_example: %v", ErrInvalidBlockPayload, err)
	}
	return json.RawMessage(encoded), nil
}

func ValidateTeacherNotePayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.TeacherNotePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed teacher_note JSON: %v", ErrInvalidBlockPayload, err)
	}
	nt := strings.ToLower(strings.TrimSpace(p.NoteType))
	if nt == "" {
		nt = "prep"
	}
	if !allowedTeacherNoteTypes[nt] {
		return nil, fmt.Errorf("%w: unsupported teacher_note note_type %q", ErrInvalidBlockPayload, nt)
	}
	p.NoteType = nt
	bodyRaw := p.Body
	if len(bodyRaw) == 0 {
		bodyRaw = DefaultEmptyRichTextPayload()
	}
	cleanBody, err := ValidateRichTextPayload(bodyRaw)
	if err != nil {
		return nil, err
	}
	p.Body = cleanBody
	encoded, err := json.Marshal(p)
	if err != nil {
		return nil, fmt.Errorf("%w: marshal teacher_note: %v", ErrInvalidBlockPayload, err)
	}
	return json.RawMessage(encoded), nil
}

func ValidateWhiteboardRefPayload(raw json.RawMessage) (model.WhiteboardRefPayload, json.RawMessage, error) {
	var p model.WhiteboardRefPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return model.WhiteboardRefPayload{}, nil, fmt.Errorf("%w: malformed whiteboard_ref JSON: %v", ErrInvalidBlockPayload, err)
	}
	if p.BoardID == uuid.Nil {
		return model.WhiteboardRefPayload{}, nil, fmt.Errorf("%w: board_id is required", ErrInvalidBlockPayload)
	}
	p.Title = strings.TrimSpace(p.Title)
	if utf8.RuneCountInString(p.Title) > MaxLessonTitleLen {
		return model.WhiteboardRefPayload{}, nil, fmt.Errorf("%w: whiteboard_ref title exceeds %d characters", ErrInvalidBlockPayload, MaxLessonTitleLen)
	}
	if p.PageCount < 0 || p.PageCount > MaxWhiteboardPages {
		p.PageCount = 0
	}
	p.Caption = strings.TrimSpace(p.Caption)
	p.PresentationCue = strings.TrimSpace(p.PresentationCue)
	if utf8.RuneCountInString(p.Caption) > MaxCaptionLen {
		return model.WhiteboardRefPayload{}, nil, fmt.Errorf("%w: whiteboard_ref caption exceeds %d characters", ErrInvalidBlockPayload, MaxCaptionLen)
	}
	if utf8.RuneCountInString(p.PresentationCue) > MaxCaptionLen {
		return model.WhiteboardRefPayload{}, nil, fmt.Errorf("%w: whiteboard_ref presentation_cue exceeds %d characters", ErrInvalidBlockPayload, MaxCaptionLen)
	}
	encoded, err := json.Marshal(p)
	if err != nil {
		return model.WhiteboardRefPayload{}, nil, fmt.Errorf("%w: marshal whiteboard_ref: %v", ErrInvalidBlockPayload, err)
	}
	return p, json.RawMessage(encoded), nil
}

func ValidateActivityRefPayload(raw json.RawMessage) (model.ActivityRefPayload, json.RawMessage, error) {
	var p model.ActivityRefPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return model.ActivityRefPayload{}, nil, fmt.Errorf("%w: malformed activity_ref JSON: %v", ErrInvalidBlockPayload, err)
	}
	if p.ActivityID == uuid.Nil {
		return model.ActivityRefPayload{}, nil, fmt.Errorf("%w: activity_id is required", ErrInvalidBlockPayload)
	}
	if p.ActivityType != "" && !p.ActivityType.Valid() {
		return model.ActivityRefPayload{}, nil, fmt.Errorf("%w: unsupported activity_type %q", ErrInvalidBlockPayload, p.ActivityType)
	}
	if p.DefaultGameplayMode == "" {
		p.DefaultGameplayMode = model.GameplayMasterySummit
	} else if !p.DefaultGameplayMode.Valid() {
		return model.ActivityRefPayload{}, nil, fmt.Errorf("%w: unsupported default_gameplay_mode %q", ErrInvalidBlockPayload, p.DefaultGameplayMode)
	}
	p.Title = strings.TrimSpace(p.Title)
	if utf8.RuneCountInString(p.Title) > MaxLessonTitleLen {
		return model.ActivityRefPayload{}, nil, fmt.Errorf("%w: activity_ref title exceeds %d characters", ErrInvalidBlockPayload, MaxLessonTitleLen)
	}
	p.Caption = strings.TrimSpace(p.Caption)
	if utf8.RuneCountInString(p.Caption) > MaxCaptionLen {
		return model.ActivityRefPayload{}, nil, fmt.Errorf("%w: activity_ref caption exceeds %d characters", ErrInvalidBlockPayload, MaxCaptionLen)
	}
	encoded, err := json.Marshal(p)
	if err != nil {
		return model.ActivityRefPayload{}, nil, fmt.Errorf("%w: marshal activity_ref: %v", ErrInvalidBlockPayload, err)
	}
	return p, json.RawMessage(encoded), nil
}

func ValidateChangeSummary(summary string) (string, error) {
	trimmed := strings.TrimSpace(summary)
	if utf8.RuneCountInString(trimmed) > MaxChangeSummaryLen {
		return "", fmt.Errorf("%w: change_summary exceeds %d characters", ErrInvalidLessonInput, MaxChangeSummaryLen)
	}
	return trimmed, nil
}
