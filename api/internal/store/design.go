package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/caze/ascend/api/internal/design"
)

// ErrForbidden is returned when the caller may not do this to the resource
// (e.g. reviewing their own model, or peeking at peers before submitting).
var ErrForbidden = errors.New("forbidden")

// DesignCase is a design-journey case. Concepts carry the accepted kinds,
// so handlers must strip them before showing a case to a student who
// hasn't checked their classification yet.
type DesignCase struct {
	ID          string           `json:"id"`
	Slug        string           `json:"slug"`
	Title       string           `json:"title"`
	Summary     string           `json:"summary"`
	Context     string           `json:"context"`
	Concepts    []design.Concept `json:"concepts"`
	Rules       []design.Rule    `json:"rules"`
	ChallengeID *string          `json:"challenge_id"`
	Ordinal     int              `json:"ordinal"`
	// Exercise and ReferenceCode are the answer key; handlers decide what a
	// student may see of them.
	Exercise      design.Exercise `json:"-"`
	ReferenceCode string          `json:"-"`
}

// DesignProgress says which of a case's four steps one student finished.
type DesignProgress struct {
	Marked  bool `json:"marked"`
	Built   bool `json:"built"`
	Guarded bool `json:"guarded"`
	Solved  bool `json:"solved"`
}

type DesignCaseSummary struct {
	Slug        string         `json:"slug"`
	Title       string         `json:"title"`
	Summary     string         `json:"summary"`
	ChallengeID *string        `json:"challenge_id"`
	Progress    DesignProgress `json:"progress"`
}

// stepDoneExpr is a boolean expression: did the viewer ($1) solve every item
// the case has under that key of its exercise?
func stepDoneExpr(step, items string) string {
	return fmt.Sprintf(`COALESCE(jsonb_array_length(dc.exercise->'%[2]s'), 0) > 0 AND
		       (SELECT count(*) FROM design_answers a
		         WHERE a.case_id = dc.id AND a.student_id = NULLIF($1, '')::uuid AND a.step = '%[1]s' AND a.solved)
		       >= COALESCE(jsonb_array_length(dc.exercise->'%[2]s'), 0)`, step, items)
}

