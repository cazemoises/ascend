//go:build integration

package store_test

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/caze/ascend/api/internal/store"
)

// Exercises the seeded "conta-bancaria" case (migration 000033) through the
// four steps for two students and a teacher.
func TestDesignJourney(t *testing.T) {
	db := openTestDB(t)
	s := store.New(db, nil)
	ctx := context.Background()
	ana := createTestUser(t, s, db, ctx, "design-ana@example.com")
	beto := createTestUser(t, s, db, ctx, "design-beto@example.com")
	teacher := createTestUser(t, s, db, ctx, "design-teacher@example.com")

	c, err := s.GetDesignCase(ctx, "conta-bancaria")
	if err != nil {
		t.Fatalf("GetDesignCase: %v", err)
	}
	if len(c.Concepts) == 0 || len(c.Rules) != 5 || c.ChallengeID == nil {
		t.Fatalf("seeded case incomplete: %+v", c)
	}
	if _, err := s.GetDesignCase(ctx, "nao-existe"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("missing case err = %v, want ErrNotFound", err)
	}

	progress := func(userID string) store.DesignProgress {
		t.Helper()
		cases, err := s.ListDesignCases(ctx, userID)
		if err != nil {
			t.Fatalf("ListDesignCases: %v", err)
		}
		for _, dc := range cases {
			if dc.Slug == "conta-bancaria" {
				return dc.Progress
			}
		}
		t.Fatal("conta-bancaria not listed")
		return store.DesignProgress{}
	}
	if p := progress(ana.ID); p.Marked || p.ModelStatus != "none" || p.Solved || p.ReviewsGiven != 0 {
		t.Fatalf("fresh progress = %+v", p)
	}

	// Step 1: classification.
	if m, err := s.GetDesignMarks(ctx, c.ID, ana.ID); err != nil || m != nil {
		t.Fatalf("marks before saving = %v, %v", m, err)
	}
	if err := s.SaveDesignMarks(ctx, c.ID, ana.ID, map[string]string{"conta": "entidade"}); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveDesignMarks(ctx, c.ID, ana.ID, map[string]string{"conta": "entidade", "dinheiro": "objeto_de_valor"}); err != nil {
		t.Fatal(err)
	}
	if m, _ := s.GetDesignMarks(ctx, c.ID, ana.ID); m["dinheiro"] != "objeto_de_valor" {
		t.Fatalf("marks not upserted: %v", m)
	}

	// Step 2: draft, then submit; peers stay hidden until Ana submits.
	model := json.RawMessage(`{"classes":[{"id":"c1","name":"Conta","kind":"entidade"}],"rule_links":{}}`)
	if err := s.SaveDesignModel(ctx, c.ID, ana.ID, model, false); err != nil {
		t.Fatal(err)
	}
	if p := progress(ana.ID); !p.Marked || p.ModelStatus != "draft" {
		t.Fatalf("progress after draft = %+v", p)
	}
	if _, err := s.ListPeerDesignModels(ctx, c.ID, ana.ID, false); !errors.Is(err, store.ErrForbidden) {
		t.Fatalf("peers before submitting err = %v, want ErrForbidden", err)
	}
	if err := s.SaveDesignModel(ctx, c.ID, ana.ID, model, true); err != nil {
		t.Fatal(err)
	}
	// Editing after submitting keeps it submitted.
	if err := s.SaveDesignModel(ctx, c.ID, ana.ID, model, false); err != nil {
		t.Fatal(err)
	}
	anaModel, err := s.GetDesignModel(ctx, c.ID, ana.ID)
	if err != nil || anaModel.SubmittedAt == nil {
		t.Fatalf("Ana's model = %+v, %v; want submitted", anaModel, err)
	}

	// Step 4: Beto can't review before submitting his own; nobody reviews themselves.
	if _, err := s.AddDesignReview(ctx, anaModel.ID, beto.ID, false, "oi"); !errors.Is(err, store.ErrForbidden) {
		t.Fatalf("review before own submission err = %v, want ErrForbidden", err)
	}
	if _, err := s.AddDesignReview(ctx, anaModel.ID, ana.ID, false, "eu mesma"); !errors.Is(err, store.ErrForbidden) {
		t.Fatalf("self review err = %v, want ErrForbidden", err)
	}
	if err := s.SaveDesignModel(ctx, c.ID, beto.ID, model, true); err != nil {
		t.Fatal(err)
	}
	peers, err := s.ListPeerDesignModels(ctx, c.ID, beto.ID, false)
	if err != nil || len(peers) != 1 || peers[0].ID != anaModel.ID {
		t.Fatalf("Beto's peers = %+v, %v; want Ana's model only", peers, err)
	}
	rev, err := s.AddDesignReview(ctx, anaModel.ID, beto.ID, false, "Cadê o objeto de valor Dinheiro?")
	if err != nil || rev.ReviewerEmail != beto.Email {
		t.Fatalf("Beto's review = %+v, %v", rev, err)
	}
	if _, err := s.AddDesignReview(ctx, anaModel.ID, teacher.ID, true, "Boa! Falta a invariante do saldo."); err != nil {
		t.Fatalf("teacher review: %v", err)
	}
	anaModel, _ = s.GetDesignModel(ctx, c.ID, ana.ID)
	if len(anaModel.Reviews) != 2 || anaModel.Reviews[0].Body != "Cadê o objeto de valor Dinheiro?" {
		t.Fatalf("Ana's reviews = %+v", anaModel.Reviews)
	}
	if p := progress(beto.ID); p.ReviewsGiven != 1 || p.ModelStatus != "submitted" {
		t.Fatalf("Beto's progress = %+v", p)
	}

	// The teacher sees every submitted model without submitting anything.
	all, err := s.ListPeerDesignModels(ctx, c.ID, teacher.ID, true)
	if err != nil || len(all) < 2 {
		t.Fatalf("teacher view = %d models, %v", len(all), err)
	}
}
