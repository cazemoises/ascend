package lessons

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"
)

// slowSource takes a while to list the folder, like Drive on a cold start,
// and gives up when its context does.
type slowSource struct {
	Source
	delay time.Duration
	calls atomic.Int32
	fail  atomic.Bool
}

func (s *slowSource) ListFolder(ctx context.Context, _ string) ([]File, error) {
	s.calls.Add(1)
	select {
	case <-time.After(s.delay):
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	if s.fail.Load() {
		return nil, errors.New("drive fora do ar")
	}
	return []File{{ID: "v1", Name: "Aula (2026-12-18 19:00 GMT-3)", MimeType: "video/mp4", CreatedTime: time.Now()}}, nil
}

// Right after a deploy the listing is empty and slow to load. One student
// leaving the page must not break it for the ones still waiting.
func TestColdListSurvivesTheFirstVisitorLeaving(t *testing.T) {
	src := &slowSource{delay: 150 * time.Millisecond}
	svc := NewService(src, "root", time.Minute)

	leaving, leave := context.WithCancel(context.Background())
	gone := make(chan error, 1)
	go func() { _, err := svc.List(leaving, true); gone <- err }()
	time.Sleep(30 * time.Millisecond)

	const others = 5
	results := make(chan error, others)
	start := time.Now()
	for range others {
		go func() {
			l, err := svc.List(context.Background(), true)
			if err == nil && len(l) != 1 {
				err = errors.New("lista vazia")
			}
			results <- err
		}()
	}
	leave()
	if err := <-gone; !errors.Is(err, context.Canceled) {
		t.Errorf("visitor who left got %v, want canceled", err)
	}
	for range others {
		if err := <-results; err != nil {
			t.Errorf("visitor who stayed got %v", err)
		}
	}
	if n := src.calls.Load(); n != 1 {
		t.Errorf("%d Drive listings, want a single shared one", n)
	}
	if d := time.Since(start); d > 300*time.Millisecond {
		t.Errorf("took %v, want one load's time", d)
	}
}

// Once there is a listing, nobody waits long for a slow Drive: the old one
// is served and replaced when the load ends.
func TestExpiredListIsServedWhileDriveIsSlow(t *testing.T) {
	src := &slowSource{}
	svc := NewService(src, "root", time.Millisecond)
	if _, err := svc.List(context.Background(), true); err != nil {
		t.Fatal(err)
	}
	time.Sleep(5 * time.Millisecond)
	src.delay = staleWait + time.Second
	start := time.Now()
	l, err := svc.List(context.Background(), true)
	if err != nil || len(l) != 1 {
		t.Fatalf("List = %v, %v; want the old listing", l, err)
	}
	if d := time.Since(start); d > staleWait+500*time.Millisecond {
		t.Errorf("waited %v", d)
	}
}

func TestKeepWarmRecoversFromAFailedStart(t *testing.T) {
	src := &slowSource{}
	src.fail.Store(true)
	svc := NewService(src, "root", time.Second)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go svc.KeepWarm(ctx)
	time.Sleep(50 * time.Millisecond)
	src.fail.Store(false)
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		svc.mu.Lock()
		ready := svc.files != nil
		svc.mu.Unlock()
		if ready {
			return
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatal("listing never loaded")
}
