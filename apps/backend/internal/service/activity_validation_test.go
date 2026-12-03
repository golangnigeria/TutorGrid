package service

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/tutorgrid/tutorgrid/internal/model"
)

func TestActivityValidationGradingAndRedaction(t *testing.T) {
	t.Run("quick_quiz validates, redacts answer keys, and grades deterministically", func(t *testing.T) {
		raw := json.RawMessage(`{
			"instructions": "Solve each equation.",
			"allow_retry": true,
			"show_immediate_feedback": true,
			"questions": [
				{
					"id": "q1",
					"prompt": "What is 2x = 10?",
					"options": [{"id": "a", "label": "4"}, {"id": "b", "label": "5"}],
					"correct_option_id": "b",
					"explanation": "10 / 2 = 5",
					"points": 15
				}
			]
		}`)

		clean, err := ValidateActivityConfig(model.ActivityTypeQuickQuiz, raw)
		if err != nil {
			t.Fatalf("expected valid quick_quiz config, got %v", err)
		}

		// Redaction must strip correct_option_id and explanation for learners while active
		redacted, err := RedactActivityConfigForLearner(model.ActivityTypeQuickQuiz, clean, false)
		if err != nil {
			t.Fatalf("redact quick_quiz: %v", err)
		}
		if strings.Contains(string(redacted), "correct_option_id") || strings.Contains(string(redacted), "10 / 2 = 5") {
			t.Fatalf("learner view leaked answer key or explanation: %s", string(redacted))
		}

		// Grading checks authoritative answers
		_, score, maxScore, ok, err := GradeActivitySubmission(
			model.ActivityTypeQuickQuiz,
			clean,
			json.RawMessage(`{"answers":{"q1":"b"}}`),
		)
		if err != nil {
			t.Fatalf("grade quick_quiz: %v", err)
		}
		if score != 15 || maxScore != 15 || !ok {
			t.Fatalf("expected 15/15 correct, got %d/%d ok=%v", score, maxScore, ok)
		}
	})

	t.Run("sort_match validates, redacts target categories, and grades placements", func(t *testing.T) {
		raw := json.RawMessage(`{
			"instructions": "Sort into Primaries vs Secondaries",
			"mode": "categorize",
			"allow_retry": true,
			"points_per_item": 10,
			"categories": [
				{"id": "c1", "label": "Linear", "color": "#8FAF94"},
				{"id": "c2", "label": "Quadratic", "color": "#D6C29F"}
			],
			"items": [
				{"id": "i1", "label": "y = 2x + 1", "target_category_id": "c1"},
				{"id": "i2", "label": "y = x^2 - 4", "target_category_id": "c2"}
			]
		}`)

		clean, err := ValidateActivityConfig(model.ActivityTypeSortMatch, raw)
		if err != nil {
			t.Fatalf("expected valid sort_match config, got %v", err)
		}

		redacted, err := RedactActivityConfigForLearner(model.ActivityTypeSortMatch, clean, false)
		if err != nil {
			t.Fatalf("redact sort_match: %v", err)
		}
		if strings.Contains(string(redacted), "target_category_id") {
			t.Fatalf("learner view leaked target_category_id: %s", string(redacted))
		}

		// Partial score check
		_, score, maxScore, isCorrect, err := GradeActivitySubmission(
			model.ActivityTypeSortMatch,
			clean,
			json.RawMessage(`{"placements":{"i1":"c1","i2":"c1"}}`),
		)
		if err != nil {
			t.Fatalf("grade sort_match: %v", err)
		}
		if score != 10 || maxScore != 20 || isCorrect {
			t.Fatalf("expected 10/20 isCorrect=false, got %d/%d isCorrect=%v", score, maxScore, isCorrect)
		}

		// Reject unsafe color or invalid option/category
		badColor := json.RawMessage(`{"instructions":"x","categories":[{"id":"c1","label":"A","color":"javascript:alert(1)"},{"id":"c2","label":"B","color":"#fff"}],"items":[{"id":"i1","label":"x","target_category_id":"c1"},{"id":"i2","label":"y","target_category_id":"c2"}]}`)
		if _, err := ValidateActivityConfig(model.ActivityTypeSortMatch, badColor); err == nil {
			t.Fatal("expected unsafe color to fail validation")
		}
	})

	t.Run("run state machine enforces ADR 0008 lifecycle transitions", func(t *testing.T) {
		if !CanTransitionRunState(model.ActivityRunReady, model.ActivityRunActive) {
			t.Fatal("expected ready -> active allowed")
		}
		if !CanTransitionRunState(model.ActivityRunActive, model.ActivityRunPaused) {
			t.Fatal("expected active -> paused allowed")
		}
		if !CanTransitionRunState(model.ActivityRunPaused, model.ActivityRunActive) {
			t.Fatal("expected paused -> active allowed")
		}
		if !CanTransitionRunState(model.ActivityRunEnded, model.ActivityRunReviewing) {
			t.Fatal("expected ended -> reviewing allowed")
		}
		if CanTransitionRunState(model.ActivityRunEnded, model.ActivityRunActive) {
			t.Fatal("expected ended -> active rejected")
		}
		if CanTransitionRunState(model.ActivityRunReady, model.ActivityRunPaused) {
			t.Fatal("expected ready -> paused rejected")
		}
	})

	t.Run("fill_blank validates, redacts accepted answers with word bank, and grades tolerance", func(t *testing.T) {
		raw := json.RawMessage(`{
			"instructions": "Complete the equation statement.",
			"passage": "Water boils at {{b1}} degrees Celsius and its chemical formula is {{b2}}.",
			"use_word_bank": true,
			"word_bank_distractors": ["CO2", "0"],
			"allow_retry": true,
			"points_per_blank": 10,
			"blanks": [
				{"id": "b1", "accepted_answers": ["100"], "numeric_tolerance": 0.5, "explanation": "Standard sea-level boiling point"},
				{"id": "b2", "accepted_answers": ["H2O"], "case_sensitive": false}
			]
		}`)
		clean, err := ValidateActivityConfig(model.ActivityTypeFillBlank, raw)
		if err != nil {
			t.Fatalf("validate fill_blank: %v", err)
		}
		redacted, err := RedactActivityConfigForLearner(model.ActivityTypeFillBlank, clean, false)
		if err != nil {
			t.Fatalf("redact fill_blank: %v", err)
		}
		if strings.Contains(string(redacted), "accepted_answers") || !strings.Contains(string(redacted), "word_bank_choices") {
			t.Fatalf("fill_blank redaction failed: %s", string(redacted))
		}
		_, score, maxScore, ok, err := GradeActivitySubmission(
			model.ActivityTypeFillBlank,
			clean,
			json.RawMessage(`{"answers":{"b1":"100.4","b2":"h2o"}}`),
		)
		if err != nil || score != 20 || maxScore != 20 || !ok {
			t.Fatalf("expected 20/20 tolerant+case-insensitive match, got %d/%d ok=%v err=%v", score, maxScore, ok, err)
		}
	})

	t.Run("memory_match validates, emits opaque shuffled cards, and grades pairs", func(t *testing.T) {
		raw := json.RawMessage(`{
			"instructions": "Match each formula to its name.",
			"allow_retry": true,
			"points_per_pair": 15,
			"pairs": [
				{"id": "p1", "card_a": "F = ma", "card_b": "Newton's 2nd Law"},
				{"id": "p2", "card_a": "E = mc^2", "card_b": "Mass-Energy Equivalence"}
			]
		}`)
		clean, err := ValidateActivityConfig(model.ActivityTypeMemoryMatch, raw)
		if err != nil {
			t.Fatalf("validate memory_match: %v", err)
		}
		redacted, err := RedactActivityConfigForLearner(model.ActivityTypeMemoryMatch, clean, false)
		if err != nil {
			t.Fatalf("redact memory_match: %v", err)
		}
		if strings.Contains(string(redacted), `"pairs"`) || !strings.Contains(string(redacted), `"cards"`) {
			t.Fatalf("memory_match redaction must hide pairs and emit opaque cards: %s", string(redacted))
		}
		c1a := opaqueMemoryCardID("p1", "a")
		c1b := opaqueMemoryCardID("p1", "b")
		c2a := opaqueMemoryCardID("p2", "a")
		c2b := opaqueMemoryCardID("p2", "b")
		subBytes, _ := json.Marshal(model.MemoryMatchResponsePayload{
			MatchedPairs: [][2]string{{c1a, c1b}, {c2a, c2b}},
			Moves:        3,
		})
		_, score, maxScore, ok, err := GradeActivitySubmission(model.ActivityTypeMemoryMatch, clean, subBytes)
		if err != nil || score != 30 || maxScore != 30 || !ok {
			t.Fatalf("expected 30/30 memory match, got %d/%d ok=%v err=%v", score, maxScore, ok, err)
		}
	})

	t.Run("diagram_label validates presets/pins, redacts labels into bank, and grades", func(t *testing.T) {
		raw := json.RawMessage(`{
			"instructions": "Label the plant cell organelles.",
			"diagram_preset": "plant_cell",
			"points_per_pin": 15,
			"distractor_labels": ["Ribosome"],
			"pins": [
				{"id": "pin1", "x_percent": 50, "y_percent": 45, "correct_label": "Nucleus"},
				{"id": "pin2", "x_percent": 25, "y_percent": 70, "correct_label": "Chloroplast"}
			]
		}`)
		clean, err := ValidateActivityConfig(model.ActivityTypeDiagramLabel, raw)
		if err != nil {
			t.Fatalf("validate diagram_label: %v", err)
		}
		redacted, err := RedactActivityConfigForLearner(model.ActivityTypeDiagramLabel, clean, false)
		if err != nil {
			t.Fatalf("redact diagram_label: %v", err)
		}
		if strings.Contains(string(redacted), "correct_label") || !strings.Contains(string(redacted), "label_bank") {
			t.Fatalf("diagram_label redaction failed: %s", string(redacted))
		}
		_, score, maxScore, ok, err := GradeActivitySubmission(
			model.ActivityTypeDiagramLabel,
			clean,
			json.RawMessage(`{"labels":{"pin1":"nucleus","pin2":"Chloroplast"}}`),
		)
		if err != nil || score != 30 || maxScore != 30 || !ok {
			t.Fatalf("expected 30/30 diagram label, got %d/%d ok=%v err=%v", score, maxScore, ok, err)
		}
	})

	t.Run("wayground scoring, summit climb tier, and milestone power-ups stay deterministic", func(t *testing.T) {
		if pts := ComputeStepGamePoints(model.GameplayClassicFocus, true, 10, 5, 2000, string(model.PowerUpDoublePoints)); pts != 10 {
			t.Fatalf("classic focus should return raw score 10 without inflation, got %d", pts)
		}
		if pts := ComputeStepGamePoints(model.GameplayMasterySummit, true, 10, 3, 4000, string(model.PowerUpDoublePoints)); pts != 300 {
			t.Fatalf("expected (100 + 50)*2 = 300 mastery summit double points, got %d", pts)
		}
		if tier := ComputeSummitTier(4, 5, 80); tier != 100 {
			t.Fatalf("expected 4/5 correct at 80%% mastery goal to reach 100%% summit, got %d", tier)
		}
		if pu := NextMilestonePowerUp(2, model.ActivityTypeQuickQuiz); pu != model.PowerUpFiftyFifty {
			t.Fatalf("expected fifty_fifty at 2-streak on quick_quiz, got %q", pu)
		}
	})
}
