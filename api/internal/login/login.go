// Package login signs people in on Ascend's own address with their Google
// account, for who doesn't come through Pangolin.
package login

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
)

const (
	sessionCookie = "ascend_sessao"
	pendingCookie = "ascend_entrando"
	sessionTTL    = 30 * 24 * time.Hour
	pendingTTL    = 10 * time.Minute
)

type Config struct {
	ClientID, ClientSecret string
	// PublicURL is where people reach this site, path included
	// (https://ascend.example.org). At this host nobody is taken for who a
	// header says they are.
	PublicURL string
	// Only tests change these.
	AuthURL, TokenURL string
}

type Service struct {
	db     *sql.DB
	cfg    Config
	public *url.URL
	client *http.Client
	// userID finds who has this e-mail, creating the account on the first visit.
	userID func(ctx context.Context, email string) (string, error)
	now    func() time.Time
}

func New(db *sql.DB, cfg Config, userID func(context.Context, string) (string, error)) (*Service, error) {
	public, err := url.Parse(strings.TrimRight(cfg.PublicURL, "/"))
	if err != nil || public.Host == "" || (public.Scheme != "https" && public.Hostname() != "127.0.0.1") {
		return nil, errors.New("PUBLIC_URL must be the site's https address")
	}
	if cfg.AuthURL == "" {
		cfg.AuthURL = "https://accounts.google.com/o/oauth2/v2/auth"
	}
	if cfg.TokenURL == "" {
		cfg.TokenURL = "https://oauth2.googleapis.com/token"
	}
	return &Service{db: db, cfg: cfg, public: public, client: &http.Client{Timeout: 10 * time.Second}, userID: userID, now: time.Now}, nil
}

// Host is the address where the session, and nothing else, says who it is.
func (s *Service) Host() string { return s.public.Host }

func (s *Service) Routes(r chi.Router) {
	r.Get("/google", s.start)
	r.Get("/google/callback", s.callback)
	r.Post("/sair", s.logout)
}

// pending is what the browser holds between leaving for Google and coming back.
type pending struct {
	State    string `json:"s"`
	Nonce    string `json:"n"`
	Verifier string `json:"v"`
	To       string `json:"t"`
}

func (s *Service) start(w http.ResponseWriter, r *http.Request) {
	p := pending{State: secret(), Nonce: secret(), Verifier: secret(), To: safePath(r.URL.Query().Get("ir"))}
	raw, _ := json.Marshal(p)
	s.setCookie(w, pendingCookie, base64.RawURLEncoding.EncodeToString(raw), pendingTTL)
	challenge := sha256.Sum256([]byte(p.Verifier))
	q := url.Values{
		"client_id":             {s.cfg.ClientID},
		"redirect_uri":          {s.redirectURI()},
		"response_type":         {"code"},
		"scope":                 {"openid email"},
		"state":                 {p.State},
		"nonce":                 {p.Nonce},
		"code_challenge":        {base64.RawURLEncoding.EncodeToString(challenge[:])},
		"code_challenge_method": {"S256"},
		"prompt":                {"select_account"},
	}
	http.Redirect(w, r, s.cfg.AuthURL+"?"+q.Encode(), http.StatusFound)
}

func (s *Service) callback(w http.ResponseWriter, r *http.Request) {
	p := readPending(r)
	s.setCookie(w, pendingCookie, "", -1)
	q := r.URL.Query()
	if q.Get("error") != "" { // gave up at Google's page
		s.leave(w, r, "/entrar?ir="+url.QueryEscape(p.To))
		return
	}
	token, err := s.finish(r.Context(), p, q)
	if err != nil {
		slog.WarnContext(r.Context(), "google login refused", "err", err)
		s.leave(w, r, "/entrar?erro=1&ir="+url.QueryEscape(p.To))
		return
	}
	s.setCookie(w, sessionCookie, token, sessionTTL)
	s.leave(w, r, p.To)
}

func (s *Service) finish(ctx context.Context, p pending, q url.Values) (string, error) {
	if p.State == "" || q.Get("state") != p.State {
		return "", errors.New("state doesn't match")
	}
	email, err := s.emailFor(ctx, q.Get("code"), p)
	if err != nil {
		return "", err
	}
	id, err := s.userID(ctx, email)
	if err != nil {
		return "", errors.New("find or create the user")
	}
	return s.open(ctx, id)
}

// emailFor trades the code for who signed in. The answer comes straight from
// Google over TLS, which is what vouches for it (OpenID Connect 3.1.3.7, item 6).
func (s *Service) emailFor(ctx context.Context, code string, p pending) (string, error) {
	form := url.Values{
		"grant_type": {"authorization_code"}, "code": {code}, "code_verifier": {p.Verifier},
		"client_id": {s.cfg.ClientID}, "client_secret": {s.cfg.ClientSecret}, "redirect_uri": {s.redirectURI()},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.cfg.TokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", errors.New("build token request")
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := s.client.Do(req)
	if err != nil {
		return "", errors.New("google didn't answer")
	}
	defer res.Body.Close()
	body, err := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if err != nil || res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("google answered %d", res.StatusCode)
	}
	var out struct {
		IDToken string `json:"id_token"`
	}
	if json.Unmarshal(body, &out) != nil {
		return "", errors.New("unreadable token answer")
	}
	return s.checkIDToken(out.IDToken, p.Nonce)
}

