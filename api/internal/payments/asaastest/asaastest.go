// Package asaastest is a stand-in for the payment provider: the few routes
// Ascend calls, with charges that a test can mark as paid.
package asaastest

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"
)

type Charge struct {
	ID           string `json:"id"`
	Status       string `json:"status"`
	DueDate      string `json:"dueDate"`
	InvoiceURL   string `json:"invoiceUrl"`
	External     string `json:"externalReference"`
	Subscription string `json:"subscription,omitempty"`
}

type Server struct {
	mu        sync.Mutex
	n         int
	Key       string
	BaseURL   string // where invoice pages live
	Customers []map[string]any
	charges   []*Charge
	subs      map[string]string // id → our reference
	Created   int               // charges and subscriptions opened
}

func New(key string) *Server { return &Server{Key: key, subs: map[string]string{}} }

// Set changes the status of the purchase's charge with this due date ("" for
// every one), as the payer, the bank or the clock would.
func (s *Server) Set(external, due, status string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, c := range s.charges {
		if c.External == external && (due == "" || c.DueDate == due) {
			c.Status = status
		}
	}
}

// Next adds the following month's charge of a subscription.
func (s *Server) Next(external, due string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, ext := range s.subs {
		if ext == external {
			s.add(ext, due, id)
		}
	}
}

func (s *Server) Subscribed(external string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, ext := range s.subs {
		if ext == external {
			return true
		}
	}
	return false
}

func (s *Server) id(prefix string) string {
	s.n++
	return fmt.Sprintf("%s_%d_%d", prefix, time.Now().UnixNano(), s.n)
}

func (s *Server) add(external, due, sub string) *Charge {
	id := s.id("pay")
	c := &Charge{ID: id, Status: "PENDING", DueDate: due, InvoiceURL: s.BaseURL + "/i/" + id, External: external, Subscription: sub}
	s.charges = append(s.charges, c)
	return c
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	defer s.mu.Unlock()
	path := strings.Trim(strings.TrimPrefix(r.URL.Path, "/v3"), "/")

	// The invoice page and its button.
	if id, ok := strings.CutPrefix(path, "i/"); ok {
		for _, c := range s.charges {
			if c.ID != id {
				continue
			}
			if r.Method == http.MethodPost {
				c.Status = "RECEIVED"
			}
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			fmt.Fprintf(w, `<h1>Fatura de teste</h1><p>%s, vence %s</p><form method="post"><button>Pagar</button></form>`, c.Status, c.DueDate)
			return
		}
	}

	w.Header().Set("Content-Type", "application/json")
	fail := func(code int, msg string) {
		w.WriteHeader(code)
		_ = json.NewEncoder(w).Encode(map[string]any{"errors": []map[string]string{{"code": "invalid", "description": msg}}})
	}
	if r.Header.Get("access_token") != s.Key {
		fail(http.StatusUnauthorized, "chave inválida")
		return
	}
	answer := func(v any) { _ = json.NewEncoder(w).Encode(v) }
	list := func(v []*Charge) { answer(map[string]any{"data": append([]*Charge{}, v...), "hasMore": false}) }
	var body map[string]any
	if r.Method == http.MethodPost {
		_ = json.NewDecoder(r.Body).Decode(&body)
	}
	text := func(k string) string { v, _ := body[k].(string); return v }

	switch parts := strings.Split(path, "/"); {
	case r.Method == http.MethodPost && path == "customers":
		s.Customers = append(s.Customers, body)
		answer(map[string]string{"id": s.id("cus")})
	case r.Method == http.MethodPost && path == "subscriptions":
		id := s.id("sub")
		s.subs[id] = text("externalReference")
		s.Created++
		s.add(s.subs[id], text("nextDueDate"), id)
		answer(map[string]string{"id": id})
	case r.Method == http.MethodPost && path == "payments":
		s.Created++
		answer(s.add(text("externalReference"), text("dueDate"), ""))
	case r.Method == http.MethodGet && path == "subscriptions":
		found := []map[string]string{}
		for id, ext := range s.subs {
			if ext == r.URL.Query().Get("externalReference") {
				found = append(found, map[string]string{"id": id})
			}
		}
		answer(map[string]any{"data": found})
	case r.Method == http.MethodGet && path == "payments":
		var found []*Charge
		for _, c := range s.charges {
			if c.External == r.URL.Query().Get("externalReference") {
				found = append(found, c)
			}
		}
		list(found)
	case r.Method == http.MethodGet && len(parts) == 3 && parts[0] == "subscriptions":
		var found []*Charge
		for _, c := range s.charges {
			if c.Subscription == parts[1] {
				found = append(found, c)
			}
		}
		list(found)
	case r.Method == http.MethodGet && len(parts) == 2 && parts[0] == "payments":
		for _, c := range s.charges {
			if c.ID == parts[1] {
				answer(c)
				return
			}
		}
		fail(http.StatusNotFound, "")
	case r.Method == http.MethodDelete && len(parts) == 2:
		delete(s.subs, parts[1])
		kept := s.charges[:0]
		for _, c := range s.charges {
			if (c.ID == parts[1] || c.Subscription == parts[1]) && (c.Status == "PENDING" || c.Status == "OVERDUE") {
				continue
			}
			kept = append(kept, c)
		}
		s.charges = kept
		answer(map[string]any{"deleted": true, "id": parts[1]})
	default:
		fail(http.StatusNotFound, "")
	}
}
