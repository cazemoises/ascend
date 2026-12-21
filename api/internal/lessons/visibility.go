package lessons

import (
	"context"
	"database/sql"
	"fmt"
)

// VisibilityStore keeps the teacher's per-lesson choice of whether students
// see it, overriding the schedule rule. Lessons without a row follow the
// schedule.
type VisibilityStore interface {
	Overrides(ctx context.Context) (map[string]bool, error)
	// Set records visible for lessonID; nil clears the choice so the lesson
	// goes back to following the schedule.
	Set(ctx context.Context, lessonID string, visible *bool) error
}

// PGVisibility stores choices in the lesson_visibility table (migration
// 000030).
type PGVisibility struct{ db *sql.DB }

func NewPGVisibility(db *sql.DB) *PGVisibility { return &PGVisibility{db: db} }

func (p *PGVisibility) Overrides(ctx context.Context) (map[string]bool, error) {
	rows, err := p.db.QueryContext(ctx, `SELECT lesson_id, visible FROM lesson_visibility`)
	if err != nil {
		return nil, fmt.Errorf("query lesson visibility: %w", err)
	}
	defer rows.Close()
	out := make(map[string]bool)
	for rows.Next() {
		var id string
		var visible bool
		if err := rows.Scan(&id, &visible); err != nil {
			return nil, fmt.Errorf("scan lesson visibility: %w", err)
		}
		out[id] = visible
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate lesson visibility: %w", err)
	}
	return out, nil
}

func (p *PGVisibility) Set(ctx context.Context, lessonID string, visible *bool) error {
	if visible == nil {
		if _, err := p.db.ExecContext(ctx, `DELETE FROM lesson_visibility WHERE lesson_id = $1`, lessonID); err != nil {
			return fmt.Errorf("clear lesson visibility: %w", err)
		}
		return nil
	}
	_, err := p.db.ExecContext(ctx, `
		INSERT INTO lesson_visibility (lesson_id, visible, updated_at)
		VALUES ($1, $2, now())
		ON CONFLICT (lesson_id) DO UPDATE SET visible = EXCLUDED.visible, updated_at = now()`,
		lessonID, *visible)
	if err != nil {
		return fmt.Errorf("set lesson visibility: %w", err)
	}
	return nil
}
