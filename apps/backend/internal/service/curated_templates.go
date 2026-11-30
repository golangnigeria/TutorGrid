package service

import (
	"encoding/json"

	"github.com/google/uuid"

	"github.com/tutorgrid/tutorgrid/internal/model"
)

func intPtr(v int) *int                    { return &v }
func stagePtr(s model.StageTag) *model.StageTag { return &s }

func richDocParagraphs(heading string, paragraphs ...string) json.RawMessage {
	content := make([]map[string]any, 0, len(paragraphs)+1)
	if heading != "" {
		content = append(content, map[string]any{
			"type":    "heading",
			"attrs":   map[string]any{"level": 2},
			"content": []map[string]any{{"type": "text", "text": heading}},
		})
	}
	for _, p := range paragraphs {
		if p == "" {
			content = append(content, map[string]any{"type": "paragraph"})
		} else {
			content = append(content, map[string]any{
				"type":    "paragraph",
				"content": []map[string]any{{"type": "text", "text": p}},
			})
		}
	}
	if len(content) == 0 {
		content = append(content, map[string]any{"type": "paragraph"})
	}
	b, _ := json.Marshal(map[string]any{
		"type":    "doc",
		"content": content,
	})
	return json.RawMessage(b)
}

func mustJSON(v any) json.RawMessage {
	b, _ := json.Marshal(v)
	return json.RawMessage(b)
}

