package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/lib/pq"
)

type Submission struct {
	IsTestRun    bool    `json:"is_test_run"`
	ID           string  `json:"id"`
	ChallengeID  string  `json:"challenge_id"`
	Language     string  `json:"language"`
	SourceCode   string  `json:"source_code"`
	Status       string  `json:"status"`
	ExecTimeMs   *int    `json:"exec_time_ms"`
	MemoryPeakMb *int    `json:"memory_peak_mb"`
	Stderr       *string `json:"stderr"`
	// Stdout/ExpectedOutput are only populated on a wrong_answer verdict —
	// the failing case's actual vs. expected output, for the result page's
	// diff display. NULL for every other verdict, and for submissions
	// judged before these columns existed.
	Stdout         *string `json:"stdout"`
	ExpectedOutput *string `json:"expected_output"`
	// FailedInput is the failing case's input, only ever non-NULL when that
	// case is a sample (FailedIsSample true) — a hidden case's input is
	// never written to this column at all, so there's nothing here to leak
	// regardless of what the frontend renders. FailedIsSample distinguishes
	// "hidden case" (false) from "submission predates this column" (NULL);
	// both otherwise look like an absent FailedInput.
	FailedInput    *string `json:"failed_input"`
	FailedIsSample *bool   `json:"failed_is_sample"`
	// Nullable "X of Y test cases passed"; NULL for submissions judged before
	// the counts existed, or that failed before the worker ran a single case.
	PassedCount    *int `json:"passed_count"`
	TotalTestCases *int `json:"total_test_cases"`
	// Challenge budgets, joined in for "120ms / 2000ms" style displays.
	TimeLimitMs   int       `json:"time_limit_ms"`
	MemoryLimitMb int       `json:"memory_limit_mb"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type CreateSubmissionRequest struct {
	ChallengeID string
	UserID      string
	Language    string
	SourceCode  string
	// IsTestRun is derived server-side from the caller's JWT role — never
	// trust this from client input.
	IsTestRun bool
}

// ErrLanguageMismatch means the submission's language doesn't match what the
// challenge accepts: a SQL-only challenge (language='sql') requires a 'sql'
// submission, and a multi-language challenge (language IS NULL) can't take a
// 'sql' one, since only SQL-only challenges carry the sql_schema a SQL
// submission needs to run against.
var ErrLanguageMismatch = errors.New("language mismatch")

func languageAllowed(challengeLanguage sql.NullString, submissionLanguage string) bool {
	if challengeLanguage.Valid {
		return submissionLanguage == challengeLanguage.String
	}
	return submissionLanguage != "sql"
}

func (s *Store) CreateSubmission(ctx context.Context, req CreateSubmissionRequest) (Submission, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Submission{}, err
	}
	defer tx.Rollback()

	var challengeLanguage sql.NullString
	if err := tx.QueryRowContext(ctx,
		`SELECT language FROM challenges WHERE id = $1`, req.ChallengeID,
	).Scan(&challengeLanguage); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Submission{}, ErrNotFound
		}
		return Submission{}, err
	}
	if !languageAllowed(challengeLanguage, req.Language) {
		return Submission{}, ErrLanguageMismatch
	}

	var sub Submission
	err = tx.QueryRowContext(ctx,
		`INSERT INTO submissions (challenge_id, user_id, language, source_code, is_test_run)
		 VALUES ($1, NULLIF($2, '')::uuid, $3, $4, $5)
		 RETURNING id, challenge_id, language, source_code, status, created_at, updated_at`,
		req.ChallengeID, req.UserID, req.Language, req.SourceCode, req.IsTestRun,
	).Scan(&sub.ID, &sub.ChallengeID, &sub.Language, &sub.SourceCode,
		&sub.Status, &sub.CreatedAt, &sub.UpdatedAt)
	if err != nil {
		if pqErr, ok := err.(*pq.Error); ok && pqErr.Code == "23503" {
			return Submission{}, ErrNotFound
		}
		return Submission{}, err
	}

	if err := tx.Commit(); err != nil {
		return Submission{}, err
	}

	if s.rdb != nil {
		payload, _ := json.Marshal(map[string]string{
			"submission_id": sub.ID,
			"challenge_id":  sub.ChallengeID,
		})
		if err := s.rdb.RPush(ctx, "submissions", payload).Err(); err != nil {
			return Submission{}, fmt.Errorf("enqueue submission: %w", err)
		}
	}

	return sub, nil
}

func (s *Store) GetSubmission(ctx context.Context, id string) (Submission, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT s.id, s.challenge_id, s.language, s.source_code, s.status,
		        s.exec_time_ms, s.memory_peak_mb, s.stderr, s.stdout, s.expected_output,
		        s.failed_input, s.failed_is_sample,
		        s.passed_count, s.total_test_cases,
		        c.time_limit_ms, c.memory_limit_mb,
		        s.created_at, s.updated_at, s.is_test_run
		 FROM submissions s
		 JOIN challenges c ON c.id = s.challenge_id
		 WHERE s.id = $1`, id)
	var sub Submission
	if err := row.Scan(&sub.ID, &sub.ChallengeID, &sub.Language, &sub.SourceCode, &sub.Status,
		&sub.ExecTimeMs, &sub.MemoryPeakMb, &sub.Stderr, &sub.Stdout, &sub.ExpectedOutput,
		&sub.FailedInput, &sub.FailedIsSample,
		&sub.PassedCount, &sub.TotalTestCases,
		&sub.TimeLimitMs, &sub.MemoryLimitMb,
		&sub.CreatedAt, &sub.UpdatedAt, &sub.IsTestRun); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Submission{}, ErrNotFound
		}
		return Submission{}, err
	}
	return sub, nil
}

