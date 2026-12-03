package service

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/google/uuid"

	"github.com/tutorgrid/tutorgrid/internal/model"
)

func TestValidateRichTextPayloadAllowlistAndXSSPrevention(t *testing.T) {
	validDoc := json.RawMessage(`{
		"type": "doc",
		"content": [
			{"type": "heading", "attrs": {"level": 2}, "content": [{"type": "text", "text": "Fractions"}]},
			{"type": "paragraph", "content": [
				{"type": "text", "text": "Read more at "},
				{"type": "text", "text": "Khan Academy", "marks": [{"type": "link", "attrs": {"href": "https://example.org/fractions"}}]}
			]}
		]
	}`)

	clean, err := ValidateRichTextPayload(validDoc)
	if err != nil {
		t.Fatalf("expected valid Tiptap doc to pass, got error: %v", err)
	}
	if len(clean) == 0 {
		t.Fatal("expected non-empty normalized rich text JSON")
	}

	// Reject javascript: XSS URI inside link mark
	xssLink := json.RawMessage(`{
		"type": "doc",
		"content": [{
			"type": "paragraph",
			"content": [{
				"type": "text",
				"text": "click",
				"marks": [{"type": "link", "attrs": {"href": "javascript:alert(1)"}}]
			}]
		}]
	}`)
	if _, err := ValidateRichTextPayload(xssLink); !errors.Is(err, ErrInvalidBlockPayload) {
		t.Fatalf("expected ErrInvalidBlockPayload for javascript: href, got: %v", err)
	}

	// Reject disallowed raw HTML / script node type
	badNode := json.RawMessage(`{
		"type": "doc",
		"content": [{"type": "script", "content": [{"type": "text", "text": "alert(1)"}]}]
	}`)
	if _, err := ValidateRichTextPayload(badNode); !errors.Is(err, ErrInvalidBlockPayload) {
		t.Fatalf("expected ErrInvalidBlockPayload for disallowed node, got: %v", err)
	}
}

func TestValidateOutlineMaxDepthTwo(t *testing.T) {
	rootID := uuid.New()
	subID := uuid.New()
	grandchildID := uuid.New()

	// Valid 2-level outline
	validSections := []model.DraftSectionInput{
		{ID: rootID, Title: "Introduction", Position: 0},
		{ID: subID, ParentSectionID: &rootID, Title: "Warm-up Question", Position: 0},
	}
	validBlocks := []model.DraftBlockInput{
		{
			ID:        uuid.New(),
			SectionID: subID,
			BlockType: model.BlockTypeRichText,
			Position:  0,
			Payload:   DefaultEmptyRichTextPayload(),
		},
	}
	if _, _, _, err := ValidateDraftSectionsAndBlocks(validSections, validBlocks); err != nil {
		t.Fatalf("expected valid 2-level outline to pass, got: %v", err)
	}

	// Invalid 3-level outline must be rejected
	tooDeep := append(validSections, model.DraftSectionInput{
		ID:              grandchildID,
		ParentSectionID: &subID,
		Title:           "Too Deep",
		Position:        0,
	})
	if _, _, _, err := ValidateDraftSectionsAndBlocks(tooDeep, validBlocks); !errors.Is(err, ErrLessonOutlineDepth) {
		t.Fatalf("expected ErrLessonOutlineDepth for 3-level nesting, got: %v", err)
	}

	// Self-parenting must be rejected
	selfParent := []model.DraftSectionInput{
		{ID: rootID, ParentSectionID: &rootID, Title: "Loop", Position: 0},
	}
	if _, _, _, err := ValidateDraftSectionsAndBlocks(selfParent, nil); !errors.Is(err, ErrLessonOutlineDepth) {
		t.Fatalf("expected ErrLessonOutlineDepth for self-parent, got: %v", err)
	}
}

