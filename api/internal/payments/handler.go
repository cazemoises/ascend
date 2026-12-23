package payments

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

type Handler struct {
	svc *Service
	// webhookToken is the secret the provider sends back; empty turns the
	// webhook off, and the rounds do its work.
	webhookToken string
	viewer       func(r *http.Request) (userID, email string)
}

func NewHandler(svc *Service, webhookToken string, viewer func(r *http.Request) (userID, email string)) *Handler {
	return &Handler{svc: svc, webhookToken: webhookToken, viewer: viewer}
}

// Routes needs a signed-in user.
func (h *Handler) Routes(r chi.Router, teacherOnly func(http.Handler) http.Handler) {
	r.Get("/courses/{slug}/purchase", h.current)
	r.Post("/courses/{slug}/purchase", h.buy)
	r.Delete("/courses/{slug}/purchase", h.cancel)
	r.With(teacherOnly).Get("/sales", h.sales)
}

func (h *Handler) current(w http.ResponseWriter, r *http.Request) {
	userID, _ := h.viewer(r)
	p, err := h.svc.Current(r.Context(), userID, chi.URLParam(r, "slug"))
	if errors.Is(err, ErrNotFound) {
		// Nobody's fault: most people looking at a course never bought it.
		writeJSON(w, http.StatusOK, nil)
		return
	}
	reply(w, r, p, err)
}

func (h *Handler) buy(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
		CPF  string `json:"cpf"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "não entendi os dados enviados")
		return
	}
	name := strings.Join(strings.Fields(body.Name), " ")
	if !strings.Contains(name, " ") || len(name) > 120 {
		writeErr(w, http.StatusUnprocessableEntity, "informe nome e sobrenome")
		return
	}
	cpf, ok := CleanCPF(body.CPF)
	if !ok {
		writeErr(w, http.StatusUnprocessableEntity, "CPF inválido: confira os números")
		return
	}
	// Leaving the page must not stop a charge halfway.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 25*time.Second)
	defer cancel()
	userID, email := h.viewer(r)
	p, err := h.svc.Buy(ctx, userID, email, chi.URLParam(r, "slug"), Payer{Name: name, CPF: cpf})
	reply(w, r, p, err)
}

func (h *Handler) cancel(w http.ResponseWriter, r *http.Request) {
	userID, _ := h.viewer(r)
	err := h.svc.Cancel(r.Context(), userID, chi.URLParam(r, "slug"))
	if err == nil {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	reply(w, r, nil, err)
}

func (h *Handler) sales(w http.ResponseWriter, r *http.Request) {
	out, err := h.svc.Sales(r.Context())
	reply(w, r, out, err)
}

// Webhook is public: the token is what identifies the provider.
func (h *Handler) Webhook(w http.ResponseWriter, r *http.Request) {
	got := r.Header.Get("asaas-access-token")
	if h.webhookToken == "" || subtle.ConstantTimeCompare([]byte(got), []byte(h.webhookToken)) != 1 {
		writeErr(w, http.StatusUnauthorized, "token inválido")
		return
	}
	var body struct {
		Payment struct {
			ExternalReference string `json:"externalReference"`
		} `json:"payment"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256*1024)).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "corpo inválido")
		return
	}
	if ref := body.Payment.ExternalReference; ref != "" {
		if err := h.svc.Notified(r.Context(), ref); err != nil {
			// The provider's queue stops after repeated errors, and the
			// rounds will look at this purchase anyway.
			slog.WarnContext(r.Context(), "payments: webhook", "purchase", ref, "err", err)
		}
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func reply(w http.ResponseWriter, r *http.Request, body any, err error) {
	var refused *Refused
	switch {
	case err == nil:
		writeJSON(w, http.StatusOK, body)
	case errors.Is(err, ErrNotFound):
		writeErr(w, http.StatusNotFound, "não encontrado")
	case errors.Is(err, ErrHasIt), errors.Is(err, ErrNotSold):
		writeErr(w, http.StatusConflict, err.Error())
	case errors.As(err, &refused) && refused.Status == http.StatusBadRequest && refused.Reason != "":
		// About what the buyer typed, in Portuguese already.
		slog.WarnContext(r.Context(), "payments: refused", "path", r.URL.Path, "status", refused.Status)
		writeErr(w, http.StatusUnprocessableEntity, refused.Reason)
	default:
		slog.ErrorContext(r.Context(), "payments", "path", r.URL.Path, "err", err)
		writeErr(w, http.StatusBadGateway, "o pagamento não respondeu; tente de novo em um minuto")
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}
