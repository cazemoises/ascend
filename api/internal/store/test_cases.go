package store

import (
	"context"
)

type TestCase struct {
	ID             string `json:"id"`
	ChallengeID    string `json:"challenge_id"`
	Input          string `json:"input"`
	ExpectedOutput string `json:"expected_output"`
	IsSample       bool   `json:"is_sample"`
	Ordinal        int    `json:"ordinal"`
	// OrderMatters opts this case out of the default order-insensitive
	// comparison SQL challenges use; meaningless for every other language.
	OrderMatters bool `json:"order_matters"`
}

type CreateTestCaseRequest struct {
	Input          string `json:"input"`
	ExpectedOutput string `json:"expected_output"`
	IsSample       bool   `json:"is_sample"`
	OrderMatters   bool   `json:"order_matters"`
}

type SampleTestCase struct {
	Input          string `json:"input"`
	ExpectedOutput string `json:"expected_output"`
	Ordinal        int    `json:"ordinal"`
}

func (s *Store) CreateTestCase(ctx context.Context, challengeID string, req CreateTestCaseRequest) (TestCase, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return TestCase{}, err
	}
	defer tx.Rollback()

	var exists bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM challenges WHERE id = $1)`, challengeID).Scan(&exists); err != nil {
		return TestCase{}, err
	}
	if !exists {
		return TestCase{}, ErrNotFound
	}

	var tc TestCase
	err = tx.QueryRowContext(ctx,
		`INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, order_matters, ordinal)
		 VALUES ($1, $2, $3, $4, $5,
		         (SELECT COALESCE(MAX(ordinal), -1) + 1 FROM test_cases WHERE challenge_id = $1))
		 RETURNING id, challenge_id, input, expected_output, is_sample, ordinal, order_matters`,
		challengeID, req.Input, req.ExpectedOutput, req.IsSample, req.OrderMatters,
	).Scan(&tc.ID, &tc.ChallengeID, &tc.Input, &tc.ExpectedOutput, &tc.IsSample, &tc.Ordinal, &tc.OrderMatters)
	if err != nil {
		return TestCase{}, err
	}
	return tc, tx.Commit()
}

// ReplaceTestCases swaps the full test suite of a challenge atomically:
// existing cases are deleted and the new ones inserted with sequential
// ordinals inside one transaction.
func (s *Store) ReplaceTestCases(ctx context.Context, challengeID string, reqs []CreateTestCaseRequest) ([]TestCase, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var exists bool
	if err := tx.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM challenges WHERE id = $1)`, challengeID).Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrNotFound
	}

	if _, err := tx.ExecContext(ctx, `DELETE FROM test_cases WHERE challenge_id = $1`, challengeID); err != nil {
		return nil, err
	}

	tcs := make([]TestCase, 0, len(reqs))
	for i, req := range reqs {
		var tc TestCase
		err := tx.QueryRowContext(ctx,
			`INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, order_matters, ordinal)
			 VALUES ($1, $2, $3, $4, $5, $6)
			 RETURNING id, challenge_id, input, expected_output, is_sample, ordinal, order_matters`,
			challengeID, req.Input, req.ExpectedOutput, req.IsSample, req.OrderMatters, i,
		).Scan(&tc.ID, &tc.ChallengeID, &tc.Input, &tc.ExpectedOutput, &tc.IsSample, &tc.Ordinal, &tc.OrderMatters)
		if err != nil {
			return nil, err
		}
		tcs = append(tcs, tc)
	}
	return tcs, tx.Commit()
}

func (s *Store) ListTestCases(ctx context.Context, challengeID string) ([]TestCase, error) {
	var exists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM challenges WHERE id = $1)`, challengeID).Scan(&exists); err != nil {
		return nil, err
	}
	if !exists {
		return nil, ErrNotFound
	}

	rows, err := s.db.QueryContext(ctx,
		`SELECT id, challenge_id, input, expected_output, is_sample, ordinal, order_matters
		 FROM test_cases WHERE challenge_id = $1 ORDER BY ordinal ASC`, challengeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	tcs := make([]TestCase, 0)
	for rows.Next() {
		var tc TestCase
		if err := rows.Scan(&tc.ID, &tc.ChallengeID, &tc.Input, &tc.ExpectedOutput, &tc.IsSample, &tc.Ordinal, &tc.OrderMatters); err != nil {
			return nil, err
		}
		tcs = append(tcs, tc)
	}
	return tcs, rows.Err()
}
