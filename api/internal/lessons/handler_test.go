package lessons

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type fakeMediaSource struct {
	fakeSource
	gotRange string
}

func (f *fakeMediaSource) OpenMedia(_ context.Context, id string, rng string) (*Media, error) {
	f.gotRange = rng
	h := http.Header{}
	h.Set("Content-Type", "video/mp4")
	h.Set("Content-Range", "bytes 0-3/10")
	h.Set("Content-Length", "4")
	h.Set("Set-Cookie", "leak=1")
	return &Media{StatusCode: http.StatusPartialContent, Header: h, Body: io.NopCloser(strings.NewReader("abcd"))}, nil
}

func (f *fakeMediaSource) ExportHTML(_ context.Context, _ string) (io.ReadCloser, error) {
	return io.NopCloser(strings.NewReader("<p>ata</p>")), nil
}

func newTestHandler() (*Handler, *fakeMediaSource) {
	src := &fakeMediaSource{fakeSource: fakeSource{files: []File{
		{ID: "v1", Name: "Aula (x)", MimeType: "video/mp4", CreatedTime: ts("2026-12-10T12:00:00Z")},
		{ID: "n1", Name: "Aula - Anotações do Gemini", MimeType: "application/vnd.google-apps.document", CreatedTime: ts("2026-12-10T12:01:00Z")},
	}}}
	return NewHandler(NewService(src, "folder", 0)), src
}

func serve(h http.HandlerFunc, id, rng string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	if rng != "" {
		req.Header.Set("Range", rng)
	}
	req.SetPathValue("id", id)
	w := httptest.NewRecorder()
	h(w, req)
	return w
}

func TestHandler_List(t *testing.T) {
	h, _ := newTestHandler()
	w := serve(h.List, "", "")
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d: %s", w.Code, w.Body)
	}
	var got []Lesson
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].VideoID != "v1" || got[0].NotesID != "n1" {
		t.Errorf("lessons = %+v", got)
	}
}

func TestHandler_VideoStreamsAllowedFileWithRange(t *testing.T) {
	h, src := newTestHandler()
	w := serve(h.Video, "v1", "bytes=0-3")

	if w.Code != http.StatusPartialContent {
		t.Fatalf("status = %d", w.Code)
	}
	if src.gotRange != "bytes=0-3" {
		t.Errorf("range forwarded = %q", src.gotRange)
	}
	if w.Body.String() != "abcd" || w.Header().Get("Content-Range") != "bytes 0-3/10" {
		t.Errorf("body=%q headers=%v", w.Body, w.Header())
	}
	if w.Header().Get("Set-Cookie") != "" {
		t.Error("upstream Set-Cookie must not be forwarded")
	}
}

func TestHandler_RejectsFilesOutsideFolderOrWrongKind(t *testing.T) {
	h, _ := newTestHandler()
	tests := []struct {
		name string
		fn   http.HandlerFunc
		id   string
	}{
		{"video of unknown id", h.Video, "someone-elses-file"},
		{"video of a document", h.Video, "n1"},
		{"notes of a video", h.Notes, "v1"},
		{"notes of unknown id", h.Notes, "zzz"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if w := serve(tt.fn, tt.id, ""); w.Code != http.StatusNotFound {
				t.Errorf("status = %d, want 404", w.Code)
			}
		})
	}
}

func TestHandler_NotesServedWithRestrictiveCSP(t *testing.T) {
	h, _ := newTestHandler()
	w := serve(h.Notes, "n1", "")
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "ata") {
		t.Fatalf("status=%d body=%q", w.Code, w.Body)
	}
	if csp := w.Header().Get("Content-Security-Policy"); !strings.Contains(csp, "default-src 'none'") || !strings.Contains(csp, "sandbox") {
		t.Errorf("CSP = %q", csp)
	}
}

func TestHandler_NotConfigured(t *testing.T) {
	h := NewHandler(nil)
	for _, fn := range []http.HandlerFunc{h.List, h.Video, h.Notes} {
		if w := serve(fn, "v1", ""); w.Code != http.StatusServiceUnavailable {
			t.Errorf("status = %d, want 503", w.Code)
		}
	}
}

func TestHandler_ListUpstreamError(t *testing.T) {
	src := &fakeSource{err: errors.New("drive down")}
	h := NewHandler(NewService(src, "folder", 0))
	if w := serve(h.List, "", ""); w.Code != http.StatusBadGateway {
		t.Errorf("status = %d, want 502", w.Code)
	}
}

func TestHandler_StudentsOnlyReachScheduledLessons(t *testing.T) {
	mf := meetFolderSource()
	src := &fakeMediaSource{}
	src.files, src.folders, src.notes = mf.files, mf.folders, mf.notes
	h := NewHandler(NewService(src, "root", time.Minute).WithSchedule(fridayEvenings()))

	if w := serve(h.Video, "v-lunch", ""); w.Code != http.StatusNotFound {
		t.Errorf("student off-schedule video: status = %d, want 404", w.Code)
	}
	if w := serve(h.Video, "v-fri", ""); w.Code != http.StatusPartialContent {
		t.Errorf("student scheduled video: status = %d, want 206", w.Code)
	}

	h.IsTeacher = func(*http.Request) bool { return true }
	if w := serve(h.Video, "v-lunch", ""); w.Code != http.StatusPartialContent {
		t.Errorf("teacher off-schedule video: status = %d, want 206", w.Code)
	}
	w := serve(h.List, "", "")
	var got []Lesson
	if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
		t.Fatal(err)
	}
	if len(got) != 4 {
		t.Errorf("teacher list has %d lessons, want 4", len(got))
	}
}

func TestHandler_SetVisibility(t *testing.T) {
	mf := meetFolderSource()
	src := &fakeMediaSource{}
	src.files, src.folders, src.notes = mf.files, mf.folders, mf.notes
	vis := &fakeVisibility{overrides: map[string]bool{}}
	h := NewHandler(NewService(src, "root", time.Minute).WithSchedule(fridayEvenings()).WithVisibility(vis))

	put := func(id, body string) int {
		req := httptest.NewRequest(http.MethodPut, "/", strings.NewReader(body))
		req.SetPathValue("id", id)
		w := httptest.NewRecorder()
		h.SetVisibility(w, req)
		return w.Code
	}

	if code := put("v-fri", `{"visible":false}`); code != http.StatusForbidden {
		t.Errorf("student PUT status = %d, want 403", code)
	}
	h.IsTeacher = func(*http.Request) bool { return true }
	if code := put("v-fri", `{"visible":false}`); code != http.StatusNoContent {
		t.Errorf("teacher PUT status = %d, want 204", code)
	}
	if v, ok := vis.overrides["v-fri"]; !ok || v {
		t.Errorf("override not stored: %+v", vis.overrides)
	}
	if code := put("v-fri", `{"visible":null}`); code != http.StatusNoContent {
		t.Errorf("reset status = %d, want 204", code)
	}
	if _, ok := vis.overrides["v-fri"]; ok {
		t.Error("null should clear the override")
	}
	if code := put("nope", `{"visible":true}`); code != http.StatusNotFound {
		t.Errorf("unknown lesson status = %d, want 404", code)
	}
	if code := put("v-fri", `not json`); code != http.StatusBadRequest {
		t.Errorf("bad body status = %d, want 400", code)
	}
}
