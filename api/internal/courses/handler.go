package courses

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/caze/ascend/api/internal/lessons"
)

// Drive is what courses need from the Drive integration; *lessons.Service
// implements it. Nil when Drive isn't configured.
type Drive interface {
	Play(ctx context.Context, fileID, email string) (lessons.Playback, error)
	Protect(ctx context.Context, fileID string) (account string, err error)
}

type Handler struct {
	store *Store
	drive Drive
	// viewer resolves who is asking; routes below require a signed-in user.
	viewer func(r *http.Request) Viewer
	// Sells is whether courses can be paid for here. Without it only teachers
	// see prices.
	Sells bool
}

func NewHandler(store *Store, drive Drive, viewer func(r *http.Request) Viewer) *Handler {
	return &Handler{store: store, drive: drive, viewer: viewer}
}

// PublicRoutes are what someone sees before signing in.
func (h *Handler) PublicRoutes(r chi.Router) {
	r.Get("/courses", h.list)
	r.Get("/courses/{slug}", h.get)
}

// Routes registers everything under /courses, /classes and /course-requests.
func (h *Handler) Routes(r chi.Router, teacherOnly func(http.Handler) http.Handler) {
	r.Post("/courses/{slug}/request", h.request)
	r.Get("/courses/{slug}/lessons/{id}", h.lesson)
	r.Post("/courses/{slug}/lessons/{id}/play", h.play)
	r.Put("/courses/{slug}/lessons/{id}/done", h.setDone)
	r.Post("/courses/{slug}/lessons/{id}/quiz/{question}", h.answerQuiz)

	r.Group(func(r chi.Router) {
		r.Use(teacherOnly)
		r.Post("/courses", h.createCourse)
		r.Put("/courses/{slug}", h.updateCourse)
		r.Delete("/courses/{slug}", h.deleteCourse)
		r.Post("/courses/{slug}/lessons", h.saveLesson)
		r.Put("/courses/{slug}/lessons/order", h.reorder)
		r.Put("/courses/{slug}/lessons/{id}", h.saveLesson)
		r.Delete("/courses/{slug}/lessons/{id}", h.deleteLesson)

		r.Get("/classes", h.classes)
		r.Post("/classes", h.saveClass)
		r.Put("/classes/{id}", h.saveClass)
		r.Delete("/classes/{id}", h.deleteClass)
		r.Post("/classes/{id}/members", h.addMembers)
		r.Delete("/classes/{id}/members/{email}", h.removeMember)

		r.Get("/course-requests", h.requests)
		r.Post("/course-requests/approve", h.approve)
		r.Delete("/course-requests/{slug}/{user}", h.dismiss)
	})
}

// --- students --------------------------------------------------------------

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	v := h.viewer(r)
	out, err := h.store.List(r.Context(), v)
	for i := range out {
		h.hidePrice(v, &out[i])
	}
	reply(w, r, out, err)
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	v := h.viewer(r)
	out, err := h.store.Get(r.Context(), v, chi.URLParam(r, "slug"))
	h.hidePrice(v, &out.Course)
	reply(w, r, out, err)
}

func (h *Handler) hidePrice(v Viewer, c *Course) {
	if !h.Sells && !v.Teacher {
		c.PriceCents = nil
	}
}

func (h *Handler) request(w http.ResponseWriter, r *http.Request) {
	v, slug := h.viewer(r), chi.URLParam(r, "slug")
	course, err := h.store.Get(r.Context(), v, slug)
	if err == nil && course.Open {
		writeErr(w, http.StatusConflict, "você já tem acesso a este curso")
		return
	}
	if err == nil {
		err = h.store.RequestAccess(r.Context(), v.UserID, slug)
	}
	reply(w, r, nil, err)
}

func (h *Handler) open(r *http.Request) (Lesson, error) {
	return h.store.GetLesson(r.Context(), h.viewer(r), chi.URLParam(r, "slug"), chi.URLParam(r, "id"))
}

func (h *Handler) lesson(w http.ResponseWriter, r *http.Request) {
	l, err := h.open(r)
	reply(w, r, l, err)
}

// Playback is where the player is and, when it might not open, why.
type Playback struct {
	Kind     string `json:"kind"`
	EmbedURL string `json:"embed_url"`
	// Link opens the video outside Ascend; only for Drive, where the viewer
	// may need to pick another Google account.
	Link string `json:"link,omitempty"`
	// ShareWith is the account the teacher must make an editor of the file.
	ShareWith string `json:"share_with,omitempty"`
}