// CuratedStarterTemplates returns the 5 built-in TutorGrid Pre-K–12 blueprints.
// Instantiating any template generates fresh UUIDs for all sections and blocks.
func CuratedStarterTemplates() []model.CuratedStarterTemplate {
	// 1. Blank Studio
	blankSec := uuid.MustParse("10000000-0000-4000-8000-000000000001")
	blankTpl := model.CuratedStarterTemplate{
		Slug:                     "blank-studio",
		Title:                    "Blank Lesson Studio",
		Description:              "Clean starting canvas with one introduction section and a rich-text block.",
		Subject:                  "General",
		GradeBand:                "Pre-K – Grade 12",
		DensityMode:              model.DensityMiddle,
		EstimatedDurationMinutes: 40,
		SectionCount:             1,
		Tags:                     []string{"Flexible", "Starter"},
		Snapshot: model.LessonSnapshot{
			Title:                    "Untitled Lesson",
			Description:              "",
			Subject:                  "",
			GradeBand:                "",
			DensityMode:              model.DensityMiddle,
			EstimatedDurationMinutes: intPtr(40),
			InstructionalMeta:        model.InstructionalMeta{}.Normalized(),
			Sections: []model.LessonSection{
				{ID: blankSec, Title: "Introduction", StageTag: stagePtr(model.StageIntroduction), EstimatedMinutes: intPtr(10), Position: 0},
			},
			Blocks: []model.LessonBlock{
				{ID: uuid.New(), SectionID: blankSec, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: DefaultEmptyRichTextPayload()},
			},
		},
	}

	// 2. Early Reading & Phonics (Pre-K – Grade 2)
	phSec1 := uuid.MustParse("20000000-0000-4000-8000-000000000001")
	phSec2 := uuid.MustParse("20000000-0000-4000-8000-000000000002")
	phSec2Sub := uuid.MustParse("20000000-0000-4000-8000-000000000003")
	phSec3 := uuid.MustParse("20000000-0000-4000-8000-000000000004")
	phonicsTpl := model.CuratedStarterTemplate{
		Slug:                     "early-reading-phonics",
		Title:                    "Early Reading & Phonics",
		Description:              "Oral warm-up, phonics word-family table, guided sound blending, and teacher pacing cues.",
		Subject:                  "English Language Arts",
		GradeBand:                "Pre-K – Grade 2",
		DensityMode:              model.DensityEarlyLearners,
		EstimatedDurationMinutes: 35,
		SectionCount:             4,
		Tags:                     []string{"Phonics", "Literacy", "Early Learners"},
		Snapshot: model.LessonSnapshot{
			Title:                    "Short Vowel Sounds & Word Families",
			Description:              "Build early decoding fluency through oral rhyming, visual word families, and read-aloud practice.",
			Subject:                  "English Language Arts",
			GradeBand:                "Grade 1",
			AgeRange:                 "6-7",
			Topic:                    "Phonics & Decoding",
			Subtopics:                []string{"Short Vowels", "CVC Words", "Rhyming"},
			EstimatedDurationMinutes: intPtr(35),
			DensityMode:              model.DensityEarlyLearners,
			InstructionalMeta: model.InstructionalMeta{
				LearningObjectives:  []string{"Blend initial consonant sounds with target rimes to read CVC words aloud."},
				ExpectedOutcomes:    []string{"Learners read 6 of 8 word-family cards accurately."},
				Prerequisites:       []string{"Letter names and basic consonant sounds."},
				TeachingMethodology: "Explicit Phonics (I Do, We Do, You Do)",
				AssessmentCriteria:  []string{"Oral decoding check during closing recap."},
				TeacherPrepNotes:    "Prepare magnetic letters or word cards before starting the session.",
				CurriculumMappings:  []model.CurriculumMapping{},
			}.Normalized(),
			Sections: []model.LessonSection{
				{ID: phSec1, Title: "Oral Rhyme Warm-Up", StageTag: stagePtr(model.StageIntroduction), EstimatedMinutes: intPtr(5), Position: 0},
				{ID: phSec2, Title: "Explore Word Families", StageTag: stagePtr(model.StageExplanation), EstimatedMinutes: intPtr(15), Position: 1},
				{ID: phSec2Sub, ParentSectionID: &phSec2, Title: "Guided Blending Practice", StageTag: stagePtr(model.StageGuidedPractice), EstimatedMinutes: intPtr(10), Position: 0},
				{ID: phSec3, Title: "Read-Aloud Recap", StageTag: stagePtr(model.StageConclusion), EstimatedMinutes: intPtr(5), Position: 2},
			},
			Blocks: []model.LessonBlock{
				{ID: uuid.New(), SectionID: phSec1, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Listen & Clap the Rhyme", "Say each pair of words aloud and ask learners to clap when the endings sound alike: cat / hat, fan / man, sun / dog.")},
				{ID: uuid.New(), SectionID: phSec2, BlockType: model.BlockTypeTable, SchemaVersion: 1, Position: 0, Payload: mustJSON(model.TablePayload{
					Headers: []string{"Beginning Sound", "Word Family", "Blended Word"},
					Rows:    [][]string{{"c", "-at", "cat"}, {"h", "-at", "hat"}, {"f", "-an", "fan"}, {"m", "-an", "man"}},
					Caption: "Starter CVC word-family grid",
				})},
				{ID: uuid.New(), SectionID: phSec2Sub, BlockType: model.BlockTypeTeacherNote, SchemaVersion: 1, Position: 0, Payload: mustJSON(model.TeacherNotePayload{
					NoteType: "pacing",
					Body:     richDocParagraphs("", "Tap one finger per sound (/k/ - /a/ - /t/) before sliding them together. Give extra wait time for emerging decoders."),
				})},
				{ID: uuid.New(), SectionID: phSec3, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Exit Read-Aloud", "Have each learner choose one -at word and one -an word and use it in a short spoken sentence.")},
			},
		},
	}

	// 3. Guided Math Workshop (Grades 3–8)
	mSec1 := uuid.MustParse("30000000-0000-4000-8000-000000000001")
	mSec2 := uuid.MustParse("30000000-0000-4000-8000-000000000002")
	mSec3 := uuid.MustParse("30000000-0000-4000-8000-000000000003")
	mSec4 := uuid.MustParse("30000000-0000-4000-8000-000000000004")
	mathTpl := model.CuratedStarterTemplate{
		Slug:                     "guided-math-workshop",
		Title:                    "Guided Math Workshop",
		Description:              "Number talk, core KaTeX equation, step-by-step worked example, practice, and answer key.",
		Subject:                  "Mathematics",
		GradeBand:                "Grades 3 – 8",
		DensityMode:              model.DensityPrimary,
		EstimatedDurationMinutes: 45,
		SectionCount:             4,
		Tags:                     []string{"Math", "KaTeX", "Worked Example"},
		Snapshot: model.LessonSnapshot{
			Title:                    "Solving Two-Step Linear Equations",
			Description:              "Model inverse operations step-by-step and check solutions by substitution.",
			Subject:                  "Mathematics",
			GradeBand:                "Grades 6-8",
			AgeRange:                 "11-14",
			Topic:                    "Algebraic Equations",
			Subtopics:                []string{"Inverse Operations", "Checking Solutions"},
			EstimatedDurationMinutes: intPtr(45),
			DensityMode:              model.DensityPrimary,
			InstructionalMeta: model.InstructionalMeta{
				LearningObjectives:  []string{"Isolate the unknown variable using inverse operations in the correct order."},
				ExpectedOutcomes:    []string{"Learners solve and verify 4 of 5 two-step equations accurately."},
				Prerequisites:       []string{"One-step equations and integer arithmetic."},
				TeachingMethodology: "Concrete-Pictorial-Abstract + Worked Examples",
				AssessmentCriteria:  []string{"Correct isolation steps and verified substitution check."},
				TeacherPrepNotes:    "Highlight why undoing addition/subtraction first keeps coefficients clean.",
				CurriculumMappings:  []model.CurriculumMapping{},
			}.Normalized(),
			Sections: []model.LessonSection{
				{ID: mSec1, Title: "Number Talk Warm-Up", StageTag: stagePtr(model.StageIntroduction), EstimatedMinutes: intPtr(5), Position: 0},
				{ID: mSec2, Title: "Core Equation Model", StageTag: stagePtr(model.StageExplanation), EstimatedMinutes: intPtr(15), Position: 1},
				{ID: mSec3, Title: "Worked Example & Practice", StageTag: stagePtr(model.StageGuidedPractice), EstimatedMinutes: intPtr(15), Position: 2},
				{ID: mSec4, Title: "Recap & Exit Check", StageTag: stagePtr(model.StageConclusion), EstimatedMinutes: intPtr(10), Position: 3},
			},
			Blocks: []model.LessonBlock{
				{ID: uuid.New(), SectionID: mSec1, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Mental Math Warm-Up", "Ask: \"I think of a number, double it, and add 3 to get 11. What number did I start with?\"")},
				{ID: uuid.New(), SectionID: mSec2, BlockType: model.BlockTypeMathEquation, SchemaVersion: 1, Position: 0, Payload: mustJSON(model.MathEquationPayload{
					Latex:       `ax + b = c \implies x = \frac{c - b}{a}`,
					DisplayMode: "block",
					Caption:     "General two-step linear equation model (a ≠ 0)",
				})},
				{ID: uuid.New(), SectionID: mSec3, BlockType: model.BlockTypeWorkedExample, SchemaVersion: 1, Position: 0, Payload: mustJSON(model.WorkedExamplePayload{
					Prompt: "Solve 2x + 3 = 11 and check your solution.",
					Steps: []model.WorkedExampleStep{
						{Label: "Undo addition", Explanation: "Subtract 3 from both sides to keep the equation balanced.", Latex: "2x + 3 - 3 = 11 - 3 \\implies 2x = 8"},
						{Label: "Undo multiplication", Explanation: "Divide both sides by 2 to isolate x.", Latex: "\\frac{2x}{2} = \\frac{8}{2} \\implies x = 4"},
						{Label: "Verify by substitution", Explanation: "Substitute x = 4 back into the original equation.", Latex: "2(4) + 3 = 8 + 3 = 11"},
					},
					FinalAnswer: "x = 4",
				})},
				{ID: uuid.New(), SectionID: mSec3, BlockType: model.BlockTypeTeacherNote, SchemaVersion: 1, Position: 1, Payload: mustJSON(model.TeacherNotePayload{
					NoteType: "answer_key",
					Body:     richDocParagraphs("", "Extension problems: 3x - 5 = 16 (x = 7); 4y + 2 = 26 (y = 6)."),
				})},
				{ID: uuid.New(), SectionID: mSec4, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Exit Ticket", "Solve 5n - 4 = 21 and write one sentence explaining how you checked your answer.")},
			},
		},
	}

	// 4. 5E Science Inquiry (Grades 3–12)
	s1 := uuid.MustParse("40000000-0000-4000-8000-000000000001")
	s2 := uuid.MustParse("40000000-0000-4000-8000-000000000002")
	s3 := uuid.MustParse("40000000-0000-4000-8000-000000000003")
	s4 := uuid.MustParse("40000000-0000-4000-8000-000000000004")
	s5 := uuid.MustParse("40000000-0000-4000-8000-000000000005")
	scienceTpl := model.CuratedStarterTemplate{
		Slug:                     "5e-science-inquiry",
		Title:                    "5E Science Inquiry",
		Description:              "Structured Engage, Explore (data table), Explain, Elaborate, and Evaluate inquiry cycle.",
		Subject:                  "Science",
		GradeBand:                "Grades 6 – 8",
		DensityMode:              model.DensityMiddle,
		EstimatedDurationMinutes: 50,
		SectionCount:             5,
		Tags:                     []string{"Science", "5E Model", "Inquiry"},
		Snapshot: model.LessonSnapshot{
			Title:                    "Investigating Energy Transfer & Heat",
			Description:              "Observe conduction across materials, log experimental measurements, and connect evidence to particle motion.",
			Subject:                  "Science",
			GradeBand:                "Grades 6-8",
			AgeRange:                 "11-14",
			Topic:                    "Thermal Energy",
			Subtopics:                []string{"Conduction", "Conductors vs. Insulators"},
			EstimatedDurationMinutes: intPtr(50),
			DensityMode:              model.DensityMiddle,
			InstructionalMeta: model.InstructionalMeta{
				LearningObjectives:  []string{"Compare thermal conductivity across everyday materials using evidence from a controlled test."},
				ExpectedOutcomes:    []string{"Learners write a Claim-Evidence-Reasoning explanation of conduction."},
				Prerequisites:       []string{"States of matter and temperature measurement."},
				TeachingMethodology: "5E Science Inquiry",
				AssessmentCriteria:  []string{"Accurate data log and evidence-backed CER conclusion."},
				TeacherPrepNotes:    "Review hot-water safety guidelines before the Explore phase.",
				CurriculumMappings:  []model.CurriculumMapping{},
			}.Normalized(),
			Sections: []model.LessonSection{
				{ID: s1, Title: "Engage — Driving Phenomenon", StageTag: stagePtr(model.StageIntroduction), EstimatedMinutes: intPtr(8), Position: 0},
				{ID: s2, Title: "Explore — Observation Log", StageTag: stagePtr(model.StageDemonstration), EstimatedMinutes: intPtr(15), Position: 1},
				{ID: s3, Title: "Explain — Particle Model", StageTag: stagePtr(model.StageExplanation), EstimatedMinutes: intPtr(12), Position: 2},
				{ID: s4, Title: "Elaborate — Real-World Design", StageTag: stagePtr(model.StageIndependentPractice), EstimatedMinutes: intPtr(10), Position: 3},
				{ID: s5, Title: "Evaluate — CER Synthesis", StageTag: stagePtr(model.StageAssessment), EstimatedMinutes: intPtr(5), Position: 4},
			},
			Blocks: []model.LessonBlock{
				{ID: uuid.New(), SectionID: s1, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Why Does Metal Feel Colder Than Wood?", "Present two spoons at room temperature—one metal and one wooden—and collect initial predictions.")},
				{ID: uuid.New(), SectionID: s2, BlockType: model.BlockTypeTable, SchemaVersion: 1, Position: 0, Payload: mustJSON(model.TablePayload{
					Headers: []string{"Material", "Start Temp (°C)", "After 3 Min (°C)", "Observation"},
					Rows:    [][]string{{"Aluminum", "22", "", ""}, {"Wood", "22", "", ""}, {"Plastic", "22", "", ""}},
					Caption: "Thermal transfer observation table",
				})},
				{ID: uuid.New(), SectionID: s3, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Thermal Conduction", "Faster-moving particles transfer kinetic energy to neighboring particles through collisions. Metals conduct rapidly because of free electrons.")},
				{ID: uuid.New(), SectionID: s4, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Design Challenge", "Sketch an insulated lunch container labeling which materials act as conductors and which act as insulators.")},
				{ID: uuid.New(), SectionID: s5, BlockType: model.BlockTypeTeacherNote, SchemaVersion: 1, Position: 0, Payload: mustJSON(model.TeacherNotePayload{
					NoteType: "differentiation",
					Body:     richDocParagraphs("", "Provide sentence frames ('My claim is..., supported by...') for learners needing writing scaffolds."),
				})},
			},
		},
	}

	// 5. STEM & CS Coding Lab (Grades 9–12)
	c1 := uuid.MustParse("50000000-0000-4000-8000-000000000001")
	c2 := uuid.MustParse("50000000-0000-4000-8000-000000000002")
	c3 := uuid.MustParse("50000000-0000-4000-8000-000000000003")
	c4 := uuid.MustParse("50000000-0000-4000-8000-000000000004")
	codingTpl := model.CuratedStarterTemplate{
		Slug:                     "stem-coding-lab",
		Title:                    "STEM & CS Coding Lab",
		Description:              "High-school computer science studio combining syntax-highlighted code, KaTeX complexity analysis, and lab exercises.",
		Subject:                  "Computer Science",
		GradeBand:                "Grades 9 – 12",
		DensityMode:              model.DensityHighSchool,
		EstimatedDurationMinutes: 55,
		SectionCount:             4,
		Tags:                     []string{"Computer Science", "Python", "High School"},
		Snapshot: model.LessonSnapshot{
			Title:                    "Binary Search & Logarithmic Complexity",
			Description:              "Trace iterative binary search, analyze O(log n) step bounds, and handle edge-case inputs.",
			Subject:                  "Computer Science",
			GradeBand:                "Grades 9-12",
			AgeRange:                 "15-18",
			Topic:                    "Searching Algorithms",
			Subtopics:                []string{"Binary Search", "Invariants", "Time Complexity"},
			EstimatedDurationMinutes: intPtr(55),
			DensityMode:              model.DensityHighSchool,
			InstructionalMeta: model.InstructionalMeta{
				LearningObjectives:  []string{"Implement iterative binary search and justify its O(log n) worst-case runtime."},
				ExpectedOutcomes:    []string{"Learners trace loop invariants and pass boundary test cases (empty, single-item, missing target)."},
				Prerequisites:       []string{"Arrays/lists, while loops, and integer division."},
				TeachingMethodology: "Code Walkthrough + Trace Table + Lab Challenge",
				AssessmentCriteria:  []string{"Correct handling of low <= high boundary and no infinite loops."},
				TeacherPrepNotes:    "Emphasize precondition: input list MUST be sorted before running binary search.",
				CurriculumMappings:  []model.CurriculumMapping{},
			}.Normalized(),
			Sections: []model.LessonSection{
				{ID: c1, Title: "Problem Framing", StageTag: stagePtr(model.StageIntroduction), EstimatedMinutes: intPtr(10), Position: 0},
				{ID: c2, Title: "Iterative Implementation", StageTag: stagePtr(model.StageDemonstration), EstimatedMinutes: intPtr(15), Position: 1},
				{ID: c3, Title: "Complexity & Comparison", StageTag: stagePtr(model.StageExplanation), EstimatedMinutes: intPtr(10), Position: 2},
				{ID: c4, Title: "Independent Lab Task", StageTag: stagePtr(model.StageIndependentPractice), EstimatedMinutes: intPtr(20), Position: 3},
			},
			Blocks: []model.LessonBlock{
				{ID: uuid.New(), SectionID: c1, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Searching Sorted Data Efficiently", "If a sorted catalog contains 1,000,000 entries, linear scan may inspect every record—how many halving steps does binary search need?")},
				{ID: uuid.New(), SectionID: c2, BlockType: model.BlockTypeCodeSnippet, SchemaVersion: 1, Position: 0, Payload: mustJSON(model.CodeSnippetPayload{
					Language:        "python",
					Filename:        "binary_search.py",
					ShowLineNumbers: true,
					Code:            "def binary_search(nums: list[int], target: int) -> int:\n    low, high = 0, len(nums) - 1\n    while low <= high:\n        mid = low + (high - low) // 2\n        if nums[mid] == target:\n            return mid\n        if nums[mid] < target:\n            low = mid + 1\n        else:\n            high = mid - 1\n    return -1",
				})},
				{ID: uuid.New(), SectionID: c3, BlockType: model.BlockTypeMathEquation, SchemaVersion: 1, Position: 0, Payload: mustJSON(model.MathEquationPayload{
					Latex:       `T(n) = T\!\left(\frac{n}{2}\right) + O(1) \implies T(n) = O(\log_2 n)`,
					DisplayMode: "block",
					Caption:     "Recurrence relation for binary search",
				})},
				{ID: uuid.New(), SectionID: c3, BlockType: model.BlockTypeTable, SchemaVersion: 1, Position: 1, Payload: mustJSON(model.TablePayload{
					Headers: []string{"Algorithm", "Precondition", "Worst-Case Time", "Space"},
					Rows: [][]string{
						{"Linear Search", "None", "O(n)", "O(1)"},
						{"Binary Search (Iterative)", "Sorted input", "O(log n)", "O(1)"},
					},
					Caption: "Search algorithm tradeoffs",
				})},
				{ID: uuid.New(), SectionID: c4, BlockType: model.BlockTypeRichText, SchemaVersion: 1, Position: 0, Payload: richDocParagraphs("Lab Extension", "Modify binary_search to return the first (leftmost) occurrence when the sorted list contains duplicate values.")},
				{ID: uuid.New(), SectionID: c4, BlockType: model.BlockTypeTeacherNote, SchemaVersion: 1, Position: 1, Payload: mustJSON(model.TeacherNotePayload{
					NoteType: "differentiation",
					Body:     richDocParagraphs("", "Hint for stuck students: when nums[mid] == target, record mid as a candidate answer and continue searching the left half (high = mid - 1)."),
				})},
			},
		},
	}

	return []model.CuratedStarterTemplate{blankTpl, phonicsTpl, mathTpl, scienceTpl, codingTpl}
}

func FindCuratedTemplateBySlug(slug string) (model.CuratedStarterTemplate, bool) {
	for _, t := range CuratedStarterTemplates() {
		if t.Slug == slug {
			return t, true
		}
	}
	return model.CuratedStarterTemplate{}, false
}
