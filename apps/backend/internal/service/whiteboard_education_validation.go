package service

import (
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/tutorgrid/tutorgrid/internal/model"
)

const (
	MaxEduLatexBytes         = 2048
	MaxNumberLineMarkers     = 24
	MaxNumberLineJumps       = 16
	MaxCoordinatePoints      = 40
	MaxCoordinateFunctions   = 8
	MaxMathExpressionLen     = 120
	MaxChartDataPoints       = 16
	MaxEnglishSentenceLen    = 300
	MaxEnglishWordTiles      = 40
	MaxEnglishSyllablesCount = 12
)

var (
	safeMathExpressionPattern = regexp.MustCompile(`^[0-9a-zA-Z+\-*/^().,\s]*$`)

	allowedNumberLineModes = map[string]bool{
		"integers":  true,
		"fractions": true,
		"decimals":  true,
	}
	allowedGeometryTools = map[string]bool{
		"ruler":        true,
		"protractor":   true,
		"polygon":      true,
		"fraction_bar": true,
	}
	allowedRulerUnits = map[string]bool{
		"cm": true,
		"in": true,
	}
	allowedDiagramKinds = map[string]bool{
		"process":     true,
		"decision":    true,
		"start_end":   true,
		"mind_root":   true,
		"mind_branch": true,
		"callout":     true,
	}
	allowedChartKinds = map[string]bool{
		"bar":  true,
		"line": true,
		"pie":  true,
	}
	allowedEnglishModes = map[string]bool{
		"grammar":   true,
		"syllables": true,
		"both":      true,
	}
	allowedStickerIDs = map[string]bool{
		"owl_mentor":   true,
		"microscope":   true,
		"rocket":       true,
		"atom":         true,
		"book_stack":   true,
		"globe":        true,
		"trophy":       true,
		"lightbulb":    true,
		"compass":      true,
		"leaf_sprout":  true,
		"music_note":   true,
		"sun_beam":     true,
		"apple_fresh":  true,
		"dna_helix":    true,
		"pencil_hero":  true,
		"check_badge":  true,
	}
)

func normalizeOptionalTypography(fontFamily, fontWeight, fontStyle, textDeco, textAlign *string) error {
	if fontFamily != nil {
		f := strings.TrimSpace(*fontFamily)
		if f != "" && !allowedTextFonts[f] {
			return fmt.Errorf("%w: unsupported font_family %q", ErrInvalidWhiteboardInput, f)
		}
		*fontFamily = f
	}
	if fontWeight != nil {
		w := strings.ToLower(strings.TrimSpace(*fontWeight))
		if w != "" && !allowedTextWeights[w] {
			return fmt.Errorf("%w: unsupported font_weight %q", ErrInvalidWhiteboardInput, w)
		}
		*fontWeight = w
	}
	if fontStyle != nil {
		s := strings.ToLower(strings.TrimSpace(*fontStyle))
		if s != "" && !allowedTextStyles[s] {
			return fmt.Errorf("%w: unsupported font_style %q", ErrInvalidWhiteboardInput, s)
		}
		*fontStyle = s
	}
	if textDeco != nil {
		d := strings.ToLower(strings.TrimSpace(*textDeco))
		if d != "" && d != "none" && d != "underline" {
			return fmt.Errorf("%w: unsupported text_decoration %q", ErrInvalidWhiteboardInput, d)
		}
		*textDeco = d
	}
	if textAlign != nil {
		a := strings.ToLower(strings.TrimSpace(*textAlign))
		if a != "" && !allowedTextAligns[a] {
			return fmt.Errorf("%w: unsupported text_align %q", ErrInvalidWhiteboardInput, a)
		}
		*textAlign = a
	}
	return nil
}

func validateResourceObjectPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.ResourceObjectPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed resource_object payload: %v", ErrInvalidWhiteboardInput, err)
	}
	if p.ResourceID == uuid.Nil {
		return nil, fmt.Errorf("%w: resource_object resource_id is required", ErrInvalidWhiteboardInput)
	}
	p.Filename = strings.TrimSpace(p.Filename)
	if utf8.RuneCountInString(p.Filename) > 255 {
		return nil, fmt.Errorf("%w: resource_object filename exceeds 255 characters", ErrInvalidWhiteboardInput)
	}
	p.ContentType = strings.TrimSpace(p.ContentType)
	if utf8.RuneCountInString(p.ContentType) > 120 {
		return nil, fmt.Errorf("%w: resource_object content_type exceeds 120 characters", ErrInvalidWhiteboardInput)
	}
	if p.SizeBytes < 0 {
		p.SizeBytes = 0
	}
	p.Caption = strings.TrimSpace(p.Caption)
	if utf8.RuneCountInString(p.Caption) > MaxWhiteboardLabelLen {
		return nil, fmt.Errorf("%w: resource_object caption exceeds limit", ErrInvalidWhiteboardInput)
	}
	p.PresentationCue = strings.TrimSpace(p.PresentationCue)
	if utf8.RuneCountInString(p.PresentationCue) > MaxWhiteboardLabelLen {
		return nil, fmt.Errorf("%w: resource_object presentation_cue exceeds limit", ErrInvalidWhiteboardInput)
	}
	acc, err := validateSafeColor(p.AccentColor, "#D6C29F")
	if err != nil {
		return nil, err
	}
	p.AccentColor = acc
	return json.Marshal(p)
}

func validateActivityObjectPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.ActivityObjectPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed activity_object payload: %v", ErrInvalidWhiteboardInput, err)
	}
	if p.ActivityID == uuid.Nil {
		return nil, fmt.Errorf("%w: activity_object activity_id is required", ErrInvalidWhiteboardInput)
	}
	if !p.ActivityType.Valid() {
		return nil, fmt.Errorf("%w: unsupported activity_object activity_type %q", ErrInvalidWhiteboardInput, p.ActivityType)
	}
	p.Title = strings.TrimSpace(p.Title)
	if p.Title == "" || utf8.RuneCountInString(p.Title) > MaxActivityTitleLen {
		return nil, fmt.Errorf("%w: activity_object title is required (max %d chars)", ErrInvalidWhiteboardInput, MaxActivityTitleLen)
	}
	p.Instructions = strings.TrimSpace(p.Instructions)
	if utf8.RuneCountInString(p.Instructions) > MaxActivityInstructionsLen {
		return nil, fmt.Errorf("%w: activity_object instructions exceed limit", ErrInvalidWhiteboardInput)
	}
	acc, err := validateSafeColor(p.AccentColor, "#8FAF94")
	if err != nil {
		return nil, err
	}
	p.AccentColor = acc
	if len(p.ConfigSnapshot) > 0 {
		cleanCfg, err := ValidateActivityConfig(p.ActivityType, p.ConfigSnapshot)
		if err != nil {
			return nil, err
		}
		p.ConfigSnapshot = cleanCfg
	}
	return json.Marshal(p)
}

func validateWhiteboardMathEquationPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.WhiteboardMathEquationPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed math_equation payload: %v", ErrInvalidWhiteboardInput, err)
	}
	p.Latex = strings.TrimSpace(p.Latex)
	if len(p.Latex) > MaxEduLatexBytes {
		return nil, fmt.Errorf("%w: math_equation latex exceeds %d bytes", ErrInvalidWhiteboardInput, MaxEduLatexBytes)
	}
	mode := strings.ToLower(strings.TrimSpace(p.DisplayMode))
	if mode == "" {
		mode = "block"
	}
	if mode != "block" && mode != "inline" {
		return nil, fmt.Errorf("%w: math_equation display_mode must be block or inline", ErrInvalidWhiteboardInput)
	}
	p.DisplayMode = mode

	if p.FontSize == 0 {
		p.FontSize = 28
	}
	if !isFiniteInRange(p.FontSize, 14, 72) {
		return nil, fmt.Errorf("%w: math_equation font_size must be between 14 and 72", ErrInvalidWhiteboardInput)
	}
	color, err := validateSafeColor(p.Color, "#F3F0E8")
	if err != nil {
		return nil, err
	}
	p.Color = color
	bg, err := validateSafeColor(p.BackgroundColor, "rgba(24, 31, 26, 0.86)")
	if err != nil {
		return nil, err
	}
	p.BackgroundColor = bg
	p.Caption = strings.TrimSpace(p.Caption)
	if utf8.RuneCountInString(p.Caption) > 240 {
		return nil, fmt.Errorf("%w: math_equation caption exceeds 240 characters", ErrInvalidWhiteboardInput)
	}
	if err := normalizeOptionalTypography(nil, &p.FontWeight, &p.FontStyle, nil, nil); err != nil {
		return nil, err
	}
	return json.Marshal(p)
}

func validateNumberLinePayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.NumberLinePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed number_line payload: %v", ErrInvalidWhiteboardInput, err)
	}
	if !isFiniteInRange(p.Min, -10000, 10000) || !isFiniteInRange(p.Max, -10000, 10000) || p.Min >= p.Max {
		return nil, fmt.Errorf("%w: number_line requires finite min < max within [-10000, 10000]", ErrInvalidWhiteboardInput)
	}
	if p.Step == 0 {
		p.Step = 1
	}
	if !isFiniteInRange(p.Step, 0.01, 10000) || (p.Max-p.Min)/p.Step > 200 {
		return nil, fmt.Errorf("%w: number_line step produces too many ticks (max 200)", ErrInvalidWhiteboardInput)
	}
	mode := strings.ToLower(strings.TrimSpace(p.Mode))
	if mode == "" {
		mode = "integers"
	}
	if !allowedNumberLineModes[mode] {
		return nil, fmt.Errorf("%w: unsupported number_line mode %q", ErrInvalidWhiteboardInput, mode)
	}
	p.Mode = mode
	if p.Denominator == 0 {
		p.Denominator = 4
	}
	if p.Denominator < 2 || p.Denominator > 16 {
		return nil, fmt.Errorf("%w: number_line denominator must be between 2 and 16", ErrInvalidWhiteboardInput)
	}
	c, err := validateSafeColor(p.Color, "#F3F0E8")
	if err != nil {
		return nil, err
	}
	p.Color = c
	acc, err := validateSafeColor(p.AccentColor, "#8FAF94")
	if err != nil {
		return nil, err
	}
	p.AccentColor = acc

	if len(p.Markers) > MaxNumberLineMarkers {
		return nil, fmt.Errorf("%w: number_line exceeds max %d markers", ErrInvalidWhiteboardInput, MaxNumberLineMarkers)
	}
	markers := make([]model.NumberLineMarker, 0, len(p.Markers))
	for _, m := range p.Markers {
		if !isFiniteInRange(m.Value, p.Min-p.Step, p.Max+p.Step) {
			return nil, fmt.Errorf("%w: number_line marker value out of range", ErrInvalidWhiteboardInput)
		}
		mc, err := validateSafeColor(m.Color, "#D6C29F")
		if err != nil {
			return nil, err
		}
		lbl := strings.TrimSpace(m.Label)
		if utf8.RuneCountInString(lbl) > 40 {
			return nil, fmt.Errorf("%w: number_line marker label too long", ErrInvalidWhiteboardInput)
		}
		mid := strings.TrimSpace(m.ID)
		if mid == "" {
			mid = uuid.New().String()
		}
		markers = append(markers, model.NumberLineMarker{ID: mid, Value: m.Value, Label: lbl, Color: mc})
	}
	p.Markers = markers

	if len(p.Jumps) > MaxNumberLineJumps {
		return nil, fmt.Errorf("%w: number_line exceeds max %d jumps", ErrInvalidWhiteboardInput, MaxNumberLineJumps)
	}
	jumps := make([]model.NumberLineJump, 0, len(p.Jumps))
	for _, j := range p.Jumps {
		if !isFiniteInRange(j.From, p.Min-p.Step, p.Max+p.Step) || !isFiniteInRange(j.To, p.Min-p.Step, p.Max+p.Step) {
			return nil, fmt.Errorf("%w: number_line jump bounds out of range", ErrInvalidWhiteboardInput)
		}
		jc, err := validateSafeColor(j.Color, "#8FAF94")
		if err != nil {
			return nil, err
		}
		lbl := strings.TrimSpace(j.Label)
		if utf8.RuneCountInString(lbl) > 40 {
			return nil, fmt.Errorf("%w: number_line jump label too long", ErrInvalidWhiteboardInput)
		}
		jid := strings.TrimSpace(j.ID)
		if jid == "" {
			jid = uuid.New().String()
		}
		jumps = append(jumps, model.NumberLineJump{ID: jid, From: j.From, To: j.To, Label: lbl, Color: jc})
	}
	p.Jumps = jumps
	if err := normalizeOptionalTypography(&p.FontFamily, &p.FontWeight, &p.FontStyle, nil, nil); err != nil {
		return nil, err
	}
	return json.Marshal(p)
}

func validateCoordinatePlanePayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.CoordinatePlanePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed coordinate_plane payload: %v", ErrInvalidWhiteboardInput, err)
	}
	if !isFiniteInRange(p.XMin, -1000, 1000) || !isFiniteInRange(p.XMax, -1000, 1000) || p.XMin >= p.XMax ||
		!isFiniteInRange(p.YMin, -1000, 1000) || !isFiniteInRange(p.YMax, -1000, 1000) || p.YMin >= p.YMax {
		return nil, fmt.Errorf("%w: coordinate_plane requires finite bounds x_min < x_max and y_min < y_max", ErrInvalidWhiteboardInput)
	}
	if p.GridStep == 0 {
		p.GridStep = 1
	}
	if !isFiniteInRange(p.GridStep, 0.1, 1000) || (p.XMax-p.XMin)/p.GridStep > 100 || (p.YMax-p.YMin)/p.GridStep > 100 {
		return nil, fmt.Errorf("%w: coordinate_plane grid_step produces too many gridlines", ErrInvalidWhiteboardInput)
	}
	ac, err := validateSafeColor(p.AxisColor, "#D6C29F")
	if err != nil {
		return nil, err
	}
	p.AxisColor = ac
	gc, err := validateSafeColor(p.GridColor, "rgba(166, 176, 168, 0.22)")
	if err != nil {
		return nil, err
	}
	p.GridColor = gc

	if len(p.Points) > MaxCoordinatePoints {
		return nil, fmt.Errorf("%w: coordinate_plane exceeds max %d points", ErrInvalidWhiteboardInput, MaxCoordinatePoints)
	}
	points := make([]model.CoordinatePoint, 0, len(p.Points))
	for _, pt := range p.Points {
		if !isFiniteInRange(pt.X, -10000, 10000) || !isFiniteInRange(pt.Y, -10000, 10000) {
			return nil, fmt.Errorf("%w: coordinate_plane point coordinates invalid", ErrInvalidWhiteboardInput)
		}
		pc, err := validateSafeColor(pt.Color, "#8FAF94")
		if err != nil {
			return nil, err
		}
		lbl := strings.TrimSpace(pt.Label)
		if utf8.RuneCountInString(lbl) > 40 {
			return nil, fmt.Errorf("%w: coordinate_plane point label too long", ErrInvalidWhiteboardInput)
		}
		pid := strings.TrimSpace(pt.ID)
		if pid == "" {
			pid = uuid.New().String()
		}
		points = append(points, model.CoordinatePoint{ID: pid, X: pt.X, Y: pt.Y, Label: lbl, Color: pc})
	}
	p.Points = points

	if len(p.Functions) > MaxCoordinateFunctions {
		return nil, fmt.Errorf("%w: coordinate_plane exceeds max %d functions", ErrInvalidWhiteboardInput, MaxCoordinateFunctions)
	}
	funcs := make([]model.CoordinateFunction, 0, len(p.Functions))
	for _, fn := range p.Functions {
		expr := strings.TrimSpace(fn.Expression)
		if len(expr) > MaxMathExpressionLen || !safeMathExpressionPattern.MatchString(expr) {
			return nil, fmt.Errorf("%w: coordinate_plane function expression contains disallowed characters or exceeds limit", ErrInvalidWhiteboardInput)
		}
		fc, err := validateSafeColor(fn.Color, "#7AAED6")
		if err != nil {
			return nil, err
		}
		lbl := strings.TrimSpace(fn.Label)
		if utf8.RuneCountInString(lbl) > 64 {
			return nil, fmt.Errorf("%w: coordinate_plane function label too long", ErrInvalidWhiteboardInput)
		}
		fid := strings.TrimSpace(fn.ID)
		if fid == "" {
			fid = uuid.New().String()
		}
		funcs = append(funcs, model.CoordinateFunction{
			ID:         fid,
			Expression: expr,
			Label:      lbl,
			Color:      fc,
			Visible:    fn.Visible,
		})
	}
	p.Functions = funcs
	return json.Marshal(p)
}

func validateGeometryToolPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.GeometryToolPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed geometry_tool payload: %v", ErrInvalidWhiteboardInput, err)
	}
	kind := strings.ToLower(strings.TrimSpace(p.ToolKind))
	if kind == "" {
		kind = "ruler"
	}
	if !allowedGeometryTools[kind] {
		return nil, fmt.Errorf("%w: unsupported geometry_tool kind %q", ErrInvalidWhiteboardInput, kind)
	}
	p.ToolKind = kind

	units := strings.ToLower(strings.TrimSpace(p.Units))
	if units == "" {
		units = "cm"
	}
	if !allowedRulerUnits[units] {
		return nil, fmt.Errorf("%w: unsupported ruler units %q", ErrInvalidWhiteboardInput, units)
	}
	p.Units = units

	if p.LengthUnits == 0 {
		p.LengthUnits = 15
	}
	if p.LengthUnits < 5 || p.LengthUnits > 30 {
		return nil, fmt.Errorf("%w: ruler length_units must be between 5 and 30", ErrInvalidWhiteboardInput)
	}
	if !isFiniteInRange(p.AngleDeg, 0, 180) {
		return nil, fmt.Errorf("%w: protractor angle_deg must be between 0 and 180", ErrInvalidWhiteboardInput)
	}

	if kind == "polygon" {
		if len(p.Vertices) < 3 || len(p.Vertices) > 8 {
			return nil, fmt.Errorf("%w: polygon must have between 3 and 8 vertices", ErrInvalidWhiteboardInput)
		}
		normVerts := make([][]float64, len(p.Vertices))
		for i, v := range p.Vertices {
			if len(v) != 2 || !isFiniteInRange(v[0], 0, 1) || !isFiniteInRange(v[1], 0, 1) {
				return nil, fmt.Errorf("%w: polygon vertex %d must be normalized [0..1, 0..1]", ErrInvalidWhiteboardInput, i)
			}
			normVerts[i] = []float64{v[0], v[1]}
		}
		p.Vertices = normVerts
	}

	if p.Denominator == 0 {
		p.Denominator = 4
	}
	if p.Denominator < 1 || p.Denominator > 24 {
		return nil, fmt.Errorf("%w: fraction_bar denominator must be between 1 and 24", ErrInvalidWhiteboardInput)
	}
	if p.Numerator < 0 || p.Numerator > p.Denominator {
		return nil, fmt.Errorf("%w: fraction_bar numerator must be between 0 and denominator", ErrInvalidWhiteboardInput)
	}

	ac, err := validateSafeColor(p.AccentColor, "#8FAF94")
	if err != nil {
		return nil, err
	}
	p.AccentColor = ac
	sc, err := validateSafeColor(p.StrokeColor, "#F3F0E8")
	if err != nil {
		return nil, err
	}
	p.StrokeColor = sc
	p.Label = strings.TrimSpace(p.Label)
	if utf8.RuneCountInString(p.Label) > 120 {
		return nil, fmt.Errorf("%w: geometry_tool label exceeds 120 characters", ErrInvalidWhiteboardInput)
	}
	if err := normalizeOptionalTypography(&p.FontFamily, &p.FontWeight, &p.FontStyle, nil, nil); err != nil {
		return nil, err
	}
	return json.Marshal(p)
}

func validateDiagramNodePayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.DiagramNodePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed diagram_node payload: %v", ErrInvalidWhiteboardInput, err)
	}
	kind := strings.ToLower(strings.TrimSpace(p.NodeKind))
	if kind == "" {
		kind = "process"
	}
	if !allowedDiagramKinds[kind] {
		return nil, fmt.Errorf("%w: unsupported diagram_node kind %q", ErrInvalidWhiteboardInput, kind)
	}
	p.NodeKind = kind
	p.Title = strings.TrimSpace(p.Title)
	if utf8.RuneCountInString(p.Title) > 200 {
		return nil, fmt.Errorf("%w: diagram_node title exceeds 200 characters", ErrInvalidWhiteboardInput)
	}
	p.Subtitle = strings.TrimSpace(p.Subtitle)
	if utf8.RuneCountInString(p.Subtitle) > 400 {
		return nil, fmt.Errorf("%w: diagram_node subtitle exceeds 400 characters", ErrInvalidWhiteboardInput)
	}
	fill, err := validateSafeColor(p.Fill, "rgba(24, 31, 26, 0.92)")
	if err != nil {
		return nil, err
	}
	p.Fill = fill
	stroke, err := validateSafeColor(p.Stroke, "#8FAF94")
	if err != nil {
		return nil, err
	}
	p.Stroke = stroke
	tc, err := validateSafeColor(p.TextColor, "#F3F0E8")
	if err != nil {
		return nil, err
	}
	p.TextColor = tc
	if p.FontSize != 0 && !isFiniteInRange(p.FontSize, 10, 72) {
		return nil, fmt.Errorf("%w: diagram_node font_size must be between 10 and 72", ErrInvalidWhiteboardInput)
	}
	if err := normalizeOptionalTypography(&p.FontFamily, &p.FontWeight, &p.FontStyle, &p.TextDecoration, &p.TextAlign); err != nil {
		return nil, err
	}
	return json.Marshal(p)
}

func validateChartPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.ChartPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed chart payload: %v", ErrInvalidWhiteboardInput, err)
	}
	kind := strings.ToLower(strings.TrimSpace(p.ChartKind))
	if kind == "" {
		kind = "bar"
	}
	if !allowedChartKinds[kind] {
		return nil, fmt.Errorf("%w: unsupported chart_kind %q", ErrInvalidWhiteboardInput, kind)
	}
	p.ChartKind = kind
	p.Title = strings.TrimSpace(p.Title)
	if utf8.RuneCountInString(p.Title) > 160 {
		return nil, fmt.Errorf("%w: chart title exceeds 160 characters", ErrInvalidWhiteboardInput)
	}
	p.XLabel = strings.TrimSpace(p.XLabel)
	p.YLabel = strings.TrimSpace(p.YLabel)
	if utf8.RuneCountInString(p.XLabel) > 80 || utf8.RuneCountInString(p.YLabel) > 80 {
		return nil, fmt.Errorf("%w: chart axis label exceeds 80 characters", ErrInvalidWhiteboardInput)
	}
	if len(p.Data) < 1 || len(p.Data) > MaxChartDataPoints {
		return nil, fmt.Errorf("%w: chart must contain between 1 and %d data points", ErrInvalidWhiteboardInput, MaxChartDataPoints)
	}
	cleanData := make([]model.ChartDataPoint, 0, len(p.Data))
	for i, dp := range p.Data {
		if math.IsNaN(dp.Value) || math.IsInf(dp.Value, 0) || math.Abs(dp.Value) > 1e9 {
			return nil, fmt.Errorf("%w: chart data point %d has invalid value", ErrInvalidWhiteboardInput, i)
		}
		if kind == "pie" && dp.Value < 0 {
			return nil, fmt.Errorf("%w: pie chart values cannot be negative", ErrInvalidWhiteboardInput)
		}
		lbl := strings.TrimSpace(dp.Label)
		if lbl == "" {
			lbl = fmt.Sprintf("Item %d", i+1)
		}
		if utf8.RuneCountInString(lbl) > 40 {
			return nil, fmt.Errorf("%w: chart data label exceeds 40 characters", ErrInvalidWhiteboardInput)
		}
		col, err := validateSafeColor(dp.Color, "#8FAF94")
		if err != nil {
			return nil, err
		}
		cleanData = append(cleanData, model.ChartDataPoint{Label: lbl, Value: dp.Value, Color: col})
	}
	p.Data = cleanData
	if p.TextColor != "" {
		tc, err := validateSafeColor(p.TextColor, "#F3F0E8")
		if err != nil {
			return nil, err
		}
		p.TextColor = tc
	}
	if err := normalizeOptionalTypography(&p.FontFamily, &p.FontWeight, &p.FontStyle, nil, nil); err != nil {
		return nil, err
	}
	return json.Marshal(p)
}

func validateEnglishTilesPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.EnglishTilesPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed english_tiles payload: %v", ErrInvalidWhiteboardInput, err)
	}
	p.Sentence = strings.TrimSpace(p.Sentence)
	if utf8.RuneCountInString(p.Sentence) > MaxEnglishSentenceLen {
		return nil, fmt.Errorf("%w: english_tiles sentence exceeds %d characters", ErrInvalidWhiteboardInput, MaxEnglishSentenceLen)
	}
	mode := strings.ToLower(strings.TrimSpace(p.Mode))
	if mode == "" {
		mode = "both"
	}
	if !allowedEnglishModes[mode] {
		return nil, fmt.Errorf("%w: unsupported english_tiles mode %q", ErrInvalidWhiteboardInput, mode)
	}
	p.Mode = mode
	if p.SpeechRate == 0 {
		p.SpeechRate = 0.95
	}
	if !isFiniteInRange(p.SpeechRate, 0.5, 1.5) {
		return nil, fmt.Errorf("%w: english_tiles speech_rate must be between 0.5 and 1.5", ErrInvalidWhiteboardInput)
	}
	if len(p.Tiles) > MaxEnglishWordTiles {
		return nil, fmt.Errorf("%w: english_tiles exceeds max %d tiles", ErrInvalidWhiteboardInput, MaxEnglishWordTiles)
	}
	tiles := make([]model.EnglishWordTile, 0, len(p.Tiles))
	for _, t := range p.Tiles {
		txt := strings.TrimSpace(t.Text)
		if txt == "" || utf8.RuneCountInString(txt) > 64 {
			continue
		}
		pos := strings.TrimSpace(t.POS)
		if utf8.RuneCountInString(pos) > 32 {
			pos = pos[:32]
		}
		if len(t.Syllables) > MaxEnglishSyllablesCount {
			return nil, fmt.Errorf("%w: english_tiles tile exceeds max %d syllables", ErrInvalidWhiteboardInput, MaxEnglishSyllablesCount)
		}
		syls := make([]string, 0, len(t.Syllables))
		for _, s := range t.Syllables {
			trimmed := strings.TrimSpace(s)
			if trimmed != "" && utf8.RuneCountInString(trimmed) <= 32 {
				syls = append(syls, trimmed)
			}
		}
		tid := strings.TrimSpace(t.ID)
		if tid == "" {
			tid = uuid.New().String()
		}
		tiles = append(tiles, model.EnglishWordTile{
			ID:          tid,
			Text:        txt,
			POS:         pos,
			Syllables:   syls,
			Highlighted: t.Highlighted,
		})
	}
	p.Tiles = tiles
	if err := normalizeOptionalTypography(&p.FontFamily, &p.FontWeight, &p.FontStyle, nil, nil); err != nil {
		return nil, err
	}
	return json.Marshal(p)
}

func validateStickerPayload(raw json.RawMessage) (json.RawMessage, error) {
	var p model.StickerPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil, fmt.Errorf("%w: malformed sticker payload: %v", ErrInvalidWhiteboardInput, err)
	}
	sid := strings.ToLower(strings.TrimSpace(p.StickerID))
	if !allowedStickerIDs[sid] {
		return nil, fmt.Errorf("%w: unsupported sticker_id %q", ErrInvalidWhiteboardInput, sid)
	}
	p.StickerID = sid
	p.Label = strings.TrimSpace(p.Label)
	if utf8.RuneCountInString(p.Label) > 80 {
		return nil, fmt.Errorf("%w: sticker label exceeds 80 characters", ErrInvalidWhiteboardInput)
	}
	acc, err := validateSafeColor(p.AccentColor, "#D6C29F")
	if err != nil {
		return nil, err
	}
	p.AccentColor = acc
	if p.TextColor != "" {
		tc, err := validateSafeColor(p.TextColor, "#F3F0E8")
		if err != nil {
			return nil, err
		}
		p.TextColor = tc
	}
	if err := normalizeOptionalTypography(&p.FontFamily, &p.FontWeight, &p.FontStyle, nil, nil); err != nil {
		return nil, err
	}
	return json.Marshal(p)
}