func (h *Handler) play(w http.ResponseWriter, r *http.Request) {
	l, err := h.open(r)
	if err == nil && l.videoRef == "" {
		err = ErrNotFound
	}
	if err != nil {
		reply(w, r, nil, err)
		return
	}
	v := h.viewer(r)
	out := Playback{Kind: l.videoKind}
	switch l.videoKind {
	case VideoYouTube:
		out.EmbedURL = "https://www.youtube-nocookie.com/embed/" + l.videoRef + "?rel=0"
	case VideoDrive:
		out.EmbedURL = "https://drive.google.com/file/d/" + l.videoRef + "/preview"
		out.Link = VideoLink(l.videoKind, l.videoRef)
		if h.drive != nil {
			p, err := h.drive.Play(r.Context(), l.videoRef, v.Email)
			if err != nil {
				// The player may still work, if access was given by hand.
				slog.WarnContext(r.Context(), "share course video", "file", l.videoRef, "err", err)
			}
			if v.Teacher {
				out.ShareWith = p.ShareWith
			}
		}
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) setDone(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Done bool `json:"done"`
	}
	if !decode(w, r, &body) {
		return
	}
	l, err := h.open(r)
	if err == nil {
		err = h.store.SetDone(r.Context(), h.viewer(r).UserID, l.ID, body.Done)
	}
	reply(w, r, nil, err)
}

func (h *Handler) answerQuiz(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Answer []string `json:"answer"`
	}
	if !decode(w, r, &body) {
		return
	}
	l, err := h.open(r)
	var out Verdict
	if err == nil {
		out, err = h.store.AnswerQuiz(r.Context(), h.viewer(r).UserID, l, chi.URLParam(r, "question"), body.Answer)
	}
	reply(w, r, out, err)
}

// --- teacher: courses ------------------------------------------------------

var slugFormat = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

func (in *CourseInput) validate() error {
	in.Slug, in.Title = strings.TrimSpace(in.Slug), strings.TrimSpace(in.Title)
	if in.Title == "" {
		return errors.New("dê um título ao curso")
	}
	if !slugFormat.MatchString(in.Slug) {
		return errors.New("o endereço do curso só pode ter letras minúsculas sem acento, números e hífens")
	}
	if in.PriceCents != nil && *in.PriceCents < 500 {
		return errors.New("o preço mínimo é R$ 5,00")
	}
	if in.Billing == "" {
		in.Billing = "monthly"
	}
	if in.Billing != "monthly" && in.Billing != "once" {
		return errors.New("a cobrança é mensal ou única")
	}
	return nil
}

func (h *Handler) createCourse(w http.ResponseWriter, r *http.Request) {
	var in CourseInput
	if !decode(w, r, &in) || !valid(w, in.validate()) {
		return
	}
	reply(w, r, map[string]string{"slug": in.Slug}, h.store.CreateCourse(r.Context(), in))
}

func (h *Handler) updateCourse(w http.ResponseWriter, r *http.Request) {
	var in CourseInput
	if !decode(w, r, &in) || !valid(w, in.validate()) {
		return
	}
	reply(w, r, map[string]string{"slug": in.Slug}, h.store.UpdateCourse(r.Context(), chi.URLParam(r, "slug"), in))
}

func (h *Handler) deleteCourse(w http.ResponseWriter, r *http.Request) {
	reply(w, r, nil, h.store.DeleteCourse(r.Context(), chi.URLParam(r, "slug")))
}

