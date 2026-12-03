package service

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/tutorgrid/tutorgrid/internal/model"
)

var (
	ErrInvalidActivityInput        = errors.New("activity: invalid input")
	ErrActivityForbidden           = errors.New("activity: forbidden")
	ErrInvalidActivityTransition   = errors.New("activity: invalid state transition")
	ErrActivityNotAcceptingAnswers = errors.New("activity: run is not active")
	ErrActivityPowerUpUnavailable  = errors.New("activity: power-up not available")
)

const (
	MaxActivityTitleLen        = 160
	MaxActivityDescLen         = 1000
	MaxActivityInstructionsLen = 1000
	MaxQuizQuestions           = 25
	MaxQuizOptionsPerQ         = 6
	MaxSortCategories          = 6
	MaxSortItems               = 24
	MaxFillBlankPassageLen     = 4000
	MaxFillBlankSlots          = 20
	MaxFillBlankDistractors    = 12
	MaxMemoryMatchPairs        = 12
	MaxDiagramPins             = 16
	MaxDiagramDistractors      = 12
	MaxActivityConfigBytes     = 128 * 1024
)

var allowedDiagramPresets = map[string]struct{}{
	"plant_cell":           {},
	"water_cycle":          {},
	"human_heart":          {},
	"coordinate_quadrants": {},
	"solar_system":         {},
	"custom_image":         {},
}

func ValidateAndNormalizeActivityMeta(
	title, description, subject, gradeBand string,
	density model.DensityMode,
) (string, string, string, string, model.DensityMode, error) {
	t := strings.TrimSpace(title)
	if t == "" || utf8.RuneCountInString(t) > MaxActivityTitleLen {
		return "", "", "", "", "", fmt.Errorf("%w: title is required and must be at most %d characters", ErrInvalidActivityInput, MaxActivityTitleLen)
	}
	d := strings.TrimSpace(description)
	if utf8.RuneCountInString(d) > MaxActivityDescLen {
		return "", "", "", "", "", fmt.Errorf("%w: description exceeds %d characters", ErrInvalidActivityInput, MaxActivityDescLen)
	}
	subj := strings.TrimSpace(subject)
	grade := strings.TrimSpace(gradeBand)
	if utf8.RuneCountInString(subj) > 100 || utf8.RuneCountInString(grade) > 100 {
		return "", "", "", "", "", fmt.Errorf("%w: subject or grade_band too long", ErrInvalidActivityInput)
	}
	if density == "" {
		density = model.DensityMiddle
	} else if !density.Valid() {
		return "", "", "", "", "", fmt.Errorf("%w: unsupported density_mode %q", ErrInvalidActivityInput, density)
	}
	return t, d, subj, grade, density, nil
}

func ValidateActivityConfig(actType model.ActivityType, raw json.RawMessage) (json.RawMessage, error) {
	if !actType.Valid() {
		return nil, fmt.Errorf("%w: unsupported activity_type %q", ErrInvalidActivityInput, actType)
	}
	if len(raw) == 0 || len(raw) > MaxActivityConfigBytes {
		return nil, fmt.Errorf("%w: config size out of bounds", ErrInvalidActivityInput)
	}

	switch actType {
	case model.ActivityTypeQuickQuiz:
		return validateQuickQuizConfig(raw)
	case model.ActivityTypeSortMatch:
		return validateSortMatchConfig(raw)
	case model.ActivityTypeFillBlank:
		return validateFillBlankConfig(raw)
	case model.ActivityTypeMemoryMatch:
		return validateMemoryMatchConfig(raw)
	case model.ActivityTypeDiagramLabel:
		return validateDiagramLabelConfig(raw)
	default:
		return nil, fmt.Errorf("%w: unsupported activity_type %q", ErrInvalidActivityInput, actType)
	}
}

func validateQuickQuizConfig(raw json.RawMessage) (json.RawMessage, error) {
	var cfg model.QuickQuizConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return nil, fmt.Errorf("%w: malformed quick_quiz config: %v", ErrInvalidActivityInput, err)
	}
	cfg.Instructions = strings.TrimSpace(cfg.Instructions)
	if utf8.RuneCountInString(cfg.Instructions) > MaxActivityInstructionsLen {
		return nil, fmt.Errorf("%w: instructions exceed %d characters", ErrInvalidActivityInput, MaxActivityInstructionsLen)
	}
	if cfg.TimeLimitSeconds < 0 || cfg.TimeLimitSeconds > 3600 {
		return nil, fmt.Errorf("%w: time_limit_seconds must be between 0 and 3600", ErrInvalidActivityInput)
	}
	if len(cfg.Questions) < 1 || len(cfg.Questions) > MaxQuizQuestions {
		return nil, fmt.Errorf("%w: quick_quiz must contain between 1 and %d questions", ErrInvalidActivityInput, MaxQuizQuestions)
	}

	qIDs := make(map[string]struct{}, len(cfg.Questions))
	normQs := make([]model.QuizQuestion, 0, len(cfg.Questions))
	for qi, q := range cfg.Questions {
		qid := strings.TrimSpace(q.ID)
		if qid == "" {
			qid = uuid.New().String()
		}
		if _, dup := qIDs[qid]; dup {
			return nil, fmt.Errorf("%w: duplicate question id %q", ErrInvalidActivityInput, qid)
		}
		qIDs[qid] = struct{}{}

		prompt := strings.TrimSpace(q.Prompt)
		if prompt == "" || utf8.RuneCountInString(prompt) > 600 {
			return nil, fmt.Errorf("%w: question %d prompt is required (max 600 chars)", ErrInvalidActivityInput, qi+1)
		}
		if len(q.Options) < 2 || len(q.Options) > MaxQuizOptionsPerQ {
			return nil, fmt.Errorf("%w: question %d must have between 2 and %d options", ErrInvalidActivityInput, qi+1, MaxQuizOptionsPerQ)
		}

		optIDs := make(map[string]struct{}, len(q.Options))
		normOpts := make([]model.QuizOption, 0, len(q.Options))
		for oi, opt := range q.Options {
			oid := strings.TrimSpace(opt.ID)
			if oid == "" {
				oid = fmt.Sprintf("opt_%d", oi+1)
			}
			if _, dup := optIDs[oid]; dup {
				return nil, fmt.Errorf("%w: duplicate option id %q in question %d", ErrInvalidActivityInput, oid, qi+1)
			}
			optIDs[oid] = struct{}{}
			lbl := strings.TrimSpace(opt.Label)
			if lbl == "" || utf8.RuneCountInString(lbl) > 240 {
				return nil, fmt.Errorf("%w: question %d option %d label is required (max 240 chars)", ErrInvalidActivityInput, qi+1, oi+1)
			}
			normOpts = append(normOpts, model.QuizOption{ID: oid, Label: lbl})
		}

		correctID := strings.TrimSpace(q.CorrectOptionID)
		if _, ok := optIDs[correctID]; !ok {
			return nil, fmt.Errorf("%w: question %d correct_option_id %q must match one of its options", ErrInvalidActivityInput, qi+1, correctID)
		}
		pts := q.Points
		if pts <= 0 {
			pts = 10
		}
		if pts > 1000 {
			return nil, fmt.Errorf("%w: question %d points exceed 1000", ErrInvalidActivityInput, qi+1)
		}
		expl := strings.TrimSpace(q.Explanation)
		if utf8.RuneCountInString(expl) > 400 {
			return nil, fmt.Errorf("%w: question %d explanation exceeds 400 chars", ErrInvalidActivityInput, qi+1)
		}

		normQs = append(normQs, model.QuizQuestion{
			ID:              qid,
			Prompt:          prompt,
			Options:         normOpts,
			CorrectOptionID: correctID,
			Explanation:     expl,
			Points:          pts,
		})
	}
	cfg.Questions = normQs
	return json.Marshal(cfg)
}

