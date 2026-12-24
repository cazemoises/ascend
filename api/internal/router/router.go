package router

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"

	"github.com/caze/ascend/api/internal/auth"
	"github.com/caze/ascend/api/internal/courses"
	"github.com/caze/ascend/api/internal/handler"
	"github.com/caze/ascend/api/internal/lessons"
	"github.com/caze/ascend/api/internal/login"
	appmw "github.com/caze/ascend/api/internal/middleware"
	"github.com/caze/ascend/api/internal/payments"
	"github.com/caze/ascend/api/internal/store"
)

var allowedOrigins = map[string]struct{}{
	"http://localhost:5173": {},
	"http://localhost:5174": {},
}

// Option customizes optional features of the router.
type Option func(*options)

type options struct {
	lessons      *lessons.Service
	courses      *courses.Store
	payments     *payments.Service
	webhookToken string
	login        *login.Service
	testPeople   http.HandlerFunc
}

// WithCourses enables the recorded courses and the classes that open them.
func WithCourses(s *courses.Store) Option {
	return func(o *options) { o.courses = s }
}

// WithPayments lets students buy courses. An empty webhookToken leaves the
// provider's notifications off.
func WithPayments(svc *payments.Service, webhookToken string) Option {
	return func(o *options) { o.payments, o.webhookToken = svc, webhookToken }
}

// WithLogin lets people sign in on Ascend itself, without Pangolin.
func WithLogin(l *login.Service) Option {
	return func(o *options) { o.login = l }
}

// WithTestPeople lists who a tester can be, in staging.
func WithTestPeople(h http.HandlerFunc) Option {
	return func(o *options) { o.testPeople = h }
}

// WithLessons enables the /lessons routes backed by the Drive folder. Without
// it (no Drive credentials configured) those routes answer 503.
func WithLessons(svc *lessons.Service) Option {
	return func(o *options) { o.lessons = svc }
}

