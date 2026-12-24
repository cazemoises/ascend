package middleware

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strings"

	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/lib/pq"

	"github.com/caze/ascend/api/internal/auth"
	"github.com/caze/ascend/api/internal/login"
	"github.com/caze/ascend/api/internal/store"
)

const remoteEmailHeader = "Remote-Email"

// PangolinAuth establishes request identity from the Remote-Email header
// forwarded by the Pangolin proxy in front of this deployment — there is no
// login form, password, or token. It never rejects a request itself; routes
// that require a signed-in caller wrap with auth.RequireAuthenticated.
type PangolinAuth struct {
	store        *store.Store
	devFakeEmail string
	testers      map[string]bool // nil outside homologação
	// At ownHost, session says who it is and the header is ignored.
	ownHost string
	session func(r *http.Request) (email string, err error)
}

// WithSessions serves host without Pangolin in front: there, only a session
// opened on Ascend itself identifies someone, and Remote-Email means nothing.
func (m *PangolinAuth) WithSessions(host string, session func(*http.Request) (string, error)) *PangolinAuth {
	m.ownHost, m.session = strings.ToLower(host), session
	return m
}

// TestPersonCookie says who a tester in staging wants to be; Nobody is
// someone who hasn't signed in.
const (
	TestPersonCookie = "ascend_as"
	Nobody           = "ninguem"
)

// WithTestPeople accepts the identity in TestPersonCookie, from whoever is in
// testers or came through a tunnel to the machine itself, and keeps everyone
// else out. For homologação only: a tester can be anyone.
func (m *PangolinAuth) WithTestPeople(testers []string) *PangolinAuth {
	m.testers = map[string]bool{}
	for _, t := range testers {
		if t = normalizeEmail(t); t != "" {
			m.testers[t] = true
		}
	}
	return m
}

// testerAs says who a request in homologação is, and whether it may be there.
func (m *PangolinAuth) testerAs(r *http.Request, signedIn string) (email string, ok bool) {
	if signedIn != "" {
		ok = m.testers[signedIn]
	} else {
		// No identity: the portal always sends one, so only a tunnel is fine.
		host := r.Host
		if h, _, err := net.SplitHostPort(host); err == nil {
			host = h
		}
		ok = host == "localhost" || host == "127.0.0.1"
	}
	if !ok {
		return "", false
	}
	if c, err := r.Cookie(TestPersonCookie); err == nil {
		if c.Value == Nobody {
			return "", true
		}
		if as, err := url.QueryUnescape(c.Value); err == nil && strings.Contains(as, "@") {
			return normalizeEmail(as), true
		}
	}
	return signedIn, true
}

// NewPangolinAuth wires the middleware to the user store. devFakeEmail
// simulates the Remote-Email header for local development without Pangolin
// in front — it is only consulted when the header itself is absent, so a
// real header always wins.
func NewPangolinAuth(s *store.Store, devFakeEmail string) *PangolinAuth {
	return &PangolinAuth{store: s, devFakeEmail: normalizeEmail(devFakeEmail)}
}

func (m *PangolinAuth) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		email := normalizeEmail(r.Header.Get(remoteEmailHeader))
		own := m.ownHost != "" && strings.EqualFold(r.Host, m.ownHost)
		if own {
			var err error
			if email, err = m.session(r); err != nil {
				slog.ErrorContext(r.Context(), "read session", "request_id", chimw.GetReqID(r.Context()))
				writeJSONError(w, http.StatusInternalServerError, "internal server error")
				return
			}
			if email != "" && !login.SameSite(r) {
				writeJSONError(w, http.StatusForbidden, "pedido de outro site")
				return
			}
		}
		// Whoever hasn't signed in at our own address sees what is public.
		if m.testers != nil && !(own && email == "") {
			var ok bool
			if email, ok = m.testerAs(r, email); !ok {
				writeJSONError(w, http.StatusForbidden, "a homologação é só para quem testa o Ascend")
				return
			}
		}
		if email == "" && !own {
			email = m.devFakeEmail
		}
		if email == "" {
			next.ServeHTTP(w, r)
			return
		}

		u, err := m.FindOrCreateUser(r.Context(), email)
		if err != nil {
			// PostgreSQL error messages/details may contain personal data. Log only
			// the SQLSTATE and request ID so failures can be correlated safely.
			code := ""
			var pgErr *pq.Error
			if errors.As(err, &pgErr) {
				code = string(pgErr.Code)
			}
			slog.ErrorContext(r.Context(), "identity lookup failed", "sqlstate", code,
				"canceled", errors.Is(err, context.Canceled),
				"deadline_exceeded", errors.Is(err, context.DeadlineExceeded),
				"request_id", chimw.GetReqID(r.Context()))
			writeJSONError(w, http.StatusInternalServerError, "internal server error")
			return
		}

		claims := auth.Claims{UserID: u.ID, Email: u.Email, Role: u.Role, RealRole: u.Role}
		next.ServeHTTP(w, r.WithContext(auth.NewContext(r.Context(), claims)))
	})
}

// FindOrCreateUser returns who has this e-mail, as a student on the first visit.
func (m *PangolinAuth) FindOrCreateUser(ctx context.Context, email string) (store.User, error) {
	u, _, err := m.store.GetUserByEmail(ctx, email)
	if err == nil {
		return u, nil
	}
	if !errors.Is(err, store.ErrNotFound) {
		return store.User{}, err
	}

	hash, err := randomPasswordPlaceholder()
	if err != nil {
		return store.User{}, err
	}
	u, err = m.store.CreateUser(ctx, email, hash)
	if err == nil {
		return u, nil
	}
	if !errors.Is(err, store.ErrConflict) {
		return store.User{}, err
	}

	// Lost a create race against a concurrent request for the same new
	// email — the row exists now.
	u, _, err = m.store.GetUserByEmail(ctx, email)
	return u, err
}

func normalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// randomPasswordPlaceholder satisfies the legacy NOT NULL column without doing
// expensive password hashing on concurrent first visits. The ! prefix makes it
// an invalid bcrypt hash, so this trusted-header account cannot use a password.
func randomPasswordPlaceholder() (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return "!pangolin:" + base64.RawURLEncoding.EncodeToString(buf), nil
}
