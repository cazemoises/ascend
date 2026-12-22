package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestReadinessTurnsOffWhenDraining(t *testing.T) {
	rd := NewReadiness("abc123")
	check := func() *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		rd.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/readyz", nil))
		return w
	}
	if w := check(); w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "abc123") {
		t.Fatalf("ready = %d %s, want 200 with the version", w.Code, w.Body)
	}
	rd.Drain()
	if w := check(); w.Code != http.StatusServiceUnavailable {
		t.Fatalf("draining = %d, want 503", w.Code)
	}
}
