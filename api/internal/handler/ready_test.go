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

func TestVersionReportsTheCommit(t *testing.T) {
	w := httptest.NewRecorder()
	Version("abc123")(w, httptest.NewRequest(http.MethodGet, "/api/v1/version", nil))
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"version":"abc123"`) {
		t.Fatalf("version = %d %s", w.Code, w.Body)
	}
	if w.Header().Get("Cache-Control") != "no-store" {
		t.Error("a cached version would lie after a deploy")
	}
}
