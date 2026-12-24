package store

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/lib/pq"
)

// StarterCodeByLanguageMap maps a language (e.g. "python", "javascript") to
// its own marker-delimited starter_code, letting a challenge carry a
// distinct stdin/stdout harness per language instead of one text blob only
// ever safe to splice under the language it was written for (see the judge
// worker's challengeRecord.starterCodeFor). Backed by a JSONB column; nil
// encodes as SQL NULL, matching every challenge from before this column
// existed.
type StarterCodeByLanguageMap map[string]string

func (m StarterCodeByLanguageMap) Value() (driver.Value, error) {
	if len(m) == 0 {
		return nil, nil
	}
	return json.Marshal(map[string]string(m))
}

func (m *StarterCodeByLanguageMap) Scan(src any) error {
	if src == nil {
		*m = nil
		return nil
	}
	var raw []byte
	switch v := src.(type) {
	case []byte:
		raw = v
	case string:
		raw = []byte(v)
	default:
		return fmt.Errorf("unsupported type %T for StarterCodeByLanguageMap", src)
	}
	return json.Unmarshal(raw, m)
}

type Challenge struct {
	ID            string  `json:"id"`
	Slug          string  `json:"slug"`
	Title         string  `json:"title"`
	Description   string  `json:"description"`
	Difficulty    string  `json:"difficulty"`
	TimeLimitMs   int     `json:"time_limit_ms"`
	MemoryLimitMb int     `json:"memory_limit_mb"`
	Notes         *string `json:"notes"`
	StarterCode   *string `json:"starter_code"`
	// StarterCodeByLanguage, when non-empty, takes priority over StarterCode
	// for a challenge with a harness authored per language — see
	// StarterCodeByLanguageMap.
	StarterCodeByLanguage StarterCodeByLanguageMap `json:"starter_code_by_language,omitempty"`
	// Language is nil for today's multi-language challenges (the student
	// picks python/go/javascript per submission) or "sql" for a SQL-only
	// challenge, which uses SQLSchema instead of StarterCode.
	Language  *string `json:"language"`
	SQLSchema *string `json:"sql_schema"`
	// CollectionID groups this challenge under a named challenge_collections
	// row (order only, no dates); nil means uncategorized.
	CollectionID *string   `json:"collection_id"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type CreateChallengeRequest struct {
	Slug                  string
	Title                 string
	Description           string
	Difficulty            string
	TimeLimitMs           int
	MemoryLimitMb         int
	Notes                 *string
	StarterCode           *string
	StarterCodeByLanguage StarterCodeByLanguageMap
	Language              *string
	SQLSchema             *string
	CollectionID          *string
}

// ChallengeDetail is a Challenge annotated with whether the requesting
// viewer has already solved it — same rule as ChallengeFeedItem.Solved,
// just for the single-challenge detail endpoint.
type ChallengeDetail struct {
	Challenge
	SampleTestCases []SampleTestCase `json:"sample_test_cases"`
	Solved          bool             `json:"solved"`
}

// ChallengeFeedItem is a Challenge annotated with whether the requesting
// viewer has already solved it — only ListChallengesForViewer populates
// Solved; every other Challenge-returning query leaves it at its zero value.
// CollectionTitle/GroupTitle are join-derived display values (not real
// columns, unlike CollectionID), populated only when the challenge's
// collection has one set. GroupID/GroupTitle come from the collection's
// own group_id via a second join — a challenge has no group_id column of
// its own, it only inherits one through its collection.
type ChallengeFeedItem struct {
	Challenge
	Solved          bool    `json:"solved"`
	CollectionTitle *string `json:"collection_title"`
	GroupID         *string `json:"group_id"`
	GroupTitle      *string `json:"group_title"`
}

const challengeColumns = `id, slug, title, description, difficulty, time_limit_ms, memory_limit_mb, notes, starter_code, starter_code_by_language, language, sql_schema, collection_id, created_at, updated_at`

func scanChallenge(row interface {
	Scan(...any) error
}) (Challenge, error) {

	var c Challenge
	err := row.Scan(&c.ID, &c.Slug, &c.Title, &c.Description, &c.Difficulty,
		&c.TimeLimitMs, &c.MemoryLimitMb, &c.Notes, &c.StarterCode, &c.StarterCodeByLanguage, &c.Language, &c.SQLSchema,
		&c.CollectionID, &c.CreatedAt, &c.UpdatedAt)
	return c, err
}

func (s *Store) ListChallenges(ctx context.Context, limit, offset int) ([]Challenge, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+challengeColumns+` FROM challenges ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
		limit, offset)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	return collectChallenges(rows)
}

// challengeColumnsAliased is challengeColumns qualified with the "c" alias
// ListChallengesForViewer joins under, so it can sit alongside the solved
// subquery below in the same SELECT list.
const challengeColumnsAliased = `c.id, c.slug, c.title, c.description, c.difficulty, c.time_limit_ms, c.memory_limit_mb, c.notes, c.starter_code, c.starter_code_by_language, c.language, c.sql_schema, c.collection_id, c.created_at, c.updated_at`

