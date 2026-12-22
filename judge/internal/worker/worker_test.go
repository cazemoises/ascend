package worker

import (
	"context"
	"io"
	"log/slog"
	"testing"
	"time"
)

type mockQueue struct {
	items []string
	idx   int
}

func (m *mockQueue) pop(ctx context.Context) (string, error) {
	if m.idx >= len(m.items) {
		<-ctx.Done()
		return "", ctx.Err()
	}
	v := m.items[m.idx]
	m.idx++
	return v, nil
}

func TestWorker_ProcessesSubmissions(t *testing.T) {
	q := &mockQueue{items: []string{"sub-001", "sub-002"}}
	logger := slog.New(slog.NewJSONHandler(io.Discard, nil))
	w := &Worker{queue: q, logger: logger}

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()

	w.Run(ctx, 1)

	if q.idx != 2 {
		t.Errorf("expected 2 items processed, got %d", q.idx)
	}
}

func TestWorker_StopsOnContextCancel(t *testing.T) {
	q := &mockQueue{items: []string{}}
	logger := slog.New(slog.NewJSONHandler(io.Discard, nil))
	w := &Worker{queue: q, logger: logger}

	ctx, cancel := context.WithCancel(context.Background())

	done := make(chan struct{})
	go func() {
		w.Run(ctx, 1)
		close(done)
	}()

	cancel()

	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("worker did not stop after context cancel")
	}
}

// gateQueue holds every pop until enough of them are waiting together.
type gateQueue struct {
	waiting chan struct{}
	release chan struct{}
}

func (q *gateQueue) pop(ctx context.Context) (string, error) {
	q.waiting <- struct{}{}
	select {
	case <-q.release:
	case <-ctx.Done():
	}
	return "", ctx.Err()
}

func TestWorker_TakesSubmissionsInParallel(t *testing.T) {
	q := &gateQueue{waiting: make(chan struct{}), release: make(chan struct{})}
	w := &Worker{queue: q, logger: slog.New(slog.NewJSONHandler(io.Discard, nil))}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		w.Run(ctx, 3)
		close(done)
	}()
	for i := range 3 {
		select {
		case <-q.waiting:
		case <-time.After(2 * time.Second):
			t.Fatalf("only %d of 3 judging at once", i)
		}
	}
	cancel()
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("workers did not stop after context cancel")
	}
}