func validateSortMatchConfig(raw json.RawMessage) (json.RawMessage, error) {
	var cfg model.SortMatchConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return nil, fmt.Errorf("%w: malformed sort_match config: %v", ErrInvalidActivityInput, err)
	}
	cfg.Instructions = strings.TrimSpace(cfg.Instructions)
	if utf8.RuneCountInString(cfg.Instructions) > MaxActivityInstructionsLen {
		return nil, fmt.Errorf("%w: instructions exceed %d characters", ErrInvalidActivityInput, MaxActivityInstructionsLen)
	}
	mode := strings.ToLower(strings.TrimSpace(cfg.Mode))
	if mode == "" {
		mode = "categorize"
	}
	if mode != "categorize" && mode != "match_pairs" {
		return nil, fmt.Errorf("%w: unsupported sort_match mode %q", ErrInvalidActivityInput, mode)
	}
	cfg.Mode = mode

	if cfg.PointsPerItem <= 0 {
		cfg.PointsPerItem = 10
	}
	if cfg.PointsPerItem > 1000 {
		return nil, fmt.Errorf("%w: points_per_item exceeds 1000", ErrInvalidActivityInput)
	}

	if len(cfg.Categories) < 2 || len(cfg.Categories) > MaxSortCategories {
		return nil, fmt.Errorf("%w: sort_match requires between 2 and %d categories", ErrInvalidActivityInput, MaxSortCategories)
	}
	if len(cfg.Items) < 2 || len(cfg.Items) > MaxSortItems {
		return nil, fmt.Errorf("%w: sort_match requires between 2 and %d items", ErrInvalidActivityInput, MaxSortItems)
	}

	catIDs := make(map[string]struct{}, len(cfg.Categories))
	normCats := make([]model.SortMatchCategory, 0, len(cfg.Categories))
	for ci, cat := range cfg.Categories {
		cid := strings.TrimSpace(cat.ID)
		if cid == "" {
			cid = fmt.Sprintf("cat_%d", ci+1)
		}
		if _, dup := catIDs[cid]; dup {
			return nil, fmt.Errorf("%w: duplicate category id %q", ErrInvalidActivityInput, cid)
		}
		catIDs[cid] = struct{}{}

		lbl := strings.TrimSpace(cat.Label)
		if lbl == "" || utf8.RuneCountInString(lbl) > 80 {
			return nil, fmt.Errorf("%w: category %d label is required (max 80 chars)", ErrInvalidActivityInput, ci+1)
		}
		color, err := validateSafeColor(cat.Color, "#8FAF94")
		if err != nil {
			return nil, err
		}
		normCats = append(normCats, model.SortMatchCategory{ID: cid, Label: lbl, Color: color})
	}
	cfg.Categories = normCats

	itemIDs := make(map[string]struct{}, len(cfg.Items))
	normItems := make([]model.SortMatchItem, 0, len(cfg.Items))
	for ii, item := range cfg.Items {
		iid := strings.TrimSpace(item.ID)
		if iid == "" {
			iid = uuid.New().String()
		}
		if _, dup := itemIDs[iid]; dup {
			return nil, fmt.Errorf("%w: duplicate item id %q", ErrInvalidActivityInput, iid)
		}
		itemIDs[iid] = struct{}{}

		lbl := strings.TrimSpace(item.Label)
		if lbl == "" || utf8.RuneCountInString(lbl) > 140 {
			return nil, fmt.Errorf("%w: item %d label is required (max 140 chars)", ErrInvalidActivityInput, ii+1)
		}
		target := strings.TrimSpace(item.TargetCategoryID)
		if _, ok := catIDs[target]; !ok {
			return nil, fmt.Errorf("%w: item %d target_category_id %q must reference a valid category", ErrInvalidActivityInput, ii+1, target)
		}
		hint := strings.TrimSpace(item.Hint)
		if utf8.RuneCountInString(hint) > 160 {
			return nil, fmt.Errorf("%w: item %d hint exceeds 160 chars", ErrInvalidActivityInput, ii+1)
		}
		normItems = append(normItems, model.SortMatchItem{
			ID:               iid,
			Label:            lbl,
			TargetCategoryID: target,
			Hint:             hint,
		})
	}
	cfg.Items = normItems
	return json.Marshal(cfg)
}

