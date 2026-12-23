package store

import (
	"context"
	"database/sql"
	"fmt"
)

// ChallengeStats aggregates accepted-run timing for one challenge, plus the
// requesting user's standing inside that distribution.
type ChallengeStats struct {
	TotalRuns     int           `json:"total_runs"`
	UserBestMs    *int          `json:"user_best_ms"`
	FasterThanPct *int          `json:"faster_than_pct"`
	Buckets       []StatsBucket `json:"buckets"`
}

type StatsBucket struct {
	UpToMs int `json:"up_to_ms"`
	Count  int `json:"count"`
}

const statsBucketCount = 8

func (s *Store) GetChallengeStats(ctx context.Context, challengeID, userID string) (ChallengeStats, error) {
	var exists bool
	if err := s.db.QueryRowContext(ctx,
		`SELECT EXISTS(SELECT 1 FROM challenges WHERE id = $1)`, challengeID).Scan(&exists); err != nil {
		return ChallengeStats{}, err
	}
	if !exists {
		return ChallengeStats{}, ErrNotFound
	}

	rows, err := s.db.QueryContext(ctx,
		`SELECT exec_time_ms FROM submissions
		 WHERE challenge_id = $1 AND status = 'accepted' AND exec_time_ms IS NOT NULL
		   AND is_test_run = false
		 ORDER BY exec_time_ms ASC
		 LIMIT 5000`, challengeID)
	if err != nil {
		return ChallengeStats{}, fmt.Errorf("query challenge stats: %w", err)
	}
	defer rows.Close()

	times := make([]int, 0)
	for rows.Next() {
		var t int
		if err := rows.Scan(&t); err != nil {
			return ChallengeStats{}, err
		}
		times = append(times, t)
	}
	if err := rows.Err(); err != nil {
		return ChallengeStats{}, err
	}

	stats := ChallengeStats{TotalRuns: len(times), Buckets: make([]StatsBucket, 0, statsBucketCount)}
	if len(times) > 0 {
		maxMs := times[len(times)-1]
		width := maxMs/statsBucketCount + 1
		for i := 0; i < statsBucketCount; i++ {
			stats.Buckets = append(stats.Buckets, StatsBucket{UpToMs: width * (i + 1)})
		}
		for _, t := range times {
			idx := t / width
			if idx >= statsBucketCount {
				idx = statsBucketCount - 1
			}
			stats.Buckets[idx].Count++
		}
	}

	var best sql.NullInt64
	if err := s.db.QueryRowContext(ctx,
		`SELECT MIN(exec_time_ms) FROM submissions
		 WHERE challenge_id = $1 AND user_id = $2 AND status = 'accepted' AND exec_time_ms IS NOT NULL
		   AND is_test_run = false`,
		challengeID, userID).Scan(&best); err != nil {
		return ChallengeStats{}, err
	}
	if best.Valid && len(times) > 0 {
		b := int(best.Int64)
		slower := 0
		for _, t := range times {
			if t > b {
				slower++
			}
		}
		pct := slower * 100 / len(times)
		stats.UserBestMs = &b
		stats.FasterThanPct = &pct
	}

	return stats, nil
}
