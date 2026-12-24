package handler

import (
	"context"
	"net/http"
	"strings"

	"github.com/caze/ascend/api/internal/auth"
)

type MeResponse struct {
	ID    string `json:"id"`
	Email string `json:"email"`
	// RealRole is the caller's role in the database, unaffected by
	// middleware.ViewAs. EffectiveRole is what's actually being enforced
	// for this request (RequireRole checks it) — the frontend renders
	// against EffectiveRole but only shows the "view as" toggle when
	// RealRole is "teacher".
	RealRole      string `json:"real_role"`
	EffectiveRole string `json:"effective_role"`
	// What the navigation offers: the mentoring recordings, and the courses
	// once there is one to show.
	SeesRecordings bool `json:"sees_recordings"`
	HasCourses     bool `json:"has_courses"`
	// Whether courses with a price can be paid for here.
	CanBuy bool `json:"can_buy"`
}

// Sections says which optional parts of the site a student gets.
type Sections func(ctx context.Context, email string) (recordings, courses bool, err error)

// MeWith is Me plus the sections the caller has; teachers have all of them.
func MeWith(sections Sections, canBuy bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		claims, ok := auth.FromContext(r.Context())
		if !ok {
			writeError(w, http.StatusUnauthorized, "not authenticated")
			return
		}
		recordings, courses := true, true
		if claims.Role != "teacher" {
			var err error
			if recordings, courses, err = sections(r.Context(), claims.Email); err != nil {
				writeError(w, http.StatusInternalServerError, "internal server error")
				return
			}
		}
		writeJSON(w, http.StatusOK, MeResponse{
			ID: claims.UserID, Email: claims.Email, RealRole: claims.RealRole, EffectiveRole: claims.Role,
			SeesRecordings: recordings, HasCourses: courses, CanBuy: canBuy,
		})
	}
}

// Me returns the caller's identity as resolved by middleware.PangolinAuth
// from the Remote-Email header. 401 when no identity was resolved (neither
// the header nor DEV_FAKE_EMAIL was present upstream).
func Me(w http.ResponseWriter, r *http.Request) {
	claims, ok := auth.FromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "not authenticated")
		return
	}
	writeJSON(w, http.StatusOK, MeResponse{
		ID:            claims.UserID,
		Email:         claims.Email,
		RealRole:      claims.RealRole,
		EffectiveRole: claims.Role,
		// Without courses configured, everyone sees the recordings.
		SeesRecordings: true,
	})
}

// LoginOptions tells the site whether it can offer to sign someone in: only
// at host, the address without Pangolin in front.
func LoginOptions(host string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]bool{"google": host != "" && strings.EqualFold(r.Host, host)})
	}
}