func validateFillBlankConfig(raw json.RawMessage) (json.RawMessage, error) {
	var cfg model.FillBlankConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return nil, fmt.Errorf("%w: malformed fill_blank config: %v", ErrInvalidActivityInput, err)
	}
	cfg.Instructions = strings.TrimSpace(cfg.Instructions)
	if utf8.RuneCountInString(cfg.Instructions) > MaxActivityInstructionsLen {
		return nil, fmt.Errorf("%w: instructions exceed %d characters", ErrInvalidActivityInput, MaxActivityInstructionsLen)
	}
	cfg.Passage = strings.TrimSpace(cfg.Passage)
	if cfg.Passage == "" || utf8.RuneCountInString(cfg.Passage) > MaxFillBlankPassageLen {
		return nil, fmt.Errorf("%w: passage is required (max %d chars)", ErrInvalidActivityInput, MaxFillBlankPassageLen)
	}
	if cfg.PointsPerBlank <= 0 {
		cfg.PointsPerBlank = 10
	}
	if cfg.PointsPerBlank > 1000 {
		return nil, fmt.Errorf("%w: points_per_blank exceeds 1000", ErrInvalidActivityInput)
	}
	if len(cfg.Blanks) < 1 || len(cfg.Blanks) > MaxFillBlankSlots {
		return nil, fmt.Errorf("%w: fill_blank requires between 1 and %d blanks", ErrInvalidActivityInput, MaxFillBlankSlots)
	}

	blankIDs := make(map[string]struct{}, len(cfg.Blanks))
	normBlanks := make([]model.FillBlankSlot, 0, len(cfg.Blanks))
	for bi, b := range cfg.Blanks {
		bid := strings.TrimSpace(b.ID)
		if bid == "" {
			bid = fmt.Sprintf("b%d", bi+1)
		}
		if _, dup := blankIDs[bid]; dup {
			return nil, fmt.Errorf("%w: duplicate blank id %q", ErrInvalidActivityInput, bid)
		}
		blankIDs[bid] = struct{}{}
		if !strings.Contains(cfg.Passage, "{{"+bid+"}}") {
			return nil, fmt.Errorf("%w: passage must contain placeholder {{%s}}", ErrInvalidActivityInput, bid)
		}
		accepted := make([]string, 0, len(b.AcceptedAnswers))
		for _, ans := range b.AcceptedAnswers {
			trimmed := strings.TrimSpace(ans)
			if trimmed != "" && utf8.RuneCountInString(trimmed) <= 120 {
				accepted = append(accepted, trimmed)
			}
		}
		if len(accepted) == 0 {
			return nil, fmt.Errorf("%w: blank %q requires at least 1 accepted answer", ErrInvalidActivityInput, bid)
		}
		if b.NumericTolerance != nil {
			if math.IsNaN(*b.NumericTolerance) || math.IsInf(*b.NumericTolerance, 0) || *b.NumericTolerance < 0 || *b.NumericTolerance > 1000000 {
				return nil, fmt.Errorf("%w: blank %q numeric_tolerance out of bounds", ErrInvalidActivityInput, bid)
			}
		}
		hint := strings.TrimSpace(b.Hint)
		if utf8.RuneCountInString(hint) > 200 {
			return nil, fmt.Errorf("%w: blank %q hint exceeds 200 chars", ErrInvalidActivityInput, bid)
		}
		expl := strings.TrimSpace(b.Explanation)
		if utf8.RuneCountInString(expl) > 400 {
			return nil, fmt.Errorf("%w: blank %q explanation exceeds 400 chars", ErrInvalidActivityInput, bid)
		}
		normBlanks = append(normBlanks, model.FillBlankSlot{
			ID:               bid,
			AcceptedAnswers:  accepted,
			CaseSensitive:    b.CaseSensitive,
			NumericTolerance: b.NumericTolerance,
			Hint:             hint,
			Explanation:      expl,
		})
	}
	cfg.Blanks = normBlanks

	distractors := make([]string, 0, len(cfg.WordBankDistractors))
	for _, d := range cfg.WordBankDistractors {
		if len(distractors) >= MaxFillBlankDistractors {
			break
		}
		trimmed := strings.TrimSpace(d)
		if trimmed != "" && utf8.RuneCountInString(trimmed) <= 120 {
			distractors = append(distractors, trimmed)
		}
	}
	cfg.WordBankDistractors = distractors
	cfg.WordBankChoices = nil
	return json.Marshal(cfg)
}

func validateMemoryMatchConfig(raw json.RawMessage) (json.RawMessage, error) {
	var cfg model.MemoryMatchConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return nil, fmt.Errorf("%w: malformed memory_match config: %v", ErrInvalidActivityInput, err)
	}
	cfg.Instructions = strings.TrimSpace(cfg.Instructions)
	if utf8.RuneCountInString(cfg.Instructions) > MaxActivityInstructionsLen {
		return nil, fmt.Errorf("%w: instructions exceed %d characters", ErrInvalidActivityInput, MaxActivityInstructionsLen)
	}
	if cfg.PointsPerPair <= 0 {
		cfg.PointsPerPair = 15
	}
	if cfg.PointsPerPair > 1000 {
		return nil, fmt.Errorf("%w: points_per_pair exceeds 1000", ErrInvalidActivityInput)
	}
	if len(cfg.Pairs) < 2 || len(cfg.Pairs) > MaxMemoryMatchPairs {
		return nil, fmt.Errorf("%w: memory_match requires between 2 and %d pairs", ErrInvalidActivityInput, MaxMemoryMatchPairs)
	}

	pairIDs := make(map[string]struct{}, len(cfg.Pairs))
	normPairs := make([]model.MemoryMatchPair, 0, len(cfg.Pairs))
	for pi, p := range cfg.Pairs {
		pid := strings.TrimSpace(p.ID)
		if pid == "" {
			pid = fmt.Sprintf("pair_%d", pi+1)
		}
		if _, dup := pairIDs[pid]; dup {
			return nil, fmt.Errorf("%w: duplicate pair id %q", ErrInvalidActivityInput, pid)
		}
		pairIDs[pid] = struct{}{}

		a := strings.TrimSpace(p.CardA)
		b := strings.TrimSpace(p.CardB)
		if a == "" || b == "" || utf8.RuneCountInString(a) > 140 || utf8.RuneCountInString(b) > 140 {
			return nil, fmt.Errorf("%w: pair %d card_a and card_b are required (max 140 chars)", ErrInvalidActivityInput, pi+1)
		}
		hint := strings.TrimSpace(p.Hint)
		if utf8.RuneCountInString(hint) > 160 {
			return nil, fmt.Errorf("%w: pair %d hint exceeds 160 chars", ErrInvalidActivityInput, pi+1)
		}
		normPairs = append(normPairs, model.MemoryMatchPair{
			ID:    pid,
			CardA: a,
			CardB: b,
			Hint:  hint,
		})
	}
	cfg.Pairs = normPairs
	cfg.Cards = nil
	return json.Marshal(cfg)
}