func New(s *store.Store, pa *appmw.PangolinAuth, rl *appmw.RateLimiter, opts ...Option) chi.Router {
	var o options
	for _, opt := range opts {
		opt(&o)
	}
	r := chi.NewRouter()
	r.Use(cors)
	r.Use(middleware.RequestID)
	r.Use(requestLogger)
	// The proxy in front talks straight to the api, so nginx's gzip doesn't
	// cover it; the challenge list alone is ~140KB of JSON.
	r.Use(middleware.Compress(5, "application/json"))
	// Ceiling for what no handler limits by itself; importing a whole track
	// is the largest thing anyone sends.
	r.Use(middleware.RequestSize(4 << 20))
	r.Get("/healthz", handler.Health)
	var pay *payments.Handler
	if o.payments != nil {
		pay = payments.NewHandler(o.payments, o.webhookToken, func(r *http.Request) (string, string) {
			claims, _ := auth.FromContext(r.Context())
			return claims.UserID, claims.Email
		})
		// Called by the provider, which isn't anyone's identity.
		r.Post("/api/v1/payments/webhook", pay.Webhook)
	}
	// Signing in comes before having an identity, so it's outside of what
	// follows. The site asks first whether there is a login to offer.
	loginHost := ""
	if o.login != nil {
		loginHost = o.login.Host()
	}
	r.Get("/api/v1/auth/options", handler.LoginOptions(loginHost))
	if o.login != nil {
		r.Route("/api/v1/login", o.login.Routes)
	}
	r.Route("/api/v1", func(r chi.Router) {
		// Resolves identity from Remote-Email for every route below; never
		// rejects by itself. Routes that require a signed-in caller add
		// auth.RequireAuthenticated.
		r.Use(pa.Middleware)
		// Lets a real teacher preview the app as a student (X-View-As), never
		// the other way around. Must run after PangolinAuth and before any
		// RequireRole check.
		r.Use(appmw.ViewAs)

		if o.courses != nil {
			r.Get("/auth/me", handler.MeWith(o.courses.Sections, pay != nil))
		} else {
			r.Get("/auth/me", handler.Me)
		}

		if o.testPeople != nil {
			r.Get("/test-people", o.testPeople)
		}

		ch := handler.NewChallengesHandler(s)
		teacherOnly := auth.RequireRole("teacher")
		r.Route("/challenges", func(r chi.Router) {
			// Addresses use the slug; everything below works with the id.
			r.Use(ch.ResolveSlug)
			ch.Routes(r)
			r.With(auth.RequireAuthenticated).Get("/", ch.List)
			r.With(auth.RequireAuthenticated, ch.RequireVisible).Get("/{id}/stats", ch.Stats)
			r.With(auth.RequireAuthenticated).Get("/{id}/submissions/last", ch.GetLastSubmission)
			r.With(auth.RequireAuthenticated, ch.RequireVisible, rl.Handler).Post("/{id}/submissions", ch.CreateSubmission)
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAuthenticated, teacherOnly)
				r.Post("/", ch.Create)
				r.Post("/import", ch.Import)
				r.Put("/{id}", ch.Update)
				r.Delete("/{id}", ch.Delete)
				r.Post("/{id}/test-cases", ch.CreateTestCase)
				r.Put("/{id}/test-cases", ch.ReplaceTestCases)
				r.Get("/{id}/test-cases", ch.ListTestCases)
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
		lsh.Email = func(r *http.Request) string {
			claims, _ := auth.FromContext(r.Context())
			return claims.Email
		}
		if o.courses != nil {
			lsh.SeesRecordings = func(r *http.Request) bool {
				claims, _ := auth.FromContext(r.Context())
				if claims.Role == "teacher" {
					return true
				}
				ok, err := o.courses.SeesRecordings(r.Context(), claims.Email)
				if err != nil {
					slog.ErrorContext(r.Context(), "check recordings access", "err", err)
				}
				return ok
			}

			// Not o.lessons directly: a nil *Service in the interface isn't nil.
			var drive courses.Drive
			if o.lessons != nil {
				drive = o.lessons
			}
			csh := courses.NewHandler(o.courses, drive, func(r *http.Request) courses.Viewer {
				claims, _ := auth.FromContext(r.Context())
				return courses.Viewer{UserID: claims.UserID, Email: claims.Email, Teacher: claims.Role == "teacher"}
			})
			csh.Sells = pay != nil
			// The shop window: what is published, without its lessons.
			csh.PublicRoutes(r)
			r.Group(func(r chi.Router) {
				r.Use(auth.RequireAuthenticated)
				csh.Routes(r, teacherOnly)
				if pay != nil {
					pay.Routes(r, teacherOnly)
				}
			})
		}
		r.Route("/lessons", func(r chi.Router) {
			r.Use(auth.RequireAuthenticated)
			r.Get("/", lsh.List)
			r.Post("/{id}/play", lsh.Play)
			r.Get("/{id}/notes", lsh.Notes)
			r.With(teacherOnly).Put("/{id}/visibility", lsh.SetVisibility)
		})

		// Design journey: DDD/POO cases (classify concepts, build the classes,
		// keep the rules, write the code), checked against an answer key.
		dh := handler.NewDesignHandler(s)
		r.Route("/design", func(r chi.Router) {
			r.Use(auth.RequireAuthenticated)
			r.Get("/cases", dh.List)
			r.Get("/cases/{slug}", dh.Get)
			r.Put("/cases/{slug}/marks", dh.SaveMarks)
			r.Post("/cases/{slug}/steps/{step}/answers", dh.Answer)
			r.Delete("/cases/{slug}/steps/{step}/answers", dh.ResetAnswers)
		})

		th := handler.NewTeacherHandler(s)
		r.With(auth.RequireAuthenticated, teacherOnly).Get("/teacher/students-overview", th.StudentsOverview)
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
