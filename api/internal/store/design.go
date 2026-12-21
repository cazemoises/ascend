package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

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
}

// DesignProgress is where one student is in a case's four steps.
type DesignProgress struct {
	Marked       bool   `json:"marked"`
	ModelStatus  string `json:"model_status"` // none | draft | submitted
	Solved       bool   `json:"solved"`
	ReviewsGiven int    `json:"reviews_given"`
}

type DesignCaseSummary struct {
	Slug        string         `json:"slug"`
	Title       string         `json:"title"`
	Summary     string         `json:"summary"`
	ChallengeID *string        `json:"challenge_id"`
	Progress    DesignProgress `json:"progress"`
}

func (s *Store) ListDesignCases(ctx context.Context, userID string) ([]DesignCaseSummary, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT dc.slug, dc.title, dc.summary, dc.challenge_id,
		       EXISTS(SELECT 1 FROM design_marks m WHERE m.case_id = dc.id AND m.student_id = NULLIF($1, '')::uuid),
		       COALESCE((SELECT CASE WHEN dm.submitted_at IS NULL THEN 'draft' ELSE 'submitted' END
		                   FROM design_models dm WHERE dm.case_id = dc.id AND dm.student_id = NULLIF($1, '')::uuid), 'none'),
		       COALESCE(`+solvedExpr("dc.challenge_id", 1)+`, false),
		       (SELECT count(*) FROM design_reviews r JOIN design_models dm ON dm.id = r.model_id
		         WHERE dm.case_id = dc.id AND r.reviewer_id = NULLIF($1, '')::uuid)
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
			&c.Progress.Marked, &c.Progress.ModelStatus, &c.Progress.Solved, &c.Progress.ReviewsGiven); err != nil {
			return nil, fmt.Errorf("scan design case: %w", err)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) GetDesignCase(ctx context.Context, slug string) (DesignCase, error) {
	var c DesignCase
	var concepts, rules []byte
	err := s.db.QueryRowContext(ctx, `
		SELECT id, slug, title, summary, context, concepts, rules, challenge_id, ordinal
		  FROM design_cases WHERE slug = $1 AND published`, slug,
	).Scan(&c.ID, &c.Slug, &c.Title, &c.Summary, &c.Context, &concepts, &rules, &c.ChallengeID, &c.Ordinal)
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

type DesignReview struct {
	ID            string    `json:"id"`
	ReviewerEmail string    `json:"reviewer_email"`
	Body          string    `json:"body"`
	CreatedAt     time.Time `json:"created_at"`
}

type DesignModel struct {
	ID          string          `json:"id"`
	AuthorEmail string          `json:"author_email"`
	Model       json.RawMessage `json:"model"`
	SubmittedAt *time.Time      `json:"submitted_at"`
	UpdatedAt   time.Time       `json:"updated_at"`
	Reviews     []DesignReview  `json:"reviews"`
}

// GetDesignModel returns the student's own model with the reviews it got,
// or ErrNotFound when they haven't started one.
func (s *Store) GetDesignModel(ctx context.Context, caseID, userID string) (DesignModel, error) {
	var m DesignModel
	err := s.db.QueryRowContext(ctx, `
		SELECT dm.id, u.email, dm.model, dm.submitted_at, dm.updated_at
		  FROM design_models dm JOIN users u ON u.id = dm.student_id
		 WHERE dm.case_id = $1 AND dm.student_id = $2`, caseID, userID,
	).Scan(&m.ID, &m.AuthorEmail, &m.Model, &m.SubmittedAt, &m.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return DesignModel{}, ErrNotFound
	}
	if err != nil {
		return DesignModel{}, fmt.Errorf("get design model: %w", err)
	}
	reviews, err := s.designReviews(ctx, []string{m.ID})
	if err != nil {
		return DesignModel{}, err
	}
	m.Reviews = reviews[m.ID]
	return m, nil
}

// SaveDesignModel upserts the student's model. submit marks it as sent for
// review; once sent it stays sent, and later edits update what peers see.
func (s *Store) SaveDesignModel(ctx context.Context, caseID, userID string, model json.RawMessage, submit bool) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO design_models (case_id, student_id, model, submitted_at)
		VALUES ($1, $2, $3, CASE WHEN $4 THEN now() END)
		ON CONFLICT (case_id, student_id) DO UPDATE
		   SET model = EXCLUDED.model, updated_at = now(),
		       submitted_at = COALESCE(design_models.submitted_at, EXCLUDED.submitted_at)`,
		caseID, userID, []byte(model), submit)
	if err != nil {
		return fmt.Errorf("save design model: %w", err)
	}
	return nil
}

// ListPeerDesignModels returns the submitted models of everyone but the
// viewer, with their reviews. A student must have submitted their own model
// first, so nobody copies before thinking; teachers see everything.
func (s *Store) ListPeerDesignModels(ctx context.Context, caseID, viewerID string, teacher bool) ([]DesignModel, error) {
	if !teacher {
		var submitted bool
		err := s.db.QueryRowContext(ctx, `
			SELECT EXISTS(SELECT 1 FROM design_models WHERE case_id = $1 AND student_id = $2 AND submitted_at IS NOT NULL)`,
			caseID, viewerID).Scan(&submitted)
		if err != nil {
			return nil, fmt.Errorf("check own design model: %w", err)
		}
		if !submitted {
			return nil, ErrForbidden
		}
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT dm.id, u.email, dm.model, dm.submitted_at, dm.updated_at
		  FROM design_models dm JOIN users u ON u.id = dm.student_id
		 WHERE dm.case_id = $1 AND dm.submitted_at IS NOT NULL AND dm.student_id <> $2
		 ORDER BY dm.submitted_at`, caseID, viewerID)
	if err != nil {
		return nil, fmt.Errorf("query peer design models: %w", err)
	}
	defer rows.Close()
	models := []DesignModel{}
	ids := []string{}
	for rows.Next() {
		var m DesignModel
		if err := rows.Scan(&m.ID, &m.AuthorEmail, &m.Model, &m.SubmittedAt, &m.UpdatedAt); err != nil {
			return nil, fmt.Errorf("scan peer design model: %w", err)
		}
		models = append(models, m)
		ids = append(ids, m.ID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	reviews, err := s.designReviews(ctx, ids)
	if err != nil {
		return nil, err
	}
	for i := range models {
		models[i].Reviews = reviews[models[i].ID]
	}
	return models, nil
}

func (s *Store) designReviews(ctx context.Context, modelIDs []string) (map[string][]DesignReview, error) {
	out := make(map[string][]DesignReview, len(modelIDs))
	for _, id := range modelIDs {
		out[id] = []DesignReview{}
	}
	if len(modelIDs) == 0 {
		return out, nil
	}
	ids, _ := json.Marshal(modelIDs)
	rows, err := s.db.QueryContext(ctx, `
		SELECT r.model_id, r.id, u.email, r.body, r.created_at
		  FROM design_reviews r JOIN users u ON u.id = r.reviewer_id
		 WHERE r.model_id IN (SELECT jsonb_array_elements_text($1::jsonb)::uuid)
		 ORDER BY r.created_at`, ids)
	if err != nil {
		return nil, fmt.Errorf("query design reviews: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var modelID string
		var r DesignReview
		if err := rows.Scan(&modelID, &r.ID, &r.ReviewerEmail, &r.Body, &r.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan design review: %w", err)
		}
		out[modelID] = append(out[modelID], r)
	}
	return out, rows.Err()
}

// AddDesignReview records a comment on a submitted model. Students may only
// review others' models, and only after submitting their own for the same
// case; teachers may comment on any submitted model.
func (s *Store) AddDesignReview(ctx context.Context, modelID, reviewerID string, teacher bool, body string) (DesignReview, error) {
	var caseID, authorID string
	var submitted bool
	err := s.db.QueryRowContext(ctx,
		`SELECT case_id, student_id, submitted_at IS NOT NULL FROM design_models WHERE id = $1`, modelID,
	).Scan(&caseID, &authorID, &submitted)
	if errors.Is(err, sql.ErrNoRows) || (err == nil && !submitted) {
		return DesignReview{}, ErrNotFound
	}
	if err != nil {
		return DesignReview{}, fmt.Errorf("get reviewed model: %w", err)
	}
	if authorID == reviewerID {
		return DesignReview{}, ErrForbidden
	}
	if !teacher {
		var own bool
		if err := s.db.QueryRowContext(ctx, `
			SELECT EXISTS(SELECT 1 FROM design_models WHERE case_id = $1 AND student_id = $2 AND submitted_at IS NOT NULL)`,
			caseID, reviewerID).Scan(&own); err != nil {
			return DesignReview{}, fmt.Errorf("check reviewer model: %w", err)
		}
		if !own {
			return DesignReview{}, ErrForbidden
		}
	}
	var r DesignReview
	err = s.db.QueryRowContext(ctx, `
		WITH ins AS (
		  INSERT INTO design_reviews (model_id, reviewer_id, body) VALUES ($1, $2, $3)
		  RETURNING id, reviewer_id, body, created_at)
		SELECT ins.id, u.email, ins.body, ins.created_at FROM ins JOIN users u ON u.id = ins.reviewer_id`,
		modelID, reviewerID, body,
	).Scan(&r.ID, &r.ReviewerEmail, &r.Body, &r.CreatedAt)
	if err != nil {
		return DesignReview{}, fmt.Errorf("insert design review: %w", err)
	}
	return r, nil
}