func validateDiagramLabelConfig(raw json.RawMessage) (json.RawMessage, error) {
	var cfg model.DiagramLabelConfig
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return nil, fmt.Errorf("%w: malformed diagram_label config: %v", ErrInvalidActivityInput, err)
	}
	cfg.Instructions = strings.TrimSpace(cfg.Instructions)
	if utf8.RuneCountInString(cfg.Instructions) > MaxActivityInstructionsLen {
		return nil, fmt.Errorf("%w: instructions exceed %d characters", ErrInvalidActivityInput, MaxActivityInstructionsLen)
	}
	if cfg.PointsPerPin <= 0 {
		cfg.PointsPerPin = 15
	}
	if cfg.PointsPerPin > 1000 {
		return nil, fmt.Errorf("%w: points_per_pin exceeds 1000", ErrInvalidActivityInput)
	}
	preset := strings.ToLower(strings.TrimSpace(cfg.DiagramPreset))
	if preset == "" {
		preset = "plant_cell"
	}
	if _, ok := allowedDiagramPresets[preset]; !ok {
		return nil, fmt.Errorf("%w: unsupported diagram_preset %q", ErrInvalidActivityInput, preset)
	}
	if preset == "custom_image" && (cfg.BackgroundResourceID == nil || *cfg.BackgroundResourceID == uuid.Nil) {
		return nil, fmt.Errorf("%w: custom_image diagram_preset requires background_resource_id", ErrInvalidActivityInput)
	}
	cfg.DiagramPreset = preset

	if len(cfg.Pins) < 2 || len(cfg.Pins) > MaxDiagramPins {
		return nil, fmt.Errorf("%w: diagram_label requires between 2 and %d hotspot pins", ErrInvalidActivityInput, MaxDiagramPins)
	}

	pinIDs := make(map[string]struct{}, len(cfg.Pins))
	normPins := make([]model.DiagramLabelPin, 0, len(cfg.Pins))
	for pi, pin := range cfg.Pins {
		pid := strings.TrimSpace(pin.ID)
		if pid == "" {
			pid = fmt.Sprintf("pin_%d", pi+1)
		}
		if _, dup := pinIDs[pid]; dup {
			return nil, fmt.Errorf("%w: duplicate pin id %q", ErrInvalidActivityInput, pid)
		}
		pinIDs[pid] = struct{}{}

		if math.IsNaN(pin.XPercent) || math.IsNaN(pin.YPercent) ||
			pin.XPercent < 2 || pin.XPercent > 98 || pin.YPercent < 2 || pin.YPercent > 98 {
			return nil, fmt.Errorf("%w: pin %q coordinates must be within 2..98 percent", ErrInvalidActivityInput, pid)
		}
		lbl := strings.TrimSpace(pin.CorrectLabel)
		if lbl == "" || utf8.RuneCountInString(lbl) > 80 {
			return nil, fmt.Errorf("%w: pin %q correct_label is required (max 80 chars)", ErrInvalidActivityInput, pid)
		}
		hint := strings.TrimSpace(pin.Hint)
		if utf8.RuneCountInString(hint) > 160 {
			return nil, fmt.Errorf("%w: pin %q hint exceeds 160 chars", ErrInvalidActivityInput, pid)
		}
		normPins = append(normPins, model.DiagramLabelPin{
			ID:           pid,
			XPercent:     math.Round(pin.XPercent*10) / 10,
			YPercent:     math.Round(pin.YPercent*10) / 10,
			CorrectLabel: lbl,
			Hint:         hint,
		})
	}
	cfg.Pins = normPins

	distractors := make([]string, 0, len(cfg.DistractorLabels))
	for _, d := range cfg.DistractorLabels {
		if len(distractors) >= MaxDiagramDistractors {
			break
		}
		trimmed := strings.TrimSpace(d)
		if trimmed != "" && utf8.RuneCountInString(trimmed) <= 80 {
			distractors = append(distractors, trimmed)
		}
	}
	cfg.DistractorLabels = distractors
	cfg.LabelBank = nil
	return json.Marshal(cfg)
}

// opaqueMemoryCardID produces a deterministic opaque card ID so learners inspecting network JSON
// cannot deduce matching pairs from card IDs, while Go deterministically grades matched [cardA, cardB] pairs.
func opaqueMemoryCardID(pairID, side string) string {
	sum := sha256.Sum256([]byte("tg-memory-v1:" + pairID + ":" + side))
	return "mc_" + hex.EncodeToString(sum[:6])
}

func deterministicShuffleStrings(items []string, salt string) []string {
	type keyed struct {
		val string
		key string
	}
	seen := make(map[string]struct{}, len(items))
	arr := make([]keyed, 0, len(items))
	for _, s := range items {
		if _, ok := seen[s]; ok {
			continue
		}
		seen[s] = struct{}{}
		h := sha256.Sum256([]byte(salt + ":" + s))
		arr = append(arr, keyed{val: s, key: hex.EncodeToString(h[:8])})
	}
	sort.Slice(arr, func(i, j int) bool { return arr[i].key < arr[j].key })
	out := make([]string, len(arr))
	for i, k := range arr {
		out[i] = k.val
	}
	return out
}

// RedactActivityConfigForLearner strips authoritative answer keys from a run's
// config_snapshot before returning it to non-author learners while ready/active/paused.
func RedactActivityConfigForLearner(actType model.ActivityType, raw json.RawMessage, revealSolutions bool) (json.RawMessage, error) {
	if revealSolutions {
		// In reviewing mode, still populate memory_match cards and diagram label_bank for rendering convenience.
		if actType == model.ActivityTypeMemoryMatch {
			var cfg model.MemoryMatchConfig
			if err := json.Unmarshal(raw, &cfg); err == nil {
				cfg.Cards = buildShuffledMemoryCards(cfg.Pairs)
				return json.Marshal(cfg)
			}
		}
		if actType == model.ActivityTypeDiagramLabel {
			var cfg model.DiagramLabelConfig
			if err := json.Unmarshal(raw, &cfg); err == nil {
				cfg.LabelBank = buildDiagramLabelBank(cfg)
				return json.Marshal(cfg)
			}
		}
		if actType == model.ActivityTypeFillBlank {
			var cfg model.FillBlankConfig
			if err := json.Unmarshal(raw, &cfg); err == nil && cfg.UseWordBank {
				cfg.WordBankChoices = buildFillBlankWordBank(cfg)
				return json.Marshal(cfg)
			}
		}
		return raw, nil
	}

	switch actType {
	case model.ActivityTypeQuickQuiz:
		var cfg model.QuickQuizConfig
		if err := json.Unmarshal(raw, &cfg); err != nil {
			return nil, err
		}
		for i := range cfg.Questions {
			cfg.Questions[i].CorrectOptionID = ""
			cfg.Questions[i].Explanation = ""
		}
		return json.Marshal(cfg)

	case model.ActivityTypeSortMatch:
		var cfg model.SortMatchConfig
		if err := json.Unmarshal(raw, &cfg); err != nil {
			return nil, err
		}
		for i := range cfg.Items {
			cfg.Items[i].TargetCategoryID = ""
		}
		return json.Marshal(cfg)

	case model.ActivityTypeFillBlank:
		var cfg model.FillBlankConfig
		if err := json.Unmarshal(raw, &cfg); err != nil {
			return nil, err
		}
		if cfg.UseWordBank {
			cfg.WordBankChoices = buildFillBlankWordBank(cfg)
		}
		cfg.WordBankDistractors = nil
		for i := range cfg.Blanks {
			cfg.Blanks[i].AcceptedAnswers = nil
			cfg.Blanks[i].Explanation = ""
		}
		return json.Marshal(cfg)

	case model.ActivityTypeMemoryMatch:
		var cfg model.MemoryMatchConfig
		if err := json.Unmarshal(raw, &cfg); err != nil {
			return nil, err
		}
		cfg.Cards = buildShuffledMemoryCards(cfg.Pairs)
		cfg.Pairs = nil
		return json.Marshal(cfg)

	case model.ActivityTypeDiagramLabel:
		var cfg model.DiagramLabelConfig
		if err := json.Unmarshal(raw, &cfg); err != nil {
			return nil, err
		}
		cfg.LabelBank = buildDiagramLabelBank(cfg)
		cfg.DistractorLabels = nil
		for i := range cfg.Pins {
			cfg.Pins[i].CorrectLabel = ""
		}
		return json.Marshal(cfg)

	default:
		return raw, nil
	}
}

