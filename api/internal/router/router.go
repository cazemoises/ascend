package router

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/caze/ascend/api/internal/auth"
	"github.com/caze/ascend/api/internal/handler"
	"github.com/caze/ascend/api/internal/lessons"
	appmw "github.com/caze/ascend/api/internal/middleware"
	"github.com/caze/ascend/api/internal/store"
)

var allowedOrigins = map[string]struct{}{
	"http://localhost:5173": {},
	"http://localhost:5174": {},
}

// Option customizes optional features of the router.
type Option func(*options)

type options struct {
	lessons *lessons.Service
}

// WithLessons enables the /lessons routes backed by the Drive folder. Without
// it (no Drive credentials configured) those routes answer 503.
func WithLessons(svc *lessons.Service) Option {
	return func(o *options) { o.lessons = svc }
}

func New(s *store.Store, pa *appmw.PangolinAuth, rl *appmw.RateLimiter, hub *handler.LiveHub, roomHub *handler.RoomHub, opts ...Option) chi.Router {
	var o options
	for _, opt := range opts {
		opt(&o)
	}
	r := chi.NewRouter()
	r.Use(cors)
	r.Use(middleware.RequestID)
	r.Use(requestLogger)
	r.Get("/healthz", handler.Health)
	r.Route("/api/v1", func(r chi.Router) {
		// Resolves identity from Remote-Email for every route below; never
		// rejects by itself. Routes that require a signed-in caller add
		// auth.RequireAuthenticated.
		r.Use(pa.Middleware)
		// Lets a real teacher preview the app as a student (X-View-As), never
		// the other way around. Must run after PangolinAuth and before any
		// RequireRole check.
		r.Use(appmw.ViewAs)

		r.Get("/auth/me", handler.Me)

		ch := handler.NewChallengesHandler(s)
		teacherOnly := auth.RequireRole("teacher")
		r.With(auth.RequireAuthenticated, teacherOnly).Post("/list-items/{id}/http-lab", ch.CreateHTTPLab)
		r.Route("/challenges", func(r chi.Router) {
			ch.Routes(r)
			r.Get("/", ch.List)
			r.With(auth.RequireAuthenticated, ch.ChallengeAccess).Get("/{id}/stats", ch.Stats)
			r.With(auth.RequireAuthenticated, ch.ChallengeAccess).Get("/{id}/submissions/last", ch.GetLastSubmission)
			r.With(auth.RequireAuthenticated, rl.Handler, ch.ChallengeAccess).Post("/{id}/submissions", ch.CreateSubmission)
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAuthenticated, teacherOnly)
				r.Post("/", ch.Create)
				r.Post("/import", ch.Import)
				r.With(ch.ChallengeAccess).Put("/{id}", ch.Update)
				r.With(ch.ChallengeAccess).Delete("/{id}", ch.Delete)
				r.With(ch.ChallengeAccess).Post("/{id}/test-cases", ch.CreateTestCase)
				r.With(ch.ChallengeAccess).Put("/{id}/test-cases", ch.ReplaceTestCases)
				r.With(ch.ChallengeAccess).Get("/{id}/test-cases", ch.ListTestCases)
			})
		})
		cch := handler.NewChallengeCollectionsHandler(s)
		r.Route("/challenge-collections", func(r chi.Router) {
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAuthenticated, teacherOnly)
				r.Get("/", cch.List)
				r.Post("/", cch.Create)
				r.Patch("/reorder", cch.Reorder)
				r.Patch("/{id}", cch.Update)
				r.Delete("/{id}", cch.Delete)
			})
		})
		cgh := handler.NewChallengeGroupsHandler(s)
		r.Route("/challenge-groups", func(r chi.Router) {
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAuthenticated, teacherOnly)
				r.Get("/", cgh.List)
				r.Post("/", cgh.Create)
				r.Patch("/reorder", cgh.Reorder)
				r.Patch("/{id}", cgh.Update)
				r.Delete("/{id}", cgh.Delete)
			})
		})

		r.With(auth.RequireAuthenticated).Get("/submissions", ch.ListMySubmissions)
		r.Get("/submissions/{id}", ch.GetSubmission)

		lhv := handler.NewLiveSessionsHandler(s, hub, roomHub)
		r.Route("/live-sessions", func(r chi.Router) {
			r.Use(auth.RequireAuthenticated)
			r.Get("/", lhv.List)
			r.Post("/", lhv.Create)
			r.Get("/{id}", lhv.Get)
			r.Post("/{id}/join", lhv.Join)
			r.Post("/{id}/finish", lhv.Finish)
			r.Get("/{id}/dashboard", lhv.Dashboard)
			r.Get("/{id}/results", lhv.Results)
			r.Post("/{id}/rounds", lhv.CreateRounds)
			r.Post("/{id}/rounds/{round_id}/start", lhv.StartRound)
			r.Post("/{id}/rounds/{round_id}/end", lhv.EndRound)
			r.Get("/{id}/rounds/{round_id}/live-status", lhv.LiveRoundStatus)
			r.Get("/{id}/current-round", lhv.CurrentRound)
			r.Get("/{id}/events", lhv.Events)
			r.Get("/{id}/rooms", lhv.ListRooms)
			r.Get("/{id}/rooms/{list_item_id}/ws", lhv.RoomWS)
			r.Post("/{id}/rooms/{list_item_id}/mark-done", lhv.MarkRoomDone)
			r.Post("/{id}/rooms/{list_item_id}/force-end", lhv.ForceEndRoom)
			r.Get("/{id}/rooms/{list_item_id}/result", lhv.RoomResult)
		})

		// Class recordings and Gemini notes from the mentoring Drive folder.
		// Students see meetings in the mentoring slot (LESSONS_* env) unless
		// the teacher hid or showed one by hand; the teacher sees all of them.
		// Video/notes only serve files of lessons the caller can see.
		lsh := lessons.NewHandler(o.lessons)
		lsh.ID = func(r *http.Request) string { return chi.URLParam(r, "id") }
		// Effective role, so "ver como aluno" shows exactly what students see.
		lsh.IsTeacher = func(r *http.Request) bool {
			claims, ok := auth.FromContext(r.Context())
			return ok && claims.Role == "teacher"
		}
		r.Route("/lessons", func(r chi.Router) {
			r.Use(auth.RequireAuthenticated)
			r.Get("/", lsh.List)
			r.Get("/{id}/video", lsh.Video)
			r.Get("/{id}/notes", lsh.Notes)
			r.With(teacherOnly).Put("/{id}/visibility", lsh.SetVisibility)
		})

		th := handler.NewTeacherHandler(s)
		r.With(auth.RequireAuthenticated, teacherOnly).Get("/teacher/students-overview", th.StudentsOverview)

		lh := handler.NewListsHandler(s)
		ah := handler.NewAssessmentsHandler(s)
		r.Route("/lists", func(r chi.Router) {
			// Public: anyone can browse published lists, no accounts
			// required. An authenticated teacher additionally sees their own
			// drafts (PangolinAuth already ran above, so claims are present
			// whenever Pangolin/DEV_FAKE_EMAIL identified the caller).
			r.Get("/", lh.List)
			r.Get("/{id}", lh.Get)
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAuthenticated, teacherOnly)
				r.Post("/", lh.Create)
				r.Post("/import", lh.Import)
				r.Patch("/{id}", lh.Update)
				r.Delete("/{id}", lh.Delete)
				r.Post("/{id}/items", lh.CreateItem)
				r.Patch("/{id}/reorder", lh.Reorder)
			})
		})
		r.Route("/list-items", func(r chi.Router) {
			r.Get("/{id}/assessment", ah.Get)
			r.With(auth.RequireAuthenticated, teacherOnly).Get("/{id}/assessment/authoring", ah.Authoring)
			r.With(auth.RequireAuthenticated, teacherOnly).Post("/{id}/assessment", ah.Save)
			r.With(auth.RequireAuthenticated, rl.Handler).Post("/{id}/answers", ah.Answer)
			r.With(auth.RequireAuthenticated).Get("/{id}/answers", ah.Attempts)
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAuthenticated, teacherOnly)
				r.Patch("/{id}", lh.UpdateItem)
				r.Delete("/{id}", lh.DeleteItem)
			})
			// Any authenticated user can mark their own completion — Pangolin
			// now provisions a real account per caller, so claims.UserID always
			// identifies a specific student here.
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAuthenticated)
				r.Post("/{id}/complete", lh.CompleteItem)
				r.Delete("/{id}/complete", lh.UncompleteItem)
			})
		})
	})
	return r
}

func cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if _, ok := allowedOrigins[origin]; ok {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		}

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func requestLogger(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
		next.ServeHTTP(ww, r)
		slog.InfoContext(r.Context(), "request",
			"method", r.Method,
			"path", r.URL.Path,
			"status", ww.Status(),
			"latency_ms", time.Since(start).Milliseconds(),
			"request_id", middleware.GetReqID(r.Context()),
		)
	})
}
