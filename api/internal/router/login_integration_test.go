//go:build integration

package router_test

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/caze/ascend/api/internal/courses"
	"github.com/caze/ascend/api/internal/login"
	appmw "github.com/caze/ascend/api/internal/middleware"
	"github.com/caze/ascend/api/internal/router"
	"github.com/caze/ascend/api/internal/store"
)

// A stand-in for Google: answers the code with what the test puts in claims.
type fakeGoogle struct {
	*httptest.Server
	claims map[string]any
	form   url.Values
}

func newFakeGoogle(t *testing.T) *fakeGoogle {
	g := &fakeGoogle{claims: map[string]any{}}
	g.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		g.form = r.PostForm
		raw, _ := json.Marshal(g.claims)
		_ = json.NewEncoder(w).Encode(map[string]string{"id_token": "x." + base64.RawURLEncoding.EncodeToString(raw) + ".y"})
	}))
	t.Cleanup(g.Close)
	return g
}

func TestOwnLogin(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; requires disposable PostgreSQL")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	ctx := context.Background()
	const buyer, boss = "l-comprador@example.com", "l-prof@example.com"
	clean := func() {
		db.ExecContext(ctx, `DELETE FROM users WHERE email LIKE 'l-%@example.com'`)
		db.ExecContext(ctx, `DELETE FROM courses WHERE slug LIKE 'l-%'`)
	}
	clean()
	t.Cleanup(clean)
	if _, err := db.ExecContext(ctx, `INSERT INTO users (email, password_hash, role) VALUES ($1, 'x', 'teacher')`, boss); err != nil {
		t.Fatal(err)
	}
	if _, err := db.ExecContext(ctx, `INSERT INTO courses (slug, title, published) VALUES ('l-aberto', 'Aberto', true), ('l-rascunho', 'Rascunho', false)`); err != nil {
		t.Fatal(err)
	}

	google := newFakeGoogle(t)
	var api http.Handler
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { api.ServeHTTP(w, r) }))
	t.Cleanup(site.Close)

	s := store.New(db, nil)
	pa := appmw.NewPangolinAuth(s, boss) // would be who everyone is, if the header or the dev default counted
	svc, err := login.New(db, login.Config{
		ClientID: "cliente", ClientSecret: "segredo", PublicURL: site.URL, AuthURL: google.URL + "/auth", TokenURL: google.URL + "/token",
	}, func(ctx context.Context, email string) (string, error) {
		u, err := pa.FindOrCreateUser(ctx, email)
		return u.ID, err
	})
	if err != nil {
		t.Fatal(err)
	}
	build := func(testers []string) http.Handler {
		p := appmw.NewPangolinAuth(s, boss).WithSessions(svc.Host(), svc.Email)
		if testers != nil {
			p = p.WithTestPeople(testers)
		}
		return router.New(s, p, nil, router.WithCourses(courses.NewStore(db)), router.WithLogin(svc))
	}
	api = build(nil)

	browser := func() *http.Client {
		jar, _ := cookiejar.New(nil)
		return &http.Client{Jar: jar, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	}
	do := func(c *http.Client, method, path string, header ...string) (*http.Response, string) {
		t.Helper()
		req, _ := http.NewRequest(method, site.URL+path, nil)
		for i := 0; i < len(header); i += 2 {
			req.Header.Set(header[i], header[i+1])
		}
		res, err := c.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var body struct {
			Email string `json:"email"`
			Role  string `json:"real_role"`
		}
		_ = json.NewDecoder(res.Body).Decode(&body)
		return res, body.Email
	}
	want := func(what string, res *http.Response, status int) {
		t.Helper()
		if res.StatusCode != status {
			t.Errorf("%s = %d, want %d", what, res.StatusCode, status)
		}
	}
	// signIn goes to Google and back; tamper changes the way back.
	signIn := func(c *http.Client, to string, claims map[string]any, tamper func(url.Values)) string {
		t.Helper()
		res, _ := do(c, "GET", "/api/v1/login/google?ir="+url.QueryEscape(to))
		want("start", res, http.StatusFound)
		at, _ := url.Parse(res.Header.Get("Location"))
		q := at.Query()
		if q.Get("redirect_uri") != site.URL+"/api/v1/login/google/callback" || q.Get("code_challenge_method") != "S256" {
			t.Fatalf("request to google = %s", at)
		}
		google.claims = map[string]any{"iss": "https://accounts.google.com", "aud": "cliente", "nonce": q.Get("nonce"),
			"exp": time.Now().Add(time.Hour).Unix(), "email": buyer, "email_verified": true}
		for k, v := range claims {
			google.claims[k] = v
		}
		back := url.Values{"state": {q.Get("state")}, "code": {"codigo"}}
		if tamper != nil {
			tamper(back)
		}
		res, _ = do(c, "GET", "/api/v1/login/google/callback?"+back.Encode())
		want("callback", res, http.StatusFound)
		return strings.TrimPrefix(res.Header.Get("Location"), site.URL)
	}

	// Before signing in: only the shop window, whatever the headers say.
	anon := browser()
	res, _ := do(anon, "GET", "/api/v1/auth/me", "Remote-Email", boss)
	want("me with a forged header", res, 401)
	for path, status := range map[string]int{
		"/api/v1/courses": 200, "/api/v1/courses/l-aberto": 200, "/api/v1/courses/l-rascunho": 404,
		"/api/v1/challenges": 401, "/api/v1/submissions": 401, "/api/v1/lessons": 401, "/api/v1/design/cases": 401, "/api/v1/classes": 401,
	} {
		res, _ := do(anon, "GET", path, "Remote-Email", boss)
		want(path, res, status)
	}

	// Signing in opens an account and comes back to where the person was.
	c := browser()
	if to := signIn(c, "/cursos/l-aberto", nil, nil); to != "/cursos/l-aberto" {
		t.Errorf("came back to %q", to)
	}
	if google.form.Get("client_secret") != "segredo" || google.form.Get("code_verifier") == "" {
		t.Errorf("token request = %v", google.form)
	}
	if _, email := do(c, "GET", "/api/v1/auth/me", "Remote-Email", boss); email != buyer {
		t.Errorf("signed in as %q", email)
	}
	res, _ = do(c, "GET", "/api/v1/classes")
	want("a new account isn't a teacher", res, 403)

	// Another site can't act with this session.
	res, _ = do(c, "POST", "/api/v1/courses/l-aberto/request", "Origin", "https://outro.example.com")
	want("post from another site", res, 403)
	res, _ = do(c, "POST", "/api/v1/courses/l-aberto/request", "Origin", site.URL)
	want("post from this site", res, 204)

	// Leaving ends the session for whoever copied the cookie too.
	stolen := browser()
	u, _ := url.Parse(site.URL)
	stolen.Jar.SetCookies(u, c.Jar.Cookies(u))
	res, _ = do(c, "POST", "/api/v1/login/sair", "Origin", "https://outro.example.com")
	want("another site signing out", res, 403)
	res, _ = do(c, "POST", "/api/v1/login/sair", "Origin", site.URL)
	want("sign out", res, 204)
	res, _ = do(stolen, "GET", "/api/v1/auth/me")
	want("the old cookie", res, 401)

	// An old session is no session.
	c = browser()
	signIn(c, "/", nil, nil)
	if _, err := db.ExecContext(ctx, `UPDATE sessions SET expires_at = now() - interval '1 second'`); err != nil {
		t.Fatal(err)
	}
	res, _ = do(c, "GET", "/api/v1/auth/me")
	want("expired session", res, 401)

	// What must not sign anyone in.
	for name, bad := range map[string]map[string]any{
		"unverified e-mail": {"email_verified": false}, "another app's token": {"aud": "outro"}, "another issuer": {"iss": "https://falso.example.com"},
		"expired token": {"exp": time.Now().Add(-time.Minute).Unix()}, "another login's token": {"nonce": "outro"},
	} {
		c := browser()
		if to := signIn(c, "/cursos", bad, nil); !strings.HasPrefix(to, "/entrar?erro=1") {
			t.Errorf("%s: came back to %q", name, to)
		}
		res, _ := do(c, "GET", "/api/v1/auth/me")
		want(name, res, 401)
	}
	c = browser()
	if to := signIn(c, "/", nil, func(q url.Values) { q.Set("state", "outro") }); !strings.HasPrefix(to, "/entrar?erro=1") {
		t.Errorf("wrong state: came back to %q", to)
	}
	for _, evil := range []string{"//mal.example.com", "https://mal.example.com", `/\mal.example.com`} {
		if to := signIn(browser(), evil, nil, nil); to != "/" {
			t.Errorf("way back %q became %q", evil, to)
		}
	}

	// Staging at its own address: anyone sees the window, only testers get in,
	// and only they can be someone else.
	api = build([]string{boss})
	as := func(c *http.Client, who string) {
		c.Jar.SetCookies(u, []*http.Cookie{{Name: "ascend_as", Value: who, Path: "/"}})
	}
	c = browser()
	as(c, url.QueryEscape(boss))
	res, _ = do(c, "GET", "/api/v1/auth/me")
	want("staging: choosing a person without signing in", res, 401)
	signIn(c, "/", nil, nil)
	res, _ = do(c, "GET", "/api/v1/auth/me")
	want("staging: not a tester", res, 403)
	c = browser()
	signIn(c, "/", map[string]any{"email": boss}, nil)
	as(c, url.QueryEscape(buyer))
	if _, email := do(c, "GET", "/api/v1/auth/me"); email != buyer {
		t.Errorf("staging: tester is %q", email)
	}
	as(c, appmw.Nobody)
	res, _ = do(c, "GET", "/api/v1/auth/me")
	want("staging: tester as nobody", res, 401)
}
