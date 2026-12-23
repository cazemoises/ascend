//go:build integration

package store_test

import (
	"context"
	"testing"

	"github.com/caze/ascend/api/internal/store"
)

// The editor doesn't send the per-language starters or the notes. Saving a
// new title used to erase the first.
func TestUpdateChallenge_KeepsWhatTheRequestLeavesOut(t *testing.T) {
	db := openTestDB(t)
	s := store.New(db, nil)
	ctx := context.Background()
	starters := store.StarterCodeByLanguageMap{"csharp": "class Runner {}"}
	notes := "dica"
	ch, err := s.CreateChallenge(ctx, store.CreateChallengeRequest{Slug: "mantem-codigo", Title: "a", Difficulty: "easy", Notes: &notes, StarterCodeByLanguage: starters})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.ExecContext(ctx, `DELETE FROM challenges WHERE id = $1`, ch.ID) })

	got, err := s.UpdateChallenge(ctx, ch.ID, store.CreateChallengeRequest{Slug: "mantem-codigo", Title: "b", Difficulty: "easy"})
	if err != nil {
		t.Fatal(err)
	}
	if got.StarterCodeByLanguage["csharp"] != "class Runner {}" {
		t.Errorf("starters = %v", got.StarterCodeByLanguage)
	}
	if got.Title != "b" || got.Notes == nil || *got.Notes != notes {
		t.Errorf("updated = %+v", got)
	}
}