// solvedExpr is the raw EXISTS(...) boolean expression reporting whether the
// viewer (positional parameter paramIndex, ” for anonymous) has an
// accepted, non-test-run submission for the challenge identified by
// challengeIDExpr (e.g. "c.id") — the one place this rule is defined, reused by
// every query that needs it instead of a parallel copy. NULLIF(”, ”)::uuid
// turns an empty viewerID into NULL, which never equals any user_id — so
// anonymous viewers naturally always get false.
func solvedExpr(challengeIDExpr string, paramIndex int) string {
	return fmt.Sprintf(`EXISTS(
		SELECT 1 FROM submissions sub
		WHERE sub.challenge_id = %s AND sub.user_id = NULLIF($%d, '')::uuid
		  AND sub.status = 'accepted' AND sub.is_test_run = false
	)`, challengeIDExpr, paramIndex)
}

// solvedColumn is solvedExpr aliased as "solved", for queries that select it
// directly as a column.
func solvedColumn(challengeIDExpr string, paramIndex int) string {
	return solvedExpr(challengeIDExpr, paramIndex) + " AS solved"
}

func scanChallengeFeedItem(row interface {
	Scan(...any) error
}) (ChallengeFeedItem, error) {

	var item ChallengeFeedItem
	err := row.Scan(&item.ID, &item.Slug, &item.Title, &item.Description, &item.Difficulty,
		&item.TimeLimitMs, &item.MemoryLimitMb, &item.Notes, &item.StarterCode, &item.StarterCodeByLanguage, &item.Language, &item.SQLSchema,
		&item.CollectionID, &item.CreatedAt, &item.UpdatedAt, &item.Solved, &item.CollectionTitle,
		&item.GroupID, &item.GroupTitle)
	return item, err
}

// ListChallengesForViewer serves every challenge grouped by group then
// collection (group.ordinal ASC, then collection.ordinal ASC within a
// group, then created_at ASC within a collection), with collections that
// have no group (and the challenges within them) sorted right after all
// grouped ones, uncategorized challenges last of all — each item annotated
// with whether viewerID has already solved it.
func (s *Store) ListChallengesForViewer(ctx context.Context, viewerID string, limit, offset int, seesAll bool) ([]ChallengeFeedItem, error) {
	query := `SELECT ` + challengeColumnsAliased + `, ` + solvedColumn("c.id", 3) + `,
	        cc.title AS collection_title, cg.id AS group_id, cg.title AS group_title
	 FROM challenges c
	 LEFT JOIN challenge_collections cc ON cc.id = c.collection_id
	 LEFT JOIN challenge_groups cg ON cg.id = cc.group_id
	 WHERE $4::boolean OR NOT c.course_only
	    OR can_see_challenge((SELECT u.email FROM users u WHERE u.id = NULLIF($3, '')::uuid), c.id)
	 ORDER BY (cg.id IS NULL) ASC, cg.ordinal ASC,
	          (c.collection_id IS NULL) ASC, cc.ordinal ASC, c.created_at ASC
	 LIMIT $1 OFFSET $2`
	args := []any{limit, offset, viewerID, seesAll}

	rows, err := s.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]ChallengeFeedItem, 0)
	for rows.Next() {
		item, err := scanChallengeFeedItem(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func collectChallenges(rows *sql.Rows) ([]Challenge, error) {

	challenges := make([]Challenge, 0)
	for rows.Next() {
		c, err := scanChallenge(rows)
		if err != nil {
			return nil, err
		}
		challenges = append(challenges, c)
	}
	return challenges, rows.Err()
}

func (s *Store) CreateChallenge(ctx context.Context, req CreateChallengeRequest) (Challenge, error) {
	timeLimitMs := req.TimeLimitMs
	if timeLimitMs == 0 {
		timeLimitMs = 2000
	}
	memLimitMb := req.MemoryLimitMb
	if memLimitMb == 0 {
		memLimitMb = 256
	}

	if err := validateCollectionID(ctx, s.db, req.CollectionID); err != nil {
		return Challenge{}, err
	}

	row := s.db.QueryRowContext(ctx,
		`INSERT INTO challenges (slug, title, description, difficulty, time_limit_ms, memory_limit_mb, notes, starter_code, starter_code_by_language, language, sql_schema, collection_id)
		 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		 RETURNING `+challengeColumns,
		req.Slug, req.Title, req.Description, req.Difficulty, timeLimitMs, memLimitMb, req.Notes, req.StarterCode,
		req.StarterCodeByLanguage, req.Language, req.SQLSchema, req.CollectionID)

	c, err := scanChallenge(row)
	if err != nil {
		if pqErr, ok := err.(*pq.Error); ok && pqErr.Code == "23505" {
			return Challenge{}, ErrConflict
		}
		return Challenge{}, err
	}
	return c, nil
}

// UpdateChallenge overwrites the editable fields of a challenge. Notes are
// preserved when the request carries nil (the studio has no notes field);
// starter_code, language, sql_schema, and collection_id are always written
// so teachers can clear them.
func (s *Store) UpdateChallenge(ctx context.Context, id string, req CreateChallengeRequest) (Challenge, error) {
	timeLimitMs := req.TimeLimitMs
	if timeLimitMs == 0 {
		timeLimitMs = 2000
	}
	memLimitMb := req.MemoryLimitMb
	if memLimitMb == 0 {
		memLimitMb = 256
	}

	if err := validateCollectionID(ctx, s.db, req.CollectionID); err != nil {
		return Challenge{}, err
	}

	row := s.db.QueryRowContext(ctx,
		`UPDATE challenges
		 SET slug = $2, title = $3, description = $4, difficulty = $5,
		     time_limit_ms = $6, memory_limit_mb = $7,
		     -- Left out of the request means left as it is: the editor doesn't
		     -- show these two, and saving must not erase them.
		     notes = COALESCE($8, notes), starter_code = $9,
		     starter_code_by_language = COALESCE($10, starter_code_by_language),
		     language = $11, sql_schema = $12, collection_id = $13, updated_at = now()
		 WHERE id = $1
		 RETURNING `+challengeColumns,
		id, req.Slug, req.Title, req.Description, req.Difficulty,
		timeLimitMs, memLimitMb, req.Notes, req.StarterCode, req.StarterCodeByLanguage, req.Language, req.SQLSchema, req.CollectionID)

	c, err := scanChallenge(row)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return Challenge{}, ErrNotFound
		}
		if pqErr, ok := err.(*pq.Error); ok && pqErr.Code == "23505" {
			return Challenge{}, ErrConflict
		}
		return Challenge{}, err
	}
	return c, nil
}