func (s *Store) OwnsSubmission(ctx context.Context, id, userID string) (bool, error) {
	var owned bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM submissions WHERE id=$1 AND user_id=$2)`, id, userID).Scan(&owned)
	return owned, err
}

type SubmissionSummary struct {
	ID        string    `json:"id"`
	Status    string    `json:"status"`
	Language  string    `json:"language"`
	IsTestRun bool      `json:"is_test_run"`
	CreatedAt time.Time `json:"created_at"`
}

func (s *Store) ListRecentSubmissions(ctx context.Context, challengeID, userID string, limit int) ([]SubmissionSummary, error) {
	var exists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM challenges WHERE id = $1)`, challengeID).Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrNotFound
	}

	rows, err := s.db.QueryContext(ctx,
		`SELECT id, status, language, is_test_run, created_at FROM submissions
		 WHERE challenge_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT $3`,
		challengeID, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	summaries := make([]SubmissionSummary, 0)
	for rows.Next() {
		var ss SubmissionSummary
		if err := rows.Scan(&ss.ID, &ss.Status, &ss.Language, &ss.IsTestRun, &ss.CreatedAt); err != nil {
			return nil, err
		}
		summaries = append(summaries, ss)
	}
	return summaries, rows.Err()
}

type UserSubmission struct {
	ID             string    `json:"id"`
	ChallengeID    string    `json:"challenge_id"`
	ChallengeTitle string    `json:"challenge_title"`
	Language       string    `json:"language"`
	Status         string    `json:"status"`
	IsTestRun      bool      `json:"is_test_run"`
	CreatedAt      time.Time `json:"created_at"`
	PassedCount    *int      `json:"passed_count"`
	TotalTestCases *int      `json:"total_test_cases"`
}

// ListUserSubmissions returns the newest submissions for a user using keyset
// pagination: pass the created_at and id of the last row from the previous
// page (both nil/empty for the first page).
func (s *Store) ListUserSubmissions(ctx context.Context, userID string, limit int, beforeCreatedAt *time.Time, beforeID *string) ([]UserSubmission, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT s.id, s.challenge_id, c.title, s.language, s.status, s.is_test_run, s.created_at,
		        s.passed_count, s.total_test_cases
		 FROM submissions s
		 JOIN challenges c ON c.id = s.challenge_id
		 WHERE s.user_id = $1
		   AND ($2::timestamptz IS NULL OR $3::uuid IS NULL
		        OR (s.created_at, s.id) < ($2::timestamptz, $3::uuid))
		 ORDER BY s.created_at DESC, s.id DESC
		 LIMIT $4`,
		userID, beforeCreatedAt, beforeID, limit)
	if err != nil {
		return nil, fmt.Errorf("list user submissions: %w", err)
	}
	defer rows.Close()

	subs := make([]UserSubmission, 0)
	for rows.Next() {
		var us UserSubmission
		if err := rows.Scan(&us.ID, &us.ChallengeID, &us.ChallengeTitle, &us.Language, &us.Status, &us.IsTestRun, &us.CreatedAt, &us.PassedCount, &us.TotalTestCases); err != nil {
			return nil, fmt.Errorf("scan user submission: %w", err)
		}
		subs = append(subs, us)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate user submissions: %w", err)
	}
	return subs, nil
}

// LastSubmissionCode is the minimal shape the challenge workspace needs to
// restore a student's most recent attempt at a challenge into the editor.
type LastSubmissionCode struct {
	Language   string `json:"language"`
	SourceCode string `json:"source_code"`
	// CreatedAt lets the editor tell an older draft from a newer one.
	CreatedAt time.Time `json:"created_at"`
}

// GetLastSubmission returns userID's newest submission for challengeID
// (across every language they've tried), or ErrNotFound if they've never
// submitted to it.
func (s *Store) GetLastSubmission(ctx context.Context, userID, challengeID string) (LastSubmissionCode, error) {
	var last LastSubmissionCode
	err := s.db.QueryRowContext(ctx,
		`SELECT language, source_code, created_at FROM submissions
		 WHERE user_id = $1 AND challenge_id = $2
		 ORDER BY created_at DESC LIMIT 1`,
		userID, challengeID,
	).Scan(&last.Language, &last.SourceCode, &last.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return LastSubmissionCode{}, ErrNotFound
	}
	if err != nil {
		return LastSubmissionCode{}, fmt.Errorf("get last submission: %w", err)
	}
	return last, nil
}