func TestValidateMetadataAndCurriculumMappings(t *testing.T) {
	dur := 45
	title, _, _, _, _, _, subtopics, normDur, density, meta, err := ValidateAndNormalizeLessonMetadata(
		"  Linear Equations  ",
		"Foundations of slope-intercept form",
		"Mathematics",
		"Grades 6-8",
		"12-14",
		"Algebra",
		[]string{"Slope", "  ", "Y-intercept"},
		&dur,
		model.DensityMiddle,
		model.InstructionalMeta{
			LearningObjectives: []string{"Graph y = mx + b"},
			CurriculumMappings: []model.CurriculumMapping{
				{Framework: "CCSS", Code: "8.EE.B.5", Label: "Graph proportional relationships"},
			},
		},
	)
	if err != nil {
		t.Fatalf("expected valid metadata, got: %v", err)
	}
	if title != "Linear Equations" || len(subtopics) != 2 || *normDur != 45 || density != model.DensityMiddle || len(meta.CurriculumMappings) != 1 {
		t.Fatalf("unexpected normalized metadata: title=%q subtopics=%v dur=%v density=%q mappings=%v", title, subtopics, normDur, density, meta.CurriculumMappings)
	}

	if _, _, _, _, _, _, _, _, _, _, err := ValidateAndNormalizeLessonMetadata(
		"   ", "", "", "", "", "", nil, nil, model.DensityMiddle, model.InstructionalMeta{},
	); !errors.Is(err, ErrInvalidLessonInput) {
		t.Fatalf("expected ErrInvalidLessonInput for blank title, got: %v", err)
	}
}

func TestValidateSTEMAndPedagogicalBlocks(t *testing.T) {
	// Math equation valid & invalid mode
	if _, err := ValidateMathEquationPayload(json.RawMessage(`{"latex":"\\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}","display_mode":"block","caption":"Quadratic formula"}`)); err != nil {
		t.Fatalf("expected valid math_equation, got: %v", err)
	}
	if _, err := ValidateMathEquationPayload(json.RawMessage(`{"latex":"x^2","display_mode":"floating"}`)); !errors.Is(err, ErrInvalidBlockPayload) {
		t.Fatalf("expected ErrInvalidBlockPayload for invalid display_mode, got: %v", err)
	}

	// Code snippet allowlist
	if _, err := ValidateCodeSnippetPayload(json.RawMessage(`{"language":"python","code":"print('hi')","filename":"main.py","show_line_numbers":true}`)); err != nil {
		t.Fatalf("expected valid code_snippet, got: %v", err)
	}
	if _, err := ValidateCodeSnippetPayload(json.RawMessage(`{"language":"vbscript-evil","code":"x"}`)); !errors.Is(err, ErrInvalidBlockPayload) {
		t.Fatalf("expected ErrInvalidBlockPayload for disallowed language, got: %v", err)
	}

	// Table bounds
	if _, err := ValidateTablePayload(json.RawMessage(`{"headers":["Word","Rime"],"rows":[["cat","-at"],["fan","-an"]]}`)); err != nil {
		t.Fatalf("expected valid table, got: %v", err)
	}
	if _, err := ValidateTablePayload(json.RawMessage(`{"headers":[],"rows":[]}`)); !errors.Is(err, ErrInvalidBlockPayload) {
		t.Fatalf("expected ErrInvalidBlockPayload for 0-column table, got: %v", err)
	}

	// Worked example
	if _, err := ValidateWorkedExamplePayload(json.RawMessage(`{"prompt":"Solve 2x + 3 = 11","steps":[{"label":"Subtract 3","explanation":"Isolate 2x","latex":"2x = 8"}],"final_answer":"x = 4"}`)); err != nil {
		t.Fatalf("expected valid worked_example, got: %v", err)
	}

	// Teacher note validates Tiptap body against XSS
	if _, err := ValidateTeacherNotePayload(json.RawMessage(`{"note_type":"answer_key","body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Answer is 4"}]}]}}`)); err != nil {
		t.Fatalf("expected valid teacher_note, got: %v", err)
	}
	if _, err := ValidateTeacherNotePayload(json.RawMessage(`{"note_type":"prep","body":{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"bad","marks":[{"type":"link","attrs":{"href":"javascript:alert(1)"}}]}]}]}}`)); !errors.Is(err, ErrInvalidBlockPayload) {
		t.Fatalf("expected ErrInvalidBlockPayload for XSS inside teacher_note, got: %v", err)
	}
}
