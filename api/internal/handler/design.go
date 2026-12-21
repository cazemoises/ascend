package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/caze/ascend/api/internal/auth"
	"github.com/caze/ascend/api/internal/design"
	"github.com/caze/ascend/api/internal/store"
)

// DesignHandler serves the design journey: open-ended DDD/POO cases worked
// in four steps (classify concepts, model, prove in code, peer review).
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
	Slug        string             `json:"slug"`
	Title       string             `json:"title"`
	Summary     string             `json:"summary"`
	Context     string             `json:"context"`
	Concepts    []publicConcept    `json:"concepts"`
	Kinds       []string           `json:"kinds"`
	Rules       []design.Rule      `json:"rules"`
	ChallengeID *string            `json:"challenge_id"`
	Marks       map[string]string  `json:"marks"`
	Feedback    *design.MarkResult `json:"feedback"`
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
	resp := caseResponse{
		Slug: c.Slug, Title: c.Title, Summary: c.Summary, Context: c.Context,
		Kinds: design.ConceptKinds, Rules: c.Rules, ChallengeID: c.ChallengeID,
		Concepts: make([]publicConcept, 0, len(c.Concepts)), Marks: map[string]string{},
	}
	for _, concept := range c.Concepts {
		resp.Concepts = append(resp.Concepts, publicConcept{Key: concept.Key})
	}
	if marks != nil {
		resp.Marks = marks
		fb := design.CheckMarks(c.Concepts, marks)
		resp.Feedback = &fb
	}
	writeJSON(w, http.StatusOK, resp)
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

type modelResponse struct {
	Model     *store.DesignModel `json:"model"`
	Checklist []design.CheckItem `json:"checklist"`
}

func (h *DesignHandler) checklist(c store.DesignCase, raw json.RawMessage) []design.CheckItem {
	m, err := design.DecodeModel(raw)
	if err != nil {
		m = design.Model{}
	}
	return design.Checklist(m, c.Rules, c.Concepts)
}

func (h *DesignHandler) GetModel(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	c, ok := h.loadCase(w, r)
	if !ok {
		return
	}
	m, err := h.store.GetDesignModel(r.Context(), c.ID, claims.UserID)
	if errors.Is(err, store.ErrNotFound) {
		writeJSON(w, http.StatusOK, modelResponse{Checklist: design.Checklist(design.Model{}, c.Rules, c.Concepts)})
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, http.StatusOK, modelResponse{Model: &m, Checklist: h.checklist(c, m.Model)})
}

// SaveModel stores the student's model (draft, or submitted for review when
// submit is true) and answers with the refreshed checklist.
func (h *DesignHandler) SaveModel(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	c, ok := h.loadCase(w, r)
	if !ok {
		return
	}
	var body struct {
		Model  json.RawMessage `json:"model"`
		Submit bool            `json:"submit"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 96*1024)).Decode(&body); err != nil || len(body.Model) == 0 {
		writeError(w, http.StatusBadRequest, "envie {\"model\": {...}, \"submit\": false}")
		return
	}
	m, err := design.DecodeModel(body.Model)
	if err != nil {
		writeError(w, http.StatusUnprocessableEntity, err.Error())
		return
	}
	if body.Submit && len(m.Classes) == 0 {
		writeError(w, http.StatusUnprocessableEntity, "modele pelo menos uma classe antes de enviar")
		return
	}
	// Store the normalized model, never the raw client bytes.
	normalized, _ := json.Marshal(m)
	if err := h.store.SaveDesignModel(r.Context(), c.ID, claims.UserID, normalized, body.Submit); err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	saved, err := h.store.GetDesignModel(r.Context(), c.ID, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, http.StatusOK, modelResponse{Model: &saved, Checklist: design.Checklist(m, c.Rules, c.Concepts)})
}

func (h *DesignHandler) Peers(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	c, ok := h.loadCase(w, r)
	if !ok {
		return
	}
	models, err := h.store.ListPeerDesignModels(r.Context(), c.ID, claims.UserID, claims.Role == "teacher")
	if errors.Is(err, store.ErrForbidden) {
		writeError(w, http.StatusForbidden, "envie o seu modelo para ver os dos colegas")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "internal server error")
		return
	}
	writeJSON(w, http.StatusOK, models)
}

func (h *DesignHandler) Review(w http.ResponseWriter, r *http.Request) {
	claims, _ := auth.FromContext(r.Context())
	var body struct {
		Body string `json:"body"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16*1024)).Decode(&body); err != nil {
		writeError(w, http.StatusBadRequest, "corpo inválido")
		return
	}
	text := strings.TrimSpace(body.Body)
	if text == "" || len([]rune(text)) > 4000 {
		writeError(w, http.StatusUnprocessableEntity, "o comentário precisa ter entre 1 e 4000 caracteres")
		return
	}
	rev, err := h.store.AddDesignReview(r.Context(), chi.URLParam(r, "id"), claims.UserID, claims.Role == "teacher", text)
	switch {
	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, "modelo não encontrado")
	case errors.Is(err, store.ErrForbidden):
		writeError(w, http.StatusForbidden, "você só comenta modelos de colegas, depois de enviar o seu")
	case err != nil:
		writeError(w, http.StatusInternalServerError, "internal server error")
	default:
		writeJSON(w, http.StatusCreated, rev)
	}
}