func buildFillBlankWordBank(cfg model.FillBlankConfig) []string {
	pool := make([]string, 0, len(cfg.Blanks)+len(cfg.WordBankDistractors))
	for _, b := range cfg.Blanks {
		if len(b.AcceptedAnswers) > 0 {
			pool = append(pool, b.AcceptedAnswers[0])
		}
	}
	pool = append(pool, cfg.WordBankDistractors...)
	return deterministicShuffleStrings(pool, "tg-fill-bank")
}

func buildShuffledMemoryCards(pairs []model.MemoryMatchPair) []model.MemoryMatchRedactedCard {
	cards := make([]model.MemoryMatchRedactedCard, 0, len(pairs)*2)
	for _, p := range pairs {
		cards = append(cards,
			model.MemoryMatchRedactedCard{CardID: opaqueMemoryCardID(p.ID, "a"), Label: p.CardA, Side: "a"},
			model.MemoryMatchRedactedCard{CardID: opaqueMemoryCardID(p.ID, "b"), Label: p.CardB, Side: "b"},
		)
	}
	sort.Slice(cards, func(i, j int) bool { return cards[i].CardID < cards[j].CardID })
	return cards
}

func buildDiagramLabelBank(cfg model.DiagramLabelConfig) []string {
	pool := make([]string, 0, len(cfg.Pins)+len(cfg.DistractorLabels))
	for _, pin := range cfg.Pins {
		pool = append(pool, pin.CorrectLabel)
	}
	pool = append(pool, cfg.DistractorLabels...)
	return deterministicShuffleStrings(pool, "tg-diagram-bank")
}

// CanTransitionRunState enforces ADR 0008 validated server activity state-machine transitions.
func CanTransitionRunState(from, to model.ActivityRunState) bool {
	if !from.Valid() || !to.Valid() {
		return false
	}
	if from == to {
		return true
	}
	switch from {
	case model.ActivityRunReady:
		return to == model.ActivityRunActive || to == model.ActivityRunEnded
	case model.ActivityRunActive:
		return to == model.ActivityRunPaused || to == model.ActivityRunEnded || to == model.ActivityRunReviewing
	case model.ActivityRunPaused:
		return to == model.ActivityRunActive || to == model.ActivityRunEnded || to == model.ActivityRunReviewing
	case model.ActivityRunEnded:
		return to == model.ActivityRunReviewing
	case model.ActivityRunReviewing:
		return to == model.ActivityRunEnded
	default:
		return false
	}
}

func matchesFillBlankSlot(slot model.FillBlankSlot, candidate string) bool {
	trimmed := strings.TrimSpace(candidate)
	if trimmed == "" {
		return false
	}
	for _, accepted := range slot.AcceptedAnswers {
		if slot.CaseSensitive {
			if trimmed == accepted {
				return true
			}
		} else if strings.EqualFold(trimmed, accepted) {
			return true
		}
		if slot.NumericTolerance != nil {
			candVal, err1 := strconv.ParseFloat(trimmed, 64)
			accVal, err2 := strconv.ParseFloat(accepted, 64)
			if err1 == nil && err2 == nil && math.Abs(candVal-accVal) <= *slot.NumericTolerance {
				return true
			}
		}
	}
	return false
}

