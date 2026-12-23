//go:build integration

package router_test

import (
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/caze/ascend/api/internal/courses"
	appmw "github.com/caze/ascend/api/internal/middleware"
	"github.com/caze/ascend/api/internal/payments"
	"github.com/caze/ascend/api/internal/payments/asaastest"
	"github.com/caze/ascend/api/internal/router"
	"github.com/caze/ascend/api/internal/store"
)

// Walks the scenarios of openspec/changes/pagamentos-e-homologacao through
// the production router, against a stand-in for the provider.
func TestPayments(t *testing.T) {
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
	s := store.New(db, nil)
	const (
		teacher = "p-prof@example.com"
		buyer   = "p-comprador@example.com"
		mentee  = "p-mentorado@example.com"
		cpf     = "529.982.247-25"
	)
	clean := func() {
		db.ExecContext(ctx, `DELETE FROM courses WHERE slug LIKE 'p-%'`)
		db.ExecContext(ctx, `DELETE FROM classes WHERE name LIKE 'p-%' OR name LIKE 'Compradores: p-%'`)
		db.ExecContext(ctx, `DELETE FROM users WHERE email LIKE 'p-%'`)
	}
	clean()
	t.Cleanup(clean)
	for _, e := range []string{teacher, buyer, mentee} {
		if _, err := s.CreateUser(ctx, e, "unused"); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.ExecContext(ctx, `UPDATE users SET role = 'teacher' WHERE email = $1`, teacher); err != nil {
		t.Fatal(err)
	}

	bank := asaastest.New("key")
	srv := httptest.NewServer(bank)
	t.Cleanup(srv.Close)
	svc := payments.NewService(db, payments.NewAsaas(srv.URL+"/v3", "key"))
	cs := courses.NewStore(db)
	pa := appmw.NewPangolinAuth(s, "")
	r := router.New(s, pa, nil, router.WithCourses(cs), router.WithPayments(svc, "segredo"))

	type m = map[string]any
	do := func(h http.Handler, header m, method, path string, body any) *httptest.ResponseRecorder {
		var rd io.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rd = strings.NewReader(string(b))
		}
		req := httptest.NewRequest(method, "/api/v1"+path, rd)
		for k, v := range header {
			req.Header.Set(k, v.(string))
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		return w
	}
	call := func(email, method, path string, body any, want int, into any) {
		t.Helper()
		w := do(r, m{"Remote-Email": email}, method, path, body)
		if w.Code != want {
			t.Fatalf("%s %s as %s = %d %s; want %d", method, path, email, w.Code, w.Body, want)
		}
		if into != nil {
			if err := json.Unmarshal(w.Body.Bytes(), into); err != nil {
				t.Fatal(err)
			}
		}
	}
	purchaseID := func(email string) (id string) {
		t.Helper()
		if err := db.QueryRowContext(ctx, `SELECT p.id FROM purchases p JOIN users u ON u.id = p.user_id
			WHERE u.email = $1 ORDER BY p.created_at DESC LIMIT 1`, email).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	hook := func(token, ref string) int {
		return do(r, m{"asaas-access-token": token}, "POST", "/payments/webhook",
			m{"event": "PAYMENT_RECEIVED", "payment": m{"externalReference": ref, "status": "RECEIVED"}}).Code
	}
	open := func(email, slug string) bool {
		t.Helper()
		var c struct{ Open bool }
		call(email, "GET", "/courses/"+slug, nil, 200, &c)
		return c.Open
	}

	course := func(slug, billing string, price any) {
		t.Helper()
		call(teacher, "POST", "/courses", m{"slug": slug, "title": slug, "published": true, "price_cents": price, "billing": billing}, 200, nil)
	}
	course("p-mensal", "monthly", 6000)
	course("p-unico", "once", 19990)
	course("p-sem-preco", "monthly", nil)
	call(teacher, "POST", "/courses", m{"slug": "p-barato", "title": "x", "price_cents": 499}, 422, nil)

	who := m{"name": "Fulana de Tal", "cpf": cpf}
	call(buyer, "POST", "/courses/p-sem-preco/purchase", who, 409, nil)
	call(buyer, "POST", "/courses/p-mensal/purchase", m{"name": "Fulana de Tal", "cpf": "529.982.247-24"}, 422, nil)
	call(buyer, "POST", "/courses/p-mensal/purchase", m{"name": "Fulana", "cpf": cpf}, 422, nil)
	if bank.Created != 0 || len(bank.Customers) != 0 {
		t.Fatal("something was created for an invalid buyer")
	}
	if w := do(r, m{"Remote-Email": buyer}, "GET", "/courses/p-mensal/purchase", nil); strings.TrimSpace(w.Body.String()) != "null" {
		t.Errorf("purchase before buying = %s", w.Body)
	}

	// Several clicks at once, one charge.
	var wg sync.WaitGroup
	urls := make([]string, 5)
	for i := range urls {
		wg.Add(1)
		go func() {
			defer wg.Done()
			w := do(r, m{"Remote-Email": buyer}, "POST", "/courses/p-mensal/purchase", who)
			var p payments.Purchase
			_ = json.Unmarshal(w.Body.Bytes(), &p)
			urls[i] = p.InvoiceURL
		}()
	}
	wg.Wait()
	for _, u := range urls {
		if u == "" || u != urls[0] {
			t.Fatalf("invoices differ: %v", urls)
		}
	}
	if bank.Created != 1 {
		t.Fatalf("%d charges created", bank.Created)
	}
	var kept int
	if err := db.QueryRowContext(ctx, `SELECT count(*) FROM purchases p WHERE p::text LIKE '%Fulana%' OR p::text LIKE '%52998224725%'`).Scan(&kept); err != nil || kept != 0 {
		t.Fatalf("name or CPF stored: %d, %v", kept, err)
	}

	// A notification opens nothing by itself.
	id := purchaseID(buyer)
	if code := hook("errado", id); code != 401 {
		t.Errorf("forged webhook = %d", code)
	}
	if code := hook("segredo", id); code != 200 || open(buyer, "p-mensal") {
		t.Errorf("unpaid charge opened the course (webhook %d)", code)
	}
	bank.Set(id, "", "RECEIVED")
	if open(buyer, "p-mensal") {
		t.Error("open before asking the provider")
	}
	for range 2 { // delivered twice
		if code := hook("segredo", id); code != 200 {
			t.Fatalf("webhook = %d", code)
		}
	}
	if !open(buyer, "p-mensal") {
		t.Fatal("paid and still closed")
	}
	call(buyer, "POST", "/courses/p-mensal/purchase", who, 409, nil)
	var p payments.Purchase
	call(buyer, "GET", "/courses/p-mensal/purchase", nil, 200, &p)
	if p.Status != "active" || p.PaidUntil == nil {
		t.Errorf("purchase after paying = %+v", p)
	}
	var sales []struct{ Email string }
	call(teacher, "GET", "/sales", nil, 200, &sales)
	if len(sales) != 1 || sales[0].Email != buyer {
		t.Errorf("sales = %+v", sales)
	}
	call(buyer, "GET", "/sales", nil, 403, nil)

	// What the teacher adjusts by hand lasts until the next payment.
	if _, err := db.ExecContext(ctx, `UPDATE class_members SET expires_on = '2099-01-01' WHERE email = $1`, buyer); err != nil {
		t.Fatal(err)
	}
	hook("segredo", id)
	var until string
	member := func() string {
		if err := db.QueryRowContext(ctx, `SELECT COALESCE(to_char(expires_on, 'YYYY-MM-DD'), 'never') FROM class_members WHERE email = $1`, buyer).Scan(&until); err != nil {
			t.Fatal(err)
		}
		return until
	}
	if member() != "2099-01-01" {
		t.Errorf("manual date overwritten: %s", until)
	}
	next := time.Now().AddDate(0, 1, 0).Format(time.DateOnly)
	bank.Next(id, next)
	bank.Set(id, next, "CONFIRMED")
	hook("segredo", id)
	if member() == "2099-01-01" || until <= next {
		t.Errorf("renewal did not move the date: %s", until)
	}

	// Cancelling keeps what was paid; the refund takes it back.
	call(buyer, "DELETE", "/courses/p-mensal/purchase", nil, 204, nil)
	if bank.Subscribed(id) || !open(buyer, "p-mensal") {
		t.Error("cancel: still charging, or closed before the end")
	}
	call(buyer, "DELETE", "/courses/p-mensal/purchase", nil, 404, nil)
	bank.Set(id, "", "REFUNDED")
	hook("segredo", id)
	if open(buyer, "p-mensal") {
		t.Error("refunded and still open")
	}

	// Paid once: no end. A mentee keeps the recordings after buying.
	var class struct{ ID string }
	call(teacher, "POST", "/classes", m{"name": "p-mentoria", "sees_recordings": true, "courses": []string{}}, 200, &class)
	call(teacher, "POST", "/classes/"+class.ID+"/members", m{"emails": []string{mentee}}, 204, nil)
	call(mentee, "POST", "/courses/p-unico/purchase", who, 200, nil)
	once := purchaseID(mentee)

	// The price changed before paying: another charge, the old one gone.
	call(teacher, "PUT", "/courses/p-unico", m{"slug": "p-unico", "title": "p-unico", "published": true, "price_cents": 9900, "billing": "once"}, 200, nil)
	call(mentee, "POST", "/courses/p-unico/purchase", who, 200, &p)
	if p.PriceCents != 9900 || purchaseID(mentee) == once {
		t.Errorf("old price kept: %+v", p)
	}
	once = purchaseID(mentee)
	bank.Set(once, "", "CONFIRMED")
	// No webhook this time: looking at the page is enough.
	if _, err := db.ExecContext(ctx, `UPDATE purchases SET synced_at = now() - interval '1 minute' WHERE id = $1`, once); err != nil {
		t.Fatal(err)
	}
	call(mentee, "GET", "/courses/p-unico/purchase", nil, 200, &p)
	if !p.Paid || p.PaidUntil != nil || !open(mentee, "p-unico") {
		t.Errorf("paid once = %+v", p)
	}
	var me struct {
		Rec bool `json:"sees_recordings"`
		Buy bool `json:"can_buy"`
	}
	if call(mentee, "GET", "/auth/me", nil, 200, &me); !me.Rec || !me.Buy {
		t.Errorf("mentee after buying = %+v", me)
	}

	// Abandoned: cancelled by the rounds, there too.
	call(buyer, "POST", "/courses/p-mensal/purchase", who, 200, nil)
	id = purchaseID(buyer)
	if _, err := db.ExecContext(ctx, `UPDATE purchases SET created_at = now() - interval '8 days' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	stop, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	svc.Run(stop, time.Hour)
	if bank.Subscribed(id) {
		t.Error("abandoned purchase still charging")
	}

	// Without payment configured, a priced course still takes requests.
	plain := router.New(s, pa, nil, router.WithCourses(cs))
	if w := do(plain, m{"Remote-Email": buyer}, "POST", "/courses/p-mensal/request", nil); w.Code != 204 {
		t.Errorf("request without payments = %d %s", w.Code, w.Body)
	}

	// A challenge's history is the caller's own, not the class's.
	ch, err := s.CreateChallenge(ctx, store.CreateChallengeRequest{Slug: "p-desafio", Title: "p", Difficulty: "easy"})
	if err != nil {
		t.Fatal(err)
	}
	defer db.ExecContext(ctx, `DELETE FROM challenges WHERE id = $1`, ch.ID)
	defer db.ExecContext(ctx, `DELETE FROM submissions WHERE challenge_id = $1`, ch.ID)
	if _, err := db.ExecContext(ctx, `INSERT INTO submissions (challenge_id, user_id, language, source_code, status)
		SELECT $1, id, 'python', 'x', 'accepted' FROM users WHERE email = $2`, ch.ID, mentee); err != nil {
		t.Fatal(err)
	}
	for who, want := range map[string]int{mentee: 1, buyer: 0} {
		var subs []struct{ ID string }
		if call(who, "GET", "/challenges/"+ch.ID+"/submissions", nil, 200, &subs); len(subs) != want {
			t.Errorf("%s sees %d submissions, want %d", who, len(subs), want)
		}
	}

	// Being someone else by cookie exists only in staging.
	as := m{"Cookie": appmw.TestPersonCookie + "=" + "p-prof%40example.com"}
	if w := do(r, as, "GET", "/auth/me", nil); w.Code != 401 {
		t.Errorf("production accepted the test cookie: %d", w.Code)
	}
	hom := router.New(s, appmw.NewPangolinAuth(s, "").WithTestPeople([]string{"P-Testador@example.com"}), nil, router.WithCourses(cs))
	for _, tt := range []struct {
		name, host, signedIn string
		want                 int
	}{
		{"tester through the portal", "site.example.com", "p-testador@example.com", 200},
		{"student through the portal", "site.example.com", buyer, 403},
		{"nobody signed in", "site.example.com", "", 403},
		{"tunnel", "localhost:8089", "", 200},
	} {
		req := httptest.NewRequest("GET", "/api/v1/auth/me", nil)
		req.Host = tt.host
		req.Header.Set("Cookie", as["Cookie"].(string))
		if tt.signedIn != "" {
			req.Header.Set("Remote-Email", tt.signedIn)
		}
		w := httptest.NewRecorder()
		hom.ServeHTTP(w, req)
		if w.Code != tt.want || (tt.want == 200) != strings.Contains(w.Body.String(), teacher) {
			t.Errorf("%s: %d %s", tt.name, w.Code, w.Body)
		}
	}
	if w := do(r, m{"Remote-Email": teacher}, "GET", "/test-people", nil); w.Code != 404 {
		t.Errorf("production lists people: %d", w.Code)
	}
}
