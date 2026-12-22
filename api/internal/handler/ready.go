package handler

import (
	"net/http"
	"sync/atomic"
)

// Readiness answers whether this instance should receive traffic. It starts
// ready (the server only listens after connecting and migrating) and turns
// off when a deploy asks the process to stop, so the gateway moves to the
// new version before the connections close.
//
// It deliberately doesn't look at PostgreSQL or Redis: a hiccup in something
// every instance shares would take all of them out at once.
type Readiness struct {
	version  string
	draining atomic.Bool
}

func NewReadiness(version string) *Readiness { return &Readiness{version: version} }

// Drain makes every following check fail.
func (rd *Readiness) Drain() { rd.draining.Store(true) }

func (rd *Readiness) ServeHTTP(w http.ResponseWriter, _ *http.Request) {
	status, code := "ready", http.StatusOK
	if rd.draining.Load() {
		status, code = "draining", http.StatusServiceUnavailable
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, code, map[string]string{"status": status, "version": rd.version})
}

// Version tells which commit this instance was built from. The site shows it
// next to its own, so a half-finished deploy is visible without opening the
// server.
func Version(version string) http.HandlerFunc {
	return func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, map[string]string{"version": version})
	}
}
