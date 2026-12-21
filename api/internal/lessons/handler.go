package lessons

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
)

// relayedHeaders are the only upstream headers passed to the browser —
// never Google's cookies or auth-related headers.
var relayedHeaders = []string{
	"Content-Type", "Content-Length", "Content-Range", "Accept-Ranges",
	"ETag", "Last-Modified",
}

// notesCSP locks the exported Google Doc down: no scripts, no network
// except images, and its own sandbox even if opened outside the iframe.
const notesCSP = "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; font-src https: data:; sandbox"

// Handler serves the lessons API. A nil service means the feature isn't
// configured (no Drive credentials) and every route answers 503.
type Handler struct {
	svc *Service
	// ID resolves the {id} path parameter; defaults to the stdlib
	// r.PathValue, the router may swap in chi.URLParam.
	ID func(r *http.Request) string
	// IsTeacher reports whether the caller sees off-schedule meetings too;
	// defaults to false, the router wires the real role check.
	IsTeacher func(r *http.Request) bool
}

func NewHandler(svc *Service) *Handler {
	return &Handler{
		svc:       svc,
		ID:        func(r *http.Request) string { return r.PathValue("id") },
		IsTeacher: func(*http.Request) bool { return false },
	}
}

func (h *Handler) List(w http.ResponseWriter, r *http.Request) {
	if !h.configured(w) {
		return
	}
	lessons, err := h.svc.List(r.Context(), h.IsTeacher(r))
	if err != nil {
		slog.ErrorContext(r.Context(), "list lessons", "err", err)
		writeErr(w, http.StatusBadGateway, "não foi possível listar as aulas")
		return
	}
	w.Header().Set("Cache-Control", "private, no-cache")
	writeJSON(w, http.StatusOK, lessons)
}

func (h *Handler) Video(w http.ResponseWriter, r *http.Request) {
	id, ok := h.allowed(w, r, KindVideo)
	if !ok {
		return
	}
	m, err := h.svc.OpenMedia(r.Context(), id, r.Header.Get("Range"))
	if err != nil {
		h.upstreamError(w, r, err)
		return
	}
	defer m.Body.Close()
	for _, k := range relayedHeaders {
		if v := m.Header.Get(k); v != "" {
			w.Header().Set(k, v)
		}
	}
	w.Header().Set("Accept-Ranges", "bytes")
	w.Header().Set("Cache-Control", "private, max-age=3600")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(m.StatusCode)
	// A client seeking or closing the tab cancels the context and ends the
	// copy; that's normal, not worth logging.
	if _, err := io.Copy(w, m.Body); err != nil && !errors.Is(r.Context().Err(), context.Canceled) {
		slog.WarnContext(r.Context(), "stream lesson video", "err", err)
	}
}

func (h *Handler) Notes(w http.ResponseWriter, r *http.Request) {
	id, ok := h.allowed(w, r, KindDocument)
	if !ok {
		return
	}
	body, err := h.svc.ExportHTML(r.Context(), id)
	if err != nil {
		h.upstreamError(w, r, err)
		return
	}
	defer body.Close()
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", notesCSP)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, max-age=300")
	w.WriteHeader(http.StatusOK)
	_, _ = io.Copy(w, body)
}

// SetVisibility handles PUT /{id}/visibility with {"visible": true|false}
// or {"visible": null} to go back to the schedule rule. Teacher only.
func (h *Handler) SetVisibility(w http.ResponseWriter, r *http.Request) {
	if !h.configured(w) {
		return
	}
	if !h.IsTeacher(r) {
		writeErr(w, http.StatusForbidden, "apenas o professor pode alterar a visibilidade")
		return
	}
	var body struct {
		Visible *bool `json:"visible"`
	}
	if err := json.NewDecoder(io.LimitReader(r.Body, 1024)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "corpo inválido")
		return
	}
	err := h.svc.SetVisibility(r.Context(), h.ID(r), body.Visible)
	switch {
	case errors.Is(err, ErrUnknownLesson):
		writeErr(w, http.StatusNotFound, "aula não encontrada")
	case err != nil:
		slog.ErrorContext(r.Context(), "set lesson visibility", "err", err)
		writeErr(w, http.StatusInternalServerError, "falha ao salvar")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) configured(w http.ResponseWriter) bool {
	if h.svc == nil {
		writeErr(w, http.StatusServiceUnavailable, "aulas não configuradas")
		return false
	}
	return true
}

func (h *Handler) allowed(w http.ResponseWriter, r *http.Request, want FileKind) (string, bool) {
	if !h.configured(w) {
		return "", false
	}
	id := h.ID(r)
	kind, err := h.svc.KindOf(r.Context(), id, h.IsTeacher(r))
	if err != nil {
		h.upstreamError(w, r, err)
		return "", false
	}
	if kind != want {
		writeErr(w, http.StatusNotFound, "aula não encontrada")
		return "", false
	}
	return id, true
}

func (h *Handler) upstreamError(w http.ResponseWriter, r *http.Request, err error) {
	if errors.Is(err, ErrNotFound) {
		writeErr(w, http.StatusNotFound, "aula não encontrada")
		return
	}
	slog.ErrorContext(r.Context(), "drive request failed", "err", err)
	writeErr(w, http.StatusBadGateway, "falha ao acessar o Google Drive")
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}