// GradeActivitySubmission deterministically validates and scores a full learner submission on the server.
func GradeActivitySubmission(
	actType model.ActivityType,
	configRaw json.RawMessage,
	responseRaw json.RawMessage,
) (cleanResponse json.RawMessage, score int, maxScore int, isCorrect bool, err error) {
	switch actType {
	case model.ActivityTypeQuickQuiz:
		var cfg model.QuickQuizConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, 0, 0, false, fmt.Errorf("%w: invalid run config", ErrInvalidActivityInput)
		}
		var sub model.QuickQuizResponsePayload
		if err := json.Unmarshal(responseRaw, &sub); err != nil || sub.Answers == nil {
			return nil, 0, 0, false, fmt.Errorf("%w: response must include answers map", ErrInvalidActivityInput)
		}
		cleanAnswers := make(map[string]string, len(cfg.Questions))
		for _, q := range cfg.Questions {
			maxScore += q.Points
			chosen := strings.TrimSpace(sub.Answers[q.ID])
			if chosen == "" {
				continue
			}
			validOpt := false
			for _, o := range q.Options {
				if o.ID == chosen {
					validOpt = true
					break
				}
			}
			if !validOpt {
				return nil, 0, 0, false, fmt.Errorf("%w: invalid option %q for question %s", ErrInvalidActivityInput, chosen, q.ID)
			}
			cleanAnswers[q.ID] = chosen
			if chosen == q.CorrectOptionID {
				score += q.Points
			}
		}
		cleanBytes, mErr := json.Marshal(model.QuickQuizResponsePayload{Answers: cleanAnswers})
		if mErr != nil {
			return nil, 0, 0, false, mErr
		}
		return cleanBytes, score, maxScore, maxScore > 0 && score == maxScore, nil

	case model.ActivityTypeSortMatch:
		var cfg model.SortMatchConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, 0, 0, false, fmt.Errorf("%w: invalid run config", ErrInvalidActivityInput)
		}
		var sub model.SortMatchResponsePayload
		if err := json.Unmarshal(responseRaw, &sub); err != nil || sub.Placements == nil {
			return nil, 0, 0, false, fmt.Errorf("%w: response must include placements map", ErrInvalidActivityInput)
		}
		catSet := make(map[string]struct{}, len(cfg.Categories))
		for _, c := range cfg.Categories {
			catSet[c.ID] = struct{}{}
		}
		cleanPlacements := make(map[string]string, len(cfg.Items))
		for _, item := range cfg.Items {
			maxScore += cfg.PointsPerItem
			chosenCat := strings.TrimSpace(sub.Placements[item.ID])
			if chosenCat == "" {
				continue
			}
			if _, ok := catSet[chosenCat]; !ok {
				return nil, 0, 0, false, fmt.Errorf("%w: invalid category %q for item %s", ErrInvalidActivityInput, chosenCat, item.ID)
			}
			cleanPlacements[item.ID] = chosenCat
			if chosenCat == item.TargetCategoryID {
				score += cfg.PointsPerItem
			}
		}
		cleanBytes, mErr := json.Marshal(model.SortMatchResponsePayload{Placements: cleanPlacements})
		if mErr != nil {
			return nil, 0, 0, false, mErr
		}
		return cleanBytes, score, maxScore, maxScore > 0 && score == maxScore, nil

	case model.ActivityTypeFillBlank:
		var cfg model.FillBlankConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, 0, 0, false, fmt.Errorf("%w: invalid run config", ErrInvalidActivityInput)
		}
		var sub model.FillBlankResponsePayload
		if err := json.Unmarshal(responseRaw, &sub); err != nil || sub.Answers == nil {
			return nil, 0, 0, false, fmt.Errorf("%w: response must include answers map", ErrInvalidActivityInput)
		}
		cleanAnswers := make(map[string]string, len(cfg.Blanks))
		for _, b := range cfg.Blanks {
			maxScore += cfg.PointsPerBlank
			ans := strings.TrimSpace(sub.Answers[b.ID])
			if ans == "" {
				continue
			}
			cleanAnswers[b.ID] = ans
			if matchesFillBlankSlot(b, ans) {
				score += cfg.PointsPerBlank
			}
		}
		cleanBytes, mErr := json.Marshal(model.FillBlankResponsePayload{Answers: cleanAnswers})
		if mErr != nil {
			return nil, 0, 0, false, mErr
		}
		return cleanBytes, score, maxScore, maxScore > 0 && score == maxScore, nil

	case model.ActivityTypeMemoryMatch:
		var cfg model.MemoryMatchConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, 0, 0, false, fmt.Errorf("%w: invalid run config", ErrInvalidActivityInput)
		}
		var sub model.MemoryMatchResponsePayload
		if err := json.Unmarshal(responseRaw, &sub); err != nil {
			return nil, 0, 0, false, fmt.Errorf("%w: malformed memory_match response", ErrInvalidActivityInput)
		}
		if sub.Moves < 0 || sub.Moves > 10000 {
			return nil, 0, 0, false, fmt.Errorf("%w: moves out of bounds", ErrInvalidActivityInput)
		}
		cardToPair := make(map[string]string, len(cfg.Pairs)*2)
		for _, p := range cfg.Pairs {
			maxScore += cfg.PointsPerPair
			cardToPair[opaqueMemoryCardID(p.ID, "a")] = p.ID
			cardToPair[opaqueMemoryCardID(p.ID, "b")] = p.ID
		}
		matchedPairIDs := make(map[string]struct{}, len(cfg.Pairs))
		cleanPairs := make([][2]string, 0, len(sub.MatchedPairs))
		for _, pair := range sub.MatchedPairs {
			c1 := strings.TrimSpace(pair[0])
			c2 := strings.TrimSpace(pair[1])
			if c1 == "" || c2 == "" || c1 == c2 {
				continue
			}
			p1, ok1 := cardToPair[c1]
			p2, ok2 := cardToPair[c2]
			if !ok1 || !ok2 {
				return nil, 0, 0, false, fmt.Errorf("%w: invalid memory card id in submission", ErrInvalidActivityInput)
			}
			cleanPairs = append(cleanPairs, [2]string{c1, c2})
			if p1 == p2 {
				if _, already := matchedPairIDs[p1]; !already {
					matchedPairIDs[p1] = struct{}{}
					score += cfg.PointsPerPair
				}
			}
		}
		cleanBytes, mErr := json.Marshal(model.MemoryMatchResponsePayload{
			MatchedPairs: cleanPairs,
			Moves:        sub.Moves,
		})
		if mErr != nil {
			return nil, 0, 0, false, mErr
		}
		return cleanBytes, score, maxScore, maxScore > 0 && score == maxScore, nil

	case model.ActivityTypeDiagramLabel:
		var cfg model.DiagramLabelConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, 0, 0, false, fmt.Errorf("%w: invalid run config", ErrInvalidActivityInput)
		}
		var sub model.DiagramLabelResponsePayload
		if err := json.Unmarshal(responseRaw, &sub); err != nil || sub.Labels == nil {
			return nil, 0, 0, false, fmt.Errorf("%w: response must include labels map", ErrInvalidActivityInput)
		}
		cleanLabels := make(map[string]string, len(cfg.Pins))
		for _, pin := range cfg.Pins {
			maxScore += cfg.PointsPerPin
			chosen := strings.TrimSpace(sub.Labels[pin.ID])
			if chosen == "" {
				continue
			}
			cleanLabels[pin.ID] = chosen
			if strings.EqualFold(chosen, pin.CorrectLabel) {
				score += cfg.PointsPerPin
			}
		}
		cleanBytes, mErr := json.Marshal(model.DiagramLabelResponsePayload{Labels: cleanLabels})
		if mErr != nil {
			return nil, 0, 0, false, mErr
		}
		return cleanBytes, score, maxScore, maxScore > 0 && score == maxScore, nil

	default:
		return nil, 0, 0, false, fmt.Errorf("%w: unsupported activity_type %q", ErrInvalidActivityInput, actType)
	}
}

// --- Wayground-Style Live Step Engine Helpers (Pure & Deterministic) ---

type ActivityStepDescriptor struct {
	ID        string
	Label     string
	MaxPoints int
}

