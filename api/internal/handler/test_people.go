package handler

import (
	"log/slog"
	"net/http"

	"github.com/caze/ascend/api/internal/store"
)

// TestPeople lists everyone in the database, for staging's person switcher.
// Never routed in production.
func TestPeople(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		people, err := s.TestPeople(r.Context())
		if err != nil {
			slog.ErrorContext(r.Context(), "list test people", "err", err)
			writeError(w, http.StatusInternalServerError, "internal server error")
			return
		}
		writeJSON(w, http.StatusOK, people)
	}
}
