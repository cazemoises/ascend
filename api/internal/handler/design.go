package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"

	"github.com/caze/ascend/api/internal/auth"
	"github.com/caze/ascend/api/internal/design"
	"github.com/caze/ascend/api/internal/store"
)

// DesignHandler serves the design journey: DDD/POO cases worked in four steps
// (classify concepts, put each piece in its class, keep each rule, write the
// code), all checked against the case's answer key.
// Every route requires a signed-in caller.
type DesignHandler struct {
	store *store.Store
}

func NewDesignHandler(s *store.Store) *DesignHandler {
	return &DesignHandler{store: s}
}

func (h *DesignHandler) List(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	cases, err := h.store.ListDesignCases(r.Context(), claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, http.StatusOK, cases)
}

// publicConcept is a concept without its answer, shown until the student
// checks their classification.
type publicConcept struct {
	Key string `json:"key"`
}

type caseResponse struct {
	Slug        string                `json:"slug"`
	Title       string                `json:"title"`
	Summary     string                `json:"summary"`
	Context     string                `json:"context"`
	Concepts    []publicConcept       `json:"concepts"`
	Kinds       []string              `json:"kinds"`
	Rules       []design.Rule         `json:"rules"`
	ChallengeID *string               `json:"challenge_id"`
	Marks       map[string]string     `json:"marks"`
	Feedback    *design.MarkResult    `json:"feedback"`
	Exercise    design.PublicExercise `json:"exercise"`
	Progress    store.DesignProgress  `json:"progress"`
	// ReferenceCode is empty until the student's own solution is accepted.
	ReferenceCode string `json:"reference_code"`
}

func (h *DesignHandler) loadCase(w http.ResponseWriter, r *http.Request) (store.DesignCase, bool) {
	c, err := h.store.GetDesignCase(r.Context(), chi.URLParam(r, "slug"))
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "caso não encontrado")
		return c, false
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return c, false
	}
	return c, true
}

func (h *DesignHandler) Get(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	c, ok := h.loadCase(w, r)
	if !ok {
		return
	}
	marks, err := h.store.GetDesignMarks(r.Context(), c.ID, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	answers, err := h.store.GetDesignAnswers(r.Context(), c.ID, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	progress, err := h.progress(r.Context(), c.Slug, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	resp := caseResponse{
		Slug: c.Slug, Title: c.Title, Summary: c.Summary, Context: c.Context,
		Kinds: design.ConceptKinds, Rules: c.Rules, ChallengeID: c.ChallengeID,
		Concepts: make([]publicConcept, 0, len(c.Concepts)), Marks: map[string]string{},
		Exercise: c.Exercise.Public(answers), Progress: progress,
	}
	for _, concept := range c.Concepts {
		resp.Concepts = append(resp.Concepts, publicConcept{Key: concept.Key})
	}
	if marks != nil {
		resp.Marks = marks
		fb := design.CheckMarks(c.Concepts, marks)
		resp.Feedback = &fb
	}
	if progress.Solved || claims.Role == "teacher" {
		resp.ReferenceCode = c.ReferenceCode
	}
	writeJSON(w, http.StatusOK, resp)
}

func (h *DesignHandler) progress(ctx context.Context, slug, userID string) (store.DesignProgress, error) {
	cases, err := h.store.ListDesignCases(ctx, userID)
	if err != nil {
		return store.DesignProgress{}, err
	}
	for _, c := range cases {
		if c.Slug == slug {
			return c.Progress, nil
		}
	}
	return store.DesignProgress{}, nil
}

// SaveMarks stores the student's classification and answers with the
// feedback (accepted kinds and the why of each concept).
func (h *DesignHandler) SaveMarks(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	c, ok := h.loadCase(w, r)
	if !ok {
		return
	}
	var body struct {
		Marks map[string]string `json:"marks"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024)).Decode(&body); err != nil || body.Marks == nil {
		writeError(w, http.StatusBadRequest, "envie {\"marks\": {conceito: tipo}}")
		return
	}
	if err := design.ValidateMarks(c.Concepts, body.Marks); err != nil {
		writeError(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	if err := h.store.SaveDesignMarks(r.Context(), c.ID, claims.UserID, body.Marks); err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, http.StatusOK, design.CheckMarks(c.Concepts, body.Marks))
}

// Answer checks one choice of the build or guard step and records the try.
func (h *DesignHandler) Answer(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	c, ok := h.loadCase(w, r)
	if !ok {
		return
	}
	var body struct {
		Item   string `json:"item"`
		Choice string `json:"choice"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4*1024)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "envie {\"item\": \"...\", \"choice\": \"...\"}")
		return
	}
	step := chi.URLParam(r, "step")
	verdict, err := c.Exercise.Check(step, body.Item, body.Choice)
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	if err := h.store.SaveDesignAnswer(r.Context(), c.ID, claims.UserID, step, body.Item, verdict.Correct); err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, http.StatusOK, verdict)
}

// ResetAnswers clears a step so the student can redo it.
func (h *DesignHandler) ResetAnswers(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	c, ok := h.loadCase(w, r)
	if !ok {
		return
	}
	if err := h.store.ResetDesignAnswers(r.Context(), c.ID, claims.UserID, chi.URLParam(r, "step")); err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
