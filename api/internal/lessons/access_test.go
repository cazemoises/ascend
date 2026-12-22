package lessons

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type fakeSharer struct {
	perms   map[string][]Permission
	listErr error
	delErr  error
	shared  []string
	removed []string
}

func (f *fakeSharer) Account() string { return "ascend@sa" }

func (f *fakeSharer) Protect(context.Context, string) error { return nil }

func (f *fakeSharer) Permissions(_ context.Context, id string) ([]Permission, error) {
	return f.perms[id], f.listErr
}

func (f *fakeSharer) Share(_ context.Context, id, email string) (string, error) {
	f.shared = append(f.shared, id+":"+email)
	pid := "perm-" + email
	f.perms[id] = append(f.perms[id], Permission{ID: pid, Type: "user", Role: "reader", Email: email})
	return pid, nil
}

func (f *fakeSharer) Unshare(_ context.Context, id, pid string) error {
	if f.delErr != nil {
		return f.delErr
	}
	f.removed = append(f.removed, id+":"+pid)
	return nil
}

type memGrants struct {
	rows    map[string]Grant
	saveErr error
}

func (m *memGrants) Save(_ context.Context, g Grant) error {
	if m.saveErr != nil {
		return m.saveErr
	}
	m.rows[g.FileID+g.Email] = g
	return nil
}

func (m *memGrants) ForFile(_ context.Context, id string) ([]Grant, error) {
	var out []Grant
	for _, g := range m.rows {
		if g.FileID == id {
			out = append(out, g)
		}
	}
	return out, nil
}

func (m *memGrants) Delete(_ context.Context, g Grant) error {
	delete(m.rows, g.FileID+g.Email)
	return nil
}

func sharingService() (*Service, *fakeSharer, *memGrants) {
	sh := &fakeSharer{perms: map[string][]Permission{}}
	gr := &memGrants{rows: map[string]Grant{}}
	svc := NewService(meetFolderSource(), "root", time.Minute).
		WithSchedule(fridayEvenings()).
		WithVisibility(&fakeVisibility{overrides: map[string]bool{}}).
		WithSharing(sh, gr)
	return svc, sh, gr
}

func TestService_PlaySharesOnceWithTheStudent(t *testing.T) {
	svc, sh, gr := sharingService()
	ctx := context.Background()
	for range 2 {
		p, err := svc.Play(ctx, "v-fri", "Maria@Gmail.com")
		if err != nil || !p.Shared || p.EmbedURL != "https://drive.google.com/file/d/v-fri/preview" {
			t.Fatalf("play = %+v, %v", p, err)
		}
	}
	if len(sh.shared) != 1 || len(gr.rows) != 1 {
		t.Errorf("shared %v, grants %v; want one of each", sh.shared, gr.rows)
	}
}

func TestService_PlayLeavesExistingAccessAlone(t *testing.T) {
	for _, p := range []Permission{
		{ID: "a", Type: "anyone", Role: "reader"},
		{ID: "b", Type: "user", Role: "owner", Email: "maria@gmail.com"},
	} {
		svc, sh, gr := sharingService()
		sh.perms["v-fri"] = []Permission{p}
		if got, err := svc.Play(context.Background(), "v-fri", "maria@gmail.com"); err != nil || !got.Shared {
			t.Fatalf("play = %+v, %v", got, err)
		}
		if len(sh.shared) != 0 || len(gr.rows) != 0 {
			t.Errorf("%s: must not share or record a grant", p.Type)
		}
	}
}

func TestService_PlayUndoesShareItCannotRecord(t *testing.T) {
	svc, sh, gr := sharingService()
	gr.saveErr = errors.New("db down")
	if p, err := svc.Play(context.Background(), "v-fri", "m@g.com"); err == nil || p.Shared {
		t.Fatalf("play = %+v, %v; want an error", p, err)
	}
	if len(sh.removed) != 1 {
		t.Errorf("removed = %v, want the unrecorded permission", sh.removed)
	}
}

func TestService_HidingTakesBackOnlyWhatAscendGave(t *testing.T) {
	svc, sh, gr := sharingService()
	ctx := context.Background()
	sh.perms["v-fri"] = []Permission{{ID: "by-hand", Type: "user", Role: "reader", Email: "joao@gmail.com"}}
	for _, email := range []string{"joao@gmail.com", "maria@gmail.com"} {
		if _, err := svc.Play(ctx, "v-fri", email); err != nil {
			t.Fatal(err)
		}
	}
	hide, show := false, true
	if err := svc.SetVisibility(ctx, "v-fri", &show); err != nil || len(sh.removed) != 0 {
		t.Fatalf("showing must not revoke: %v, %v", err, sh.removed)
	}
	sh.delErr = errors.New("drive down")
	if err := svc.SetVisibility(ctx, "v-fri", &hide); !errors.Is(err, ErrStillShared) || len(gr.rows) != 1 {
		t.Fatalf("failed revoke: err %v, grants %v", err, gr.rows)
	}
	sh.delErr = nil
	if err := svc.SetVisibility(ctx, "v-fri", &hide); err != nil {
		t.Fatal(err)
	}
	if strings.Join(sh.removed, ",") != "v-fri:perm-maria@gmail.com" || len(gr.rows) != 0 {
		t.Errorf("removed %v, grants %v", sh.removed, gr.rows)
	}
}

func TestHandler_PlayTellsOnlyTheTeacherWhoToShareWith(t *testing.T) {
	svc, sh, _ := sharingService()
	sh.listErr = ErrCannotShare
	h := NewHandler(svc)
	play := func() (p Playback) {
		req := httptest.NewRequest(http.MethodPost, "/", nil)
		req.SetPathValue("id", "v-fri")
		w := httptest.NewRecorder()
		h.Play(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d", w.Code)
		}
		if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
			t.Fatal(err)
		}
		return p
	}
	if p := play(); p.Shared || p.ShareWith != "" || p.EmbedURL == "" {
		t.Errorf("student playback = %+v", p)
	}
	h.IsTeacher = func(*http.Request) bool { return true }
	if p := play(); p.ShareWith != "ascend@sa" {
		t.Errorf("teacher playback = %+v", p)
	}
}