func (h *Handler) saveLesson(w http.ResponseWriter, r *http.Request) {
	var in LessonInput
	if !decode(w, r, &in) {
		return
	}
	in.Title = strings.TrimSpace(in.Title)
	if in.Title == "" {
		writeErr(w, http.StatusUnprocessableEntity, "dê um título à aula")
		return
	}
	id, err := h.store.SaveLesson(r.Context(), chi.URLParam(r, "slug"), chi.URLParam(r, "id"), in)
	if err != nil {
		reply(w, r, nil, err)
		return
	}
	out := map[string]string{"id": id}
	// Better to find out now than when the first student presses play.
	if kind, ref, _ := ParseVideo(in.VideoLink); kind == VideoDrive && h.drive != nil {
		if account, err := h.drive.Protect(r.Context(), ref); err != nil {
			slog.WarnContext(r.Context(), "protect course video", "file", ref, "err", err)
			out["warning"] = fmt.Sprintf("A aula foi salva, mas o Ascend não consegue liberar este vídeo. No Drive, torne %s editora do arquivo e salve de novo.", account)
		}
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) deleteLesson(w http.ResponseWriter, r *http.Request) {
	reply(w, r, nil, h.store.DeleteLesson(r.Context(), chi.URLParam(r, "slug"), chi.URLParam(r, "id")))
}

func (h *Handler) reorder(w http.ResponseWriter, r *http.Request) {
	var body struct {
		IDs []string `json:"ids"`
	}
	if !decode(w, r, &body) {
		return
	}
	reply(w, r, nil, h.store.Reorder(r.Context(), chi.URLParam(r, "slug"), body.IDs))
}

// --- teacher: classes ------------------------------------------------------

func (h *Handler) classes(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.Classes(r.Context())
	reply(w, r, out, err)
}

func (h *Handler) saveClass(w http.ResponseWriter, r *http.Request) {
	var in ClassInput
	if !decode(w, r, &in) {
		return
	}
	in.Name = strings.TrimSpace(in.Name)
	if in.Name == "" {
		writeErr(w, http.StatusUnprocessableEntity, "dê um nome à turma")
		return
	}
	id, err := h.store.SaveClass(r.Context(), chi.URLParam(r, "id"), in)
	reply(w, r, map[string]string{"id": id}, err)
}

func (h *Handler) deleteClass(w http.ResponseWriter, r *http.Request) {
	reply(w, r, nil, h.store.DeleteClass(r.Context(), chi.URLParam(r, "id")))
}

func (h *Handler) addMembers(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Emails    []string `json:"emails"`
		ExpiresOn *string  `json:"expires_on"`
	}
	if !decode(w, r, &body) || !valid(w, checkDay(body.ExpiresOn)) {
		return
	}
	if len(body.Emails) == 0 {
		writeErr(w, http.StatusUnprocessableEntity, "informe ao menos um e-mail")
		return
	}
	for i, e := range body.Emails {
		e = strings.ToLower(strings.TrimSpace(e))
		if a, err := mail.ParseAddress(e); err != nil || a.Address != e {
			writeErr(w, http.StatusUnprocessableEntity, fmt.Sprintf("%q não é um e-mail válido; ninguém foi adicionado", body.Emails[i]))
			return
		}
		body.Emails[i] = e
	}
	reply(w, r, nil, h.store.AddMembers(r.Context(), chi.URLParam(r, "id"), body.Emails, body.ExpiresOn))
}

func (h *Handler) removeMember(w http.ResponseWriter, r *http.Request) {
	reply(w, r, nil, h.store.RemoveMember(r.Context(), chi.URLParam(r, "id"), chi.URLParam(r, "email")))
}

func (h *Handler) requests(w http.ResponseWriter, r *http.Request) {
	out, err := h.store.Requests(r.Context())
	reply(w, r, out, err)
}

func (h *Handler) approve(w http.ResponseWriter, r *http.Request) {
	var body struct {
		CourseSlug string  `json:"course_slug"`
		UserID     string  `json:"user_id"`
		ClassID    string  `json:"class_id"`
		ExpiresOn  *string `json:"expires_on"`
	}
	if !decode(w, r, &body) || !valid(w, checkDay(body.ExpiresOn)) {
		return
	}
	reply(w, r, nil, h.store.Approve(r.Context(), body.CourseSlug, body.UserID, body.ClassID, body.ExpiresOn))
}

func (h *Handler) dismiss(w http.ResponseWriter, r *http.Request) {
	reply(w, r, nil, h.store.Dismiss(r.Context(), chi.URLParam(r, "slug"), chi.URLParam(r, "user")))
}

// --- helpers ---------------------------------------------------------------

func checkDay(day *string) error {
	if day == nil {
		return nil
	}
	if _, err := time.Parse(time.DateOnly, *day); err != nil {
		return errors.New("data inválida: use AAAA-MM-DD")
	}
	return nil
}

func valid(w http.ResponseWriter, err error) bool {
	if err != nil {
		writeErr(w, http.StatusUnprocessableEntity, err.Error())
	}
	return err == nil
}

func decode(w http.ResponseWriter, r *http.Request, into any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 256*1024)).Decode(into); err != nil {
		writeErr(w, http.StatusBadRequest, "não entendi os dados enviados")
		return false
	}
	return true
}

// reply answers with body (204 when nil) or with what the error means.
func reply(w http.ResponseWriter, r *http.Request, body any, err error) {
	switch {
	case err == nil && body == nil:
		w.WriteHeader(http.StatusNoContent)
	case err == nil:
		w.Header().Set("Cache-Control", "private, no-cache")
		writeJSON(w, http.StatusOK, body)
	case errors.Is(err, ErrNotFound):
		writeErr(w, http.StatusNotFound, "não encontrado")
	case errors.Is(err, ErrNoAccess):
		writeErr(w, http.StatusForbidden, err.Error())
	case errors.Is(err, ErrConflict):
		writeErr(w, http.StatusConflict, "já existe um curso com esse endereço")
	case errors.Is(err, ErrInvalid), errors.Is(err, ErrUnknownVideo), errors.Is(err, ErrUnknownAnswer):
		writeErr(w, http.StatusUnprocessableEntity, err.Error())
	default:
		slog.ErrorContext(r.Context(), "courses", "path", r.URL.Path, "err", err)
		writeErr(w, http.StatusInternalServerError, "algo deu errado aqui; tente de novo em um minuto")
	}
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}
