//go:build integration

package store_test

import (
	"context"
	"errors"
	"testing"

	"github.com/caze/ascend/api/internal/design"
	"github.com/caze/ascend/api/internal/store"
)

// Exercises the seeded "conta-bancaria" case (migrations 000033 and 000035)
// through the answered steps for two students.
func TestDesignJourney(t *testing.T) {
	db := openTestDB(t)
	s := store.New(db, nil)
	ctx := context.Background()
	ana := createTestUser(t, s, db, ctx, "design-ana@example.com")
	beto := createTestUser(t, s, db, ctx, "design-beto@example.com")

	c, err := s.GetDesignCase(ctx, "conta-bancaria")
	if err != nil {
		t.Fatalf("GetDesignCase: %v", err)
	}
	if len(c.Concepts) == 0 || len(c.Rules) != 5 || c.ChallengeID == nil || len(c.Exercise.Pieces) == 0 || len(c.Exercise.Decisions) != 5 || c.ReferenceCode == "" {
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
	if p := progress(ana.ID); p != (store.DesignProgress{}) {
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

	// Steps 2 and 3: a miss counts, solving sticks, and a step is only done
	// when every item is.
	try := func(step, item string, correct bool) {
		t.Helper()
		if err := s.SaveDesignAnswer(ctx, c.ID, ana.ID, step, item, correct); err != nil {
			t.Fatal(err)
		}
	}
	first := c.Exercise.Pieces[0].Key
	try(design.StepBuild, first, false)
	try(design.StepBuild, first, true)
	try(design.StepBuild, first, false)
	answers, err := s.GetDesignAnswers(ctx, c.ID, ana.ID)
	if err != nil || answers[design.StepBuild][first] != (design.Answer{Solved: true, Misses: 1}) {
		t.Fatalf("answers = %+v, %v; want solved with one miss", answers, err)
	}
	for _, p := range c.Exercise.Pieces[1:] {
		if progress(ana.ID).Built {
			t.Fatal("built before the last piece")
		}
		try(design.StepBuild, p.Key, true)
	}
	for _, d := range c.Exercise.Decisions {
		try(design.StepGuard, d.Rule, true)
	}
	if p := progress(ana.ID); p != (store.DesignProgress{Marked: true, Built: true, Guarded: true}) {
		t.Fatalf("progress after answering everything = %+v", p)
	}
	if p := progress(beto.ID); p != (store.DesignProgress{}) {
		t.Fatalf("Beto's progress = %+v, want untouched by Ana's", p)
	}

	// Redoing a step clears only that step.
	if err := s.ResetDesignAnswers(ctx, c.ID, ana.ID, design.StepBuild); err != nil {
		t.Fatal(err)
	}
	if p := progress(ana.ID); p.Built || !p.Guarded {
		t.Fatalf("progress after reset = %+v", p)
	}
}