// ExtractActivitySteps enumerates the ordered gradable units across any of the 5 declarative types.
func ExtractActivitySteps(actType model.ActivityType, configRaw json.RawMessage) ([]ActivityStepDescriptor, error) {
	switch actType {
	case model.ActivityTypeQuickQuiz:
		var cfg model.QuickQuizConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, err
		}
		out := make([]ActivityStepDescriptor, 0, len(cfg.Questions))
		for i, q := range cfg.Questions {
			out = append(out, ActivityStepDescriptor{
				ID:        q.ID,
				Label:     fmt.Sprintf("Q%d: %s", i+1, truncateRunes(q.Prompt, 48)),
				MaxPoints: maxInt(1, q.Points),
			})
		}
		return out, nil

	case model.ActivityTypeSortMatch:
		var cfg model.SortMatchConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, err
		}
		out := make([]ActivityStepDescriptor, 0, len(cfg.Items))
		for _, item := range cfg.Items {
			out = append(out, ActivityStepDescriptor{
				ID:        item.ID,
				Label:     truncateRunes(item.Label, 48),
				MaxPoints: maxInt(1, cfg.PointsPerItem),
			})
		}
		return out, nil

	case model.ActivityTypeFillBlank:
		var cfg model.FillBlankConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, err
		}
		out := make([]ActivityStepDescriptor, 0, len(cfg.Blanks))
		for i, b := range cfg.Blanks {
			out = append(out, ActivityStepDescriptor{
				ID:        b.ID,
				Label:     fmt.Sprintf("Blank %d (%s)", i+1, b.ID),
				MaxPoints: maxInt(1, cfg.PointsPerBlank),
			})
		}
		return out, nil

	case model.ActivityTypeMemoryMatch:
		var cfg model.MemoryMatchConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, err
		}
		out := make([]ActivityStepDescriptor, 0, len(cfg.Pairs))
		for _, p := range cfg.Pairs {
			out = append(out, ActivityStepDescriptor{
				ID:        p.ID,
				Label:     fmt.Sprintf("%s ↔ %s", truncateRunes(p.CardA, 22), truncateRunes(p.CardB, 22)),
				MaxPoints: maxInt(1, cfg.PointsPerPair),
			})
		}
		return out, nil

	case model.ActivityTypeDiagramLabel:
		var cfg model.DiagramLabelConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return nil, err
		}
		out := make([]ActivityStepDescriptor, 0, len(cfg.Pins))
		for i, pin := range cfg.Pins {
			out = append(out, ActivityStepDescriptor{
				ID:        pin.ID,
				Label:     fmt.Sprintf("Pin %d (%s)", i+1, truncateRunes(pin.CorrectLabel, 28)),
				MaxPoints: maxInt(1, cfg.PointsPerPin),
			})
		}
		return out, nil

	default:
		return nil, fmt.Errorf("%w: unsupported activity_type %q", ErrInvalidActivityInput, actType)
	}
}

type StepGradeOutput struct {
	StepID        string
	IsCorrect     bool
	RawPoints     int
	MaxPoints     int
	CorrectAnswer string
	Explanation   string
}

// GradeActivityStep deterministically grades one live question/item/blank/pair/pin on the server.
func GradeActivityStep(
	actType model.ActivityType,
	configRaw json.RawMessage,
	stepID string,
	answerRaw json.RawMessage,
) (StepGradeOutput, error) {
	cleanStepID := strings.TrimSpace(stepID)

	switch actType {
	case model.ActivityTypeQuickQuiz:
		var cfg model.QuickQuizConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return StepGradeOutput{}, err
		}
		var payload struct {
			OptionID string `json:"option_id"`
		}
		if err := json.Unmarshal(answerRaw, &payload); err != nil {
			return StepGradeOutput{}, fmt.Errorf("%w: answer must include option_id", ErrInvalidActivityInput)
		}
		for _, q := range cfg.Questions {
			if q.ID != cleanStepID {
				continue
			}
			chosen := strings.TrimSpace(payload.OptionID)
			validOpt := false
			for _, o := range q.Options {
				if o.ID == chosen {
					validOpt = true
					break
				}
			}
			if !validOpt {
				return StepGradeOutput{}, fmt.Errorf("%w: invalid option_id %q", ErrInvalidActivityInput, chosen)
			}
			ok := chosen == q.CorrectOptionID
			pts := 0
			if ok {
				pts = q.Points
			}
			return StepGradeOutput{
				StepID:        q.ID,
				IsCorrect:     ok,
				RawPoints:     pts,
				MaxPoints:     q.Points,
				CorrectAnswer: q.CorrectOptionID,
				Explanation:   q.Explanation,
			}, nil
		}
		return StepGradeOutput{}, fmt.Errorf("%w: unknown question step_id %q", ErrInvalidActivityInput, cleanStepID)

	case model.ActivityTypeSortMatch:
		var cfg model.SortMatchConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return StepGradeOutput{}, err
		}
		var payload struct {
			CategoryID string `json:"category_id"`
		}
		if err := json.Unmarshal(answerRaw, &payload); err != nil {
			return StepGradeOutput{}, fmt.Errorf("%w: answer must include category_id", ErrInvalidActivityInput)
		}
		chosen := strings.TrimSpace(payload.CategoryID)
		validCat := false
		for _, c := range cfg.Categories {
			if c.ID == chosen {
				validCat = true
				break
			}
		}
		if !validCat {
			return StepGradeOutput{}, fmt.Errorf("%w: invalid category_id %q", ErrInvalidActivityInput, chosen)
		}
		for _, item := range cfg.Items {
			if item.ID != cleanStepID {
				continue
			}
			ok := chosen == item.TargetCategoryID
			pts := 0
			if ok {
				pts = cfg.PointsPerItem
			}
			return StepGradeOutput{
				StepID:        item.ID,
				IsCorrect:     ok,
				RawPoints:     pts,
				MaxPoints:     cfg.PointsPerItem,
				CorrectAnswer: item.TargetCategoryID,
				Explanation:   item.Hint,
			}, nil
		}
		return StepGradeOutput{}, fmt.Errorf("%w: unknown sort item step_id %q", ErrInvalidActivityInput, cleanStepID)

	case model.ActivityTypeFillBlank:
		var cfg model.FillBlankConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return StepGradeOutput{}, err
		}
		var payload struct {
			Text string `json:"text"`
		}
		if err := json.Unmarshal(answerRaw, &payload); err != nil {
			return StepGradeOutput{}, fmt.Errorf("%w: answer must include text", ErrInvalidActivityInput)
		}
		for _, b := range cfg.Blanks {
			if b.ID != cleanStepID {
				continue
			}
			ok := matchesFillBlankSlot(b, payload.Text)
			pts := 0
			if ok {
				pts = cfg.PointsPerBlank
			}
			best := ""
			if len(b.AcceptedAnswers) > 0 {
				best = b.AcceptedAnswers[0]
			}
			return StepGradeOutput{
				StepID:        b.ID,
				IsCorrect:     ok,
				RawPoints:     pts,
				MaxPoints:     cfg.PointsPerBlank,
				CorrectAnswer: best,
				Explanation:   b.Explanation,
			}, nil
		}
		return StepGradeOutput{}, fmt.Errorf("%w: unknown blank step_id %q", ErrInvalidActivityInput, cleanStepID)

	case model.ActivityTypeMemoryMatch:
		var cfg model.MemoryMatchConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return StepGradeOutput{}, err
		}
		var payload struct {
			CardA string `json:"card_a"`
			CardB string `json:"card_b"`
		}
		if err := json.Unmarshal(answerRaw, &payload); err != nil {
			return StepGradeOutput{}, fmt.Errorf("%w: answer must include card_a and card_b", ErrInvalidActivityInput)
		}
		cA := strings.TrimSpace(payload.CardA)
		cB := strings.TrimSpace(payload.CardB)
		if cA == "" || cB == "" || cA == cB {
			return StepGradeOutput{}, fmt.Errorf("%w: two distinct cards are required", ErrInvalidActivityInput)
		}
		cardToPair := make(map[string]model.MemoryMatchPair, len(cfg.Pairs)*2)
		for _, p := range cfg.Pairs {
			cardToPair[opaqueMemoryCardID(p.ID, "a")] = p
			cardToPair[opaqueMemoryCardID(p.ID, "b")] = p
		}
		p1, ok1 := cardToPair[cA]
		p2, ok2 := cardToPair[cB]
		if !ok1 || !ok2 {
			return StepGradeOutput{}, fmt.Errorf("%w: invalid memory card ids", ErrInvalidActivityInput)
		}
		matched := p1.ID == p2.ID
		pts := 0
		if matched {
			pts = cfg.PointsPerPair
		}
		return StepGradeOutput{
			StepID:        p1.ID,
			IsCorrect:     matched,
			RawPoints:     pts,
			MaxPoints:     cfg.PointsPerPair,
			CorrectAnswer: p1.CardB,
			Explanation:   p1.Hint,
		}, nil

	case model.ActivityTypeDiagramLabel:
		var cfg model.DiagramLabelConfig
		if err := json.Unmarshal(configRaw, &cfg); err != nil {
			return StepGradeOutput{}, err
		}
		var payload struct {
			Label string `json:"label"`
		}
		if err := json.Unmarshal(answerRaw, &payload); err != nil {
			return StepGradeOutput{}, fmt.Errorf("%w: answer must include label", ErrInvalidActivityInput)
		}
		for _, pin := range cfg.Pins {
			if pin.ID != cleanStepID {
				continue
			}
			ok := strings.EqualFold(strings.TrimSpace(payload.Label), pin.CorrectLabel)
			pts := 0
			if ok {
				pts = cfg.PointsPerPin
			}
			return StepGradeOutput{
				StepID:        pin.ID,
				IsCorrect:     ok,
				RawPoints:     pts,
				MaxPoints:     cfg.PointsPerPin,
				CorrectAnswer: pin.CorrectLabel,
				Explanation:   pin.Hint,
			}, nil
		}
		return StepGradeOutput{}, fmt.Errorf("%w: unknown diagram pin step_id %q", ErrInvalidActivityInput, cleanStepID)

	default:
		return StepGradeOutput{}, fmt.Errorf("%w: unsupported activity_type %q", ErrInvalidActivityInput, actType)
	}
}