func (s *Service) checkIDToken(token, nonce string) (string, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return "", errors.New("malformed id token")
	}
	raw, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		return "", errors.New("malformed id token")
	}
	var c struct {
		Issuer   string `json:"iss"`
		Audience string `json:"aud"`
		Expires  int64  `json:"exp"`
		Nonce    string `json:"nonce"`
		Email    string `json:"email"`
		Verified bool   `json:"email_verified"`
	}
	if err := json.NewDecoder(bytes.NewReader(raw)).Decode(&c); err != nil {
		return "", errors.New("malformed id token")
	}
	switch {
	case c.Issuer != "https://accounts.google.com" && c.Issuer != "accounts.google.com":
		return "", errors.New("id token from someone else")
	case c.Audience != s.cfg.ClientID:
		return "", errors.New("id token for someone else")
	case c.Expires <= s.now().Unix():
		return "", errors.New("id token expired")
	case nonce == "" || c.Nonce != nonce:
		return "", errors.New("id token from another login")
	case !c.Verified || !strings.Contains(c.Email, "@"):
		return "", errors.New("e-mail not verified")
	}
	return strings.ToLower(strings.TrimSpace(c.Email)), nil
}

// --- sessions --------------------------------------------------------------

func (s *Service) open(ctx context.Context, userID string) (string, error) {
	token := secret()
	if _, err := s.db.ExecContext(ctx, `INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)`,
		hash(token), userID, s.now().Add(sessionTTL)); err != nil {
		return "", fmt.Errorf("open session: %w", err)
	}
	if _, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE expires_at < now()`); err != nil {
		slog.WarnContext(ctx, "delete old sessions", "err", err)
	}
	return token, nil
}

// Email says who the request's session belongs to; empty when there's none.
func (s *Service) Email(r *http.Request) (string, error) {
	c, err := r.Cookie(sessionCookie)
	if err != nil || c.Value == "" {
		return "", nil
	}
	var email string
	err = s.db.QueryRowContext(r.Context(), `SELECT u.email FROM sessions x JOIN users u ON u.id = x.user_id
		WHERE x.token_hash = $1 AND x.expires_at > now()`, hash(c.Value)).Scan(&email)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return email, err
}

// SameSite reports whether a request that changes something came from this
// site's own pages. The cookie's SameSite isn't enough: neighbours under the
// same domain count as the same site.
func SameSite(r *http.Request) bool {
	if r.Method == http.MethodGet || r.Method == http.MethodHead || r.Method == http.MethodOptions {
		return true
	}
	origin, err := url.Parse(r.Header.Get("Origin"))
	return err == nil && origin.Host != "" && strings.EqualFold(origin.Host, r.Host)
}

func (s *Service) logout(w http.ResponseWriter, r *http.Request) {
	if !SameSite(r) {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	if c, err := r.Cookie(sessionCookie); err == nil {
		if _, err := s.db.ExecContext(r.Context(), `DELETE FROM sessions WHERE token_hash = $1`, hash(c.Value)); err != nil {
			slog.ErrorContext(r.Context(), "close session", "err", err)
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
	}
	s.setCookie(w, sessionCookie, "", -1)
	w.WriteHeader(http.StatusNoContent)
}

// --- helpers ---------------------------------------------------------------

func (s *Service) redirectURI() string { return s.public.String() + "/api/v1/login/google/callback" }

func (s *Service) leave(w http.ResponseWriter, r *http.Request, path string) {
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, s.public.String()+path, http.StatusFound)
}

func (s *Service) setCookie(w http.ResponseWriter, name, value string, ttl time.Duration) {
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: value, Path: s.public.Path + "/", MaxAge: int(ttl / time.Second),
		HttpOnly: true, Secure: s.public.Scheme == "https", SameSite: http.SameSiteLaxMode,
	})
}

func readPending(r *http.Request) pending {
	p := pending{}
	if c, err := r.Cookie(pendingCookie); err == nil {
		if raw, err := base64.RawURLEncoding.DecodeString(c.Value); err == nil {
			_ = json.Unmarshal(raw, &p)
		}
	}
	p.To = safePath(p.To)
	return p
}

// safePath keeps the way back inside the site.
func safePath(p string) string {
	if !strings.HasPrefix(p, "/") || strings.HasPrefix(p, "//") || strings.ContainsAny(p, "\\\r\n\t") {
		return "/"
	}
	return p
}

func hash(token string) []byte {
	h := sha256.Sum256([]byte(token))
	return h[:]
}

func secret() string {
	b := make([]byte, 32)
	_, _ = rand.Read(b) // never fails; crashes the program if it can't
	return base64.RawURLEncoding.EncodeToString(b)
}