// CanSeeChallenge applies the course-only rule for a student (or for nobody,
// when email is empty). A missing challenge can't be seen.
func (s *Store) CanSeeChallenge(ctx context.Context, email, id string) (bool, error) {
	var ok bool
	err := s.db.QueryRowContext(ctx, `
		SELECT COALESCE((SELECT can_see_challenge($1, ch.id) FROM challenges ch WHERE ch.id::text = $2), false)`, email, id).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("query challenge access: %w", err)
	}
	return ok, nil
}

// ChallengeIDBySlug returns sql.ErrNoRows when no challenge has this slug.
func (s *Store) ChallengeIDBySlug(ctx context.Context, slug string) (string, error) {
	var id string
	err := s.db.QueryRowContext(ctx, `SELECT id FROM challenges WHERE slug = $1`, slug).Scan(&id)
	return id, err
}

func (s *Store) GetChallenge(ctx context.Context, id string) (Challenge, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT `+challengeColumns+` FROM challenges WHERE id = $1`, id)
	c, err := scanChallenge(row)
	if errors.Is(err, sql.ErrNoRows) {
		return Challenge{}, ErrNotFound
	}
	return c, err
}

// GetChallengeDetail fetches a single challenge plus its sample test cases,
// annotated with whether viewerID (” for anonymous) has already solved it —
// same rule and same solvedColumn helper as ListChallengesForViewer.
func (s *Store) GetChallengeDetail(ctx context.Context, id, viewerID string) (ChallengeDetail, error) {
	row := s.db.QueryRowContext(ctx,
		`SELECT `+challengeColumnsAliased+`, `+solvedColumn("c.id", 2)+` FROM challenges c WHERE c.id = $1`,
		id, viewerID)

	var d ChallengeDetail
	err := row.Scan(&d.ID, &d.Slug, &d.Title, &d.Description, &d.Difficulty,
		&d.TimeLimitMs, &d.MemoryLimitMb, &d.Notes, &d.StarterCode, &d.StarterCodeByLanguage, &d.Language, &d.SQLSchema,
		&d.CollectionID, &d.CreatedAt, &d.UpdatedAt, &d.Solved)
	if errors.Is(err, sql.ErrNoRows) {
		return ChallengeDetail{}, ErrNotFound
	}
	if err != nil {
		return ChallengeDetail{}, err
	}

	rows, err := s.db.QueryContext(ctx,
		`SELECT input, expected_output, ordinal FROM test_cases
		 WHERE challenge_id = $1 AND is_sample = true ORDER BY ordinal`, id)
	if err != nil {
		return ChallengeDetail{}, err
	}
	defer rows.Close()

	samples := make([]SampleTestCase, 0)
	for rows.Next() {
		var tc SampleTestCase
		if err := rows.Scan(&tc.Input, &tc.ExpectedOutput, &tc.Ordinal); err != nil {
			return ChallengeDetail{}, err
		}
		samples = append(samples, tc)
	}
	if err := rows.Err(); err != nil {
		return ChallengeDetail{}, err
	}

	d.SampleTestCases = samples
	return d, nil
}

func (s *Store) DeleteChallenge(ctx context.Context, id string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(ctx, `DELETE FROM test_cases WHERE challenge_id = $1`, id)
	if err != nil {
		return err
	}
	_ = res

	res, err = tx.ExecContext(ctx, `DELETE FROM challenges WHERE id = $1`, id)
	if err != nil {
		if pqErr, ok := err.(*pq.Error); ok && pqErr.Code == "23503" {
			return ErrConflict
		}
		return err
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return tx.Commit()
}