// ComputeStepGamePoints calculates Wayground-style competitive points strictly separated
// from true academic raw score:
// - Classic Focus: raw points only (no speed/streak inflation)
// - Live Arena: base 100 + speed bonus (up to +50) + streak bonus (+20 per streak up to +100)
// - Mastery Summit: base 100 + streak bonus (+25 per streak up to +100) + redemption mastery bonus
func ComputeStepGamePoints(
	mode model.ActivityGameplayMode,
	isCorrect bool,
	rawPoints int,
	nextStreak int,
	durationMS int,
	activePowerUp string,
) int {
	if !isCorrect {
		return 0
	}
	if mode == model.GameplayClassicFocus {
		return rawPoints
	}

	base := maxInt(100, rawPoints*10)
	bonus := 0

	if mode == model.GameplayLiveArena {
		effectiveMS := durationMS
		if activePowerUp == string(model.PowerUpTimeFreeze) {
			effectiveMS = maxInt(0, effectiveMS-15000)
		}
		if effectiveMS <= 20000 {
			bonus += int(math.Round(50.0 * (1.0 - float64(effectiveMS)/20000.0)))
		}
		bonus += minInt(100, maxInt(0, nextStreak-1)*20)
	} else if mode == model.GameplayMasterySummit {
		bonus += minInt(100, maxInt(0, nextStreak-1)*25)
	}

	total := base + bonus
	if activePowerUp == string(model.PowerUpDoublePoints) {
		total *= 2
	}
	return total
}

// ComputeSummitTier maps learner progress toward the teacher's Mastery Goal (50..100%)
// onto a 0..100 mountain elevation for PixiMasterySummitStage.
func ComputeSummitTier(correctCount, totalSteps, masteryGoalPercent int) int {
	if totalSteps <= 0 {
		return 0
	}
	if masteryGoalPercent < 50 {
		masteryGoalPercent = 80
	}
	targetCorrect := int(math.Ceil(float64(totalSteps) * float64(masteryGoalPercent) / 100.0))
	if targetCorrect <= 0 {
		targetCorrect = 1
	}
	pct := int(math.Round(float64(correctCount) * 100.0 / float64(targetCorrect)))
	if pct > 100 {
		return 100
	}
	if pct < 0 {
		return 0
	}
	return pct
}

// NextMilestonePowerUp awards a server-validated Power-Up at streak milestones (2, 4, 6...) when enabled.
func NextMilestonePowerUp(streak int, actType model.ActivityType) model.ActivityPowerUpType {
	if streak < 2 || streak%2 != 0 {
		return ""
	}
	rotation := []model.ActivityPowerUpType{
		model.PowerUpDoublePoints,
		model.PowerUpStreakShield,
		model.PowerUpTimeFreeze,
	}
	if actType == model.ActivityTypeQuickQuiz {
		rotation = []model.ActivityPowerUpType{
			model.PowerUpFiftyFifty,
			model.PowerUpDoublePoints,
			model.PowerUpStreakShield,
			model.PowerUpTimeFreeze,
		}
	}
	idx := ((streak / 2) - 1) % len(rotation)
	return rotation[idx]
}

// ResolveFiftyFiftyEliminations deterministically selects up to half of the wrong option IDs for a quiz step.
func ResolveFiftyFiftyEliminations(actType model.ActivityType, configRaw json.RawMessage, stepID string) ([]string, error) {
	if actType != model.ActivityTypeQuickQuiz {
		return nil, fmt.Errorf("%w: fifty_fifty power-up applies to quick_quiz questions", ErrInvalidActivityInput)
	}
	var cfg model.QuickQuizConfig
	if err := json.Unmarshal(configRaw, &cfg); err != nil {
		return nil, err
	}
	for _, q := range cfg.Questions {
		if q.ID != strings.TrimSpace(stepID) {
			continue
		}
		wrong := make([]string, 0, len(q.Options))
		for _, o := range q.Options {
			if o.ID != q.CorrectOptionID {
				wrong = append(wrong, o.ID)
			}
		}
		removeCount := len(wrong) / 2
		if removeCount == 0 && len(wrong) > 1 {
			removeCount = 1
		}
		if removeCount > 2 {
			removeCount = 2
		}
		return wrong[:removeCount], nil
	}
	return nil, fmt.Errorf("%w: unknown question step_id %q", ErrInvalidActivityInput, stepID)
}

func truncateRunes(s string, max int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) <= max {
		return string(r)
	}
	return string(r[:max-1]) + "…"
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}