func (s *Store) ListDesignCases(ctx context.Context, userID string) ([]DesignCaseSummary, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT dc.slug, dc.title, dc.summary, dc.challenge_id,
		       EXISTS(SELECT 1 FROM design_marks m WHERE m.case_id = dc.id AND m.student_id = NULLIF($1, '')::uuid),
		       `+stepDoneExpr("montar", "pieces")+`,
		       `+stepDoneExpr("proteger", "decisions")+`,
		       COALESCE(`+solvedExpr("dc.challenge_id", 1)+`, false)
		  FROM design_cases dc
		 WHERE dc.published
		 ORDER BY dc.ordinal, dc.created_at`, userID)
	if err != nil {
		return nil, fmt.Errorf("query design cases: %w", err)
	}
	defer rows.Close()
	out := []DesignCaseSummary{}
	for rows.Next() {
		var c DesignCaseSummary
		if err := rows.Scan(&c.Slug, &c.Title, &c.Summary, &c.ChallengeID,
			&c.Progress.Marked, &c.Progress.Built, &c.Progress.Guarded, &c.Progress.Solved); err != nil {
			return nil, fmt.Errorf("scan design case: %w", err)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) GetDesignCase(ctx context.Context, slug string) (DesignCase, error) {
	var c DesignCase
	var concepts, rules, exercise []byte
	err := s.db.QueryRowContext(ctx, `
		SELECT id, slug, title, summary, context, concepts, rules, challenge_id, ordinal, exercise, reference_code
		  FROM design_cases WHERE slug = $1 AND published`, slug,
	).Scan(&c.ID, &c.Slug, &c.Title, &c.Summary, &c.Context, &concepts, &rules, &c.ChallengeID, &c.Ordinal, &exercise, &c.ReferenceCode)
	if errors.Is(err, sql.ErrNoRows) {
		return DesignCase{}, ErrNotFound
	}
	if err != nil {
		return DesignCase{}, fmt.Errorf("get design case: %w", err)
	}
	if err := json.Unmarshal(concepts, &c.Concepts); err != nil {
		return DesignCase{}, fmt.Errorf("decode concepts: %w", err)
	}
	if err := json.Unmarshal(rules, &c.Rules); err != nil {
		return DesignCase{}, fmt.Errorf("decode rules: %w", err)
	}
	if err := json.Unmarshal(exercise, &c.Exercise); err != nil {
		return DesignCase{}, fmt.Errorf("decode exercise: %w", err)
	}
	return c, nil
}

// GetDesignMarks returns the student's classification, or nil when there is
// none yet.
func (s *Store) GetDesignMarks(ctx context.Context, caseID, userID string) (map[string]string, error) {
	var raw []byte
	err := s.db.QueryRowContext(ctx,
		`SELECT marks FROM design_marks WHERE case_id = $1 AND student_id = $2`, caseID, userID).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("get design marks: %w", err)
	}
	marks := map[string]string{}
	if err := json.Unmarshal(raw, &marks); err != nil {
		return nil, fmt.Errorf("decode design marks: %w", err)
	}
	return marks, nil
}

func (s *Store) SaveDesignMarks(ctx context.Context, caseID, userID string, marks map[string]string) error {
	raw, err := json.Marshal(marks)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `
		INSERT INTO design_marks (case_id, student_id, marks) VALUES ($1, $2, $3)
		ON CONFLICT (case_id, student_id) DO UPDATE SET marks = EXCLUDED.marks, updated_at = now()`,
		caseID, userID, raw)
	if err != nil {
		return fmt.Errorf("save design marks: %w", err)
	}
	return nil
}

// GetDesignAnswers returns the student's answers keyed by step, then item.
func (s *Store) GetDesignAnswers(ctx context.Context, caseID, userID string) (map[string]map[string]design.Answer, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT step, item, solved, misses FROM design_answers WHERE case_id = $1 AND student_id = $2`, caseID, userID)
	if err != nil {
		return nil, fmt.Errorf("query design answers: %w", err)
	}
	defer rows.Close()
	out := map[string]map[string]design.Answer{}
	for rows.Next() {
		var step, item string
		var a design.Answer
		if err := rows.Scan(&step, &item, &a.Solved, &a.Misses); err != nil {
			return nil, fmt.Errorf("scan design answer: %w", err)
		}
		if out[step] == nil {
			out[step] = map[string]design.Answer{}
		}
		out[step][item] = a
	}
	return out, rows.Err()
}

// SaveDesignAnswer records one try. Once an item is solved it stays solved
// and later tries don't count.
func (s *Store) SaveDesignAnswer(ctx context.Context, caseID, userID, step, item string, correct bool) error {
	misses := 1
	if correct {
		misses = 0
	}
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO design_answers (case_id, student_id, step, item, solved, misses) VALUES ($1, $2, $3, $4, $5, $6)
		ON CONFLICT (case_id, student_id, step, item) DO UPDATE
		   SET solved = EXCLUDED.solved, misses = design_answers.misses + EXCLUDED.misses, updated_at = now()
		 WHERE NOT design_answers.solved`,
		caseID, userID, step, item, correct, misses)
	if err != nil {
		return fmt.Errorf("save design answer: %w", err)
	}
	return nil
}

// ResetDesignAnswers clears a step so the student can redo it.
func (s *Store) ResetDesignAnswers(ctx context.Context, caseID, userID, step string) error {
	if _, err := s.db.ExecContext(ctx,
		`DELETE FROM design_answers WHERE case_id = $1 AND student_id = $2 AND step = $3`, caseID, userID, step); err != nil {
		return fmt.Errorf("reset design answers: %w", err)
	}
	return nil
}
