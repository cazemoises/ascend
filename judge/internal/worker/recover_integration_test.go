//go:build integration

package worker

import (
	"context"
	"database/sql"
	"io"
	"log/slog"
	"os"
	"testing"
	"time"

	_ "github.com/lib/pq"
	"github.com/redis/go-redis/v9"
)

// slowExecutor takes a while and records whether it was cut short.
type slowExecutor struct{ started chan struct{} }

func (e slowExecutor) Compile(context.Context, RunRequest) ([]byte, RunResult, error) {
	return nil, RunResult{}, nil
}

func (e slowExecutor) Run(ctx context.Context, _ RunRequest) (RunResult, error) {
	close(e.started)
	select {
	case <-time.After(400 * time.Millisecond):
		return RunResult{Stdout: "ok"}, nil
	case <-ctx.Done():
		return RunResult{}, ctx.Err()
	}
}

// A submission whose judge died is judged by the next one, and a stop
// request in the middle of it doesn't spoil the verdict.
func TestRecoversLostSubmissionAndFinishesItOnShutdown(t *testing.T) {
	db, err := sql.Open("postgres", os.Getenv("DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	rdb := redis.NewClient(&redis.Options{Addr: os.Getenv("REDIS_ADDR")})
	ctx, stop := context.WithCancel(context.Background())
	defer stop()
	if err := rdb.Del(ctx, queueKey).Err(); err != nil {
		t.Fatal(err)
	}

	var challenge, submission string
	if err := db.QueryRow(`INSERT INTO challenges (slug, title, description, difficulty, time_limit_ms, memory_limit_mb)
		VALUES ('recover-test', 't', 'd', 'easy', 5000, 128) RETURNING id`).Scan(&challenge); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		db.Exec(`DELETE FROM submissions WHERE challenge_id = $1`, challenge)
		db.Exec(`DELETE FROM test_cases WHERE challenge_id = $1`, challenge)
		db.Exec(`DELETE FROM challenges WHERE id = $1`, challenge)
	})
	if _, err := db.Exec(`UPDATE submissions SET status = 'accepted' WHERE status = 'pending'`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO test_cases (challenge_id, input, expected_output, is_sample, ordinal) VALUES ($1, '', 'ok', true, 0)`, challenge); err != nil {
		t.Fatal(err)
	}
	// Pending in the database, missing from the queue.
	if err := db.QueryRow(`INSERT INTO submissions (challenge_id, language, source_code) VALUES ($1, 'python', 'x') RETURNING id`, challenge).Scan(&submission); err != nil {
		t.Fatal(err)
	}

	exec := slowExecutor{started: make(chan struct{})}
	w := New(rdb, db, exec, slog.New(slog.NewTextHandler(io.Discard, nil)))
	done := make(chan struct{})
	go func() { w.Run(ctx, 1); close(done) }()
	select {
	case <-exec.started:
	case <-time.After(5 * time.Second):
		t.Fatal("lost submission was not picked up")
	}
	stop()
	<-done

	var status string
	if err := db.QueryRow(`SELECT status FROM submissions WHERE id = $1`, submission).Scan(&status); err != nil || status != "accepted" {
		t.Fatalf("status = %q, %v; want accepted", status, err)
	}
}
