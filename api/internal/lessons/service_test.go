package lessons

import (
	"context"
	"errors"
	"io"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeSource struct {
	mu      sync.Mutex
	files   []File
	folders map[string][]File // subfolder id -> children
	notes   map[string]string // doc id -> text/plain export
	calls   int
	err     error
}

func (f *fakeSource) ListFolder(_ context.Context, id string) ([]File, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if children, ok := f.folders[id]; ok {
		return children, f.err
	}
	f.calls++
	return f.files, f.err
}

func (f *fakeSource) OpenMedia(_ context.Context, _ string, _ string) (*Media, error) {
	return nil, errors.New("not used")
}

func (f *fakeSource) ExportHTML(_ context.Context, _ string) (io.ReadCloser, error) {
	return nil, errors.New("not used")
}

func (f *fakeSource) ExportText(_ context.Context, id string) (io.ReadCloser, error) {
	if text, ok := f.notes[id]; ok {
		return io.NopCloser(strings.NewReader(text)), nil
	}
	return nil, errors.New("no text")
}

func ts(s string) time.Time {
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		panic(err)
	}
	return t
}

func TestGroupLessons(t *testing.T) {
	const (
		videoMime = "video/mp4"
		docMime   = "application/vnd.google-apps.document"
	)
	tests := []struct {
		name  string
		files []File
		want  []Lesson
	}{
		{
			name: "pairs recording, gemini notes and transcript of the same meeting",
			files: []File{
				{ID: "v1", Name: "Mentoria T8 (2026-12-15 19:02 GMT-3)", MimeType: videoMime, Size: 100, CreatedTime: ts("2026-12-15T23:30:00Z")},
				{ID: "n1", Name: "Mentoria T8 - 2026/12/15 19:02 GMT-03:00 - Anotações do Gemini", MimeType: docMime, CreatedTime: ts("2026-12-15T23:31:00Z")},
				{ID: "t1", Name: "Mentoria T8 - 2026/12/15 19:02 GMT-03:00 - Transcrição", MimeType: docMime, CreatedTime: ts("2026-12-15T23:31:30Z")},
			},
			want: []Lesson{
				{ID: "v1", Title: "Mentoria T8", RecordedAt: ts("2026-12-15T23:30:00Z"), VideoID: "v1", NotesID: "n1", TranscriptID: "t1", SizeBytes: 100},
			},
		},
		{
			name: "does not pair notes from another meeting or a distant date",
			files: []File{
				{ID: "v1", Name: "Mentoria T8 (2026-12-15 19:02 GMT-3)", MimeType: videoMime, CreatedTime: ts("2026-12-15T23:30:00Z")},
				{ID: "n2", Name: "Kodie POO - 2026/12/15 19:02 GMT-03:00 - Anotações do Gemini", MimeType: docMime, CreatedTime: ts("2026-12-15T23:31:00Z")},
				{ID: "n3", Name: "Mentoria T8 - 2026/12/08 19:02 GMT-03:00 - Anotações do Gemini", MimeType: docMime, CreatedTime: ts("2026-12-08T23:31:00Z")},
			},
			want: []Lesson{
				{ID: "n2", Title: "Kodie POO", RecordedAt: ts("2026-12-15T23:31:00Z"), NotesID: "n2"},
				{ID: "v1", Title: "Mentoria T8", RecordedAt: ts("2026-12-15T23:30:00Z"), VideoID: "v1"},
				{ID: "n3", Title: "Mentoria T8", RecordedAt: ts("2026-12-08T23:31:00Z"), NotesID: "n3"},
			},
		},
		{
			name: "real untitled meeting: meet-code recording, generic gemini notes, chat log",
			files: []File{
				{ID: "v1", Name: "fss-kkaf-uwj (2026-04-03 19:07 GMT-3)", MimeType: videoMime, Size: 926, CreatedTime: ts("2026-04-03T23:20:00Z")},
				{ID: "c1", Name: "fss-kkaf-uwj (2026-04-03 19:07 GMT-3) - Transcrição do chat", MimeType: "text/plain", CreatedTime: ts("2026-04-03T23:21:00Z")},
				{ID: "n1", Name: "Reunião iniciada às 2026/04/03 19:07 GMT-03:00 - Anotações do Gemini", MimeType: docMime, CreatedTime: ts("2026-04-03T23:22:00Z")},
				{ID: "n2", Name: "Reunião iniciada às 2026/07/20 16:45 GMT-03:00 - Anotações do Gemini", MimeType: docMime, CreatedTime: ts("2026-07-20T20:00:00Z")},
			},
			want: []Lesson{
				{ID: "n2", Title: "Encontro", RecordedAt: ts("2026-07-20T20:00:00Z"), NotesID: "n2"},
				{ID: "v1", Title: "Encontro", RecordedAt: ts("2026-04-03T23:20:00Z"), VideoID: "v1", NotesID: "n1", SizeBytes: 926},
			},
		},
		{
			name: "untitled recording takes the title of its titled notes",
			files: []File{
				{ID: "v1", Name: "abc-defg-hij (2026-12-15 19:02 GMT-3)", MimeType: videoMime, CreatedTime: ts("2026-12-15T23:30:00Z")},
				{ID: "n1", Name: "Mentoria T8 - 2026/12/15 19:02 GMT-03:00 - Anotações do Gemini", MimeType: docMime, CreatedTime: ts("2026-12-15T23:31:00Z")},
			},
			want: []Lesson{
				{ID: "v1", Title: "Mentoria T8", RecordedAt: ts("2026-12-15T23:30:00Z"), VideoID: "v1", NotesID: "n1"},
			},
		},
		{
			name: "english names and unrelated files",
			files: []File{
				{ID: "v1", Name: "Weekly sync - Recording", MimeType: videoMime, CreatedTime: ts("2026-12-10T12:00:00Z")},
				{ID: "n1", Name: "Weekly sync - Notes by Gemini", MimeType: docMime, CreatedTime: ts("2026-12-10T12:05:00Z")},
				{ID: "x1", Name: "chat.sbv", MimeType: "text/plain", CreatedTime: ts("2026-12-10T12:05:00Z")},
			},
			want: []Lesson{
				{ID: "v1", Title: "Weekly sync", RecordedAt: ts("2026-12-10T12:00:00Z"), VideoID: "v1", NotesID: "n1"},
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := groupLessons(tt.files)
			if len(got) != len(tt.want) {
				t.Fatalf("got %d lessons, want %d: %+v", len(got), len(tt.want), got)
			}
			for i := range got {
				if !reflect.DeepEqual(got[i], tt.want[i]) {
					t.Errorf("lesson[%d] = %+v, want %+v", i, got[i], tt.want[i])
				}
			}
		})
	}
}

func TestService_CachesListingUntilTTL(t *testing.T) {
	src := &fakeSource{files: []File{{ID: "v1", Name: "Aula (x)", MimeType: "video/mp4", CreatedTime: ts("2026-12-10T12:00:00Z")}}}
	now := ts("2026-12-20T00:00:00Z")
	svc := NewService(src, "folder", 5*time.Minute)
	svc.now = func() time.Time { return now }

	ctx := context.Background()
	if _, err := svc.List(ctx, false); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.List(ctx, false); err != nil {
		t.Fatal(err)
	}
	if src.calls != 1 {
		t.Fatalf("calls = %d, want 1 (cached)", src.calls)
	}
	now = now.Add(6 * time.Minute)
	if _, err := svc.List(ctx, false); err != nil {
		t.Fatal(err)
	}
	if src.calls != 2 {
		t.Fatalf("calls = %d, want 2 after TTL", src.calls)
	}
}

func TestService_KindOf(t *testing.T) {
	src := &fakeSource{files: []File{
		{ID: "v1", Name: "Aula (x)", MimeType: "video/mp4", CreatedTime: ts("2026-12-10T12:00:00Z")},
		{ID: "n1", Name: "Aula - Anotações do Gemini", MimeType: "application/vnd.google-apps.document", CreatedTime: ts("2026-12-10T12:01:00Z")},
	}}
	svc := NewService(src, "folder", time.Minute)
	ctx := context.Background()

	tests := []struct {
		id   string
		want FileKind
	}{
		{"v1", KindVideo},
		{"n1", KindDocument},
		{"someone-elses-file", KindUnknown},
	}
	for _, tt := range tests {
		got, err := svc.KindOf(ctx, tt.id, false)
		if err != nil {
			t.Fatal(err)
		}
		if got != tt.want {
			t.Errorf("KindOf(%q) = %v, want %v", tt.id, got, tt.want)
		}
	}
}

func TestService_ServesStaleListingWhenRefreshFails(t *testing.T) {
	src := &fakeSource{files: []File{{ID: "v1", Name: "Aula (x)", MimeType: "video/mp4", CreatedTime: ts("2026-12-10T12:00:00Z")}}}
	now := ts("2026-12-20T00:00:00Z")
	svc := NewService(src, "folder", time.Minute)
	svc.now = func() time.Time { return now }
	ctx := context.Background()

	if _, err := svc.List(ctx, false); err != nil {
		t.Fatal(err)
	}
	src.err = errors.New("drive down")
	now = now.Add(time.Hour)
	got, err := svc.List(ctx, false)
	if err != nil {
		t.Fatalf("want stale listing, got error %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("got %d lessons, want 1", len(got))
	}
}

// Mirrors the real "Google Meet" folder: one subfolder per meeting holding
// the recording, Gemini notes and a chat log, plus the legacy "Meet
// Recordings" folder of loose files.
func meetFolderSource() *fakeSource {
	const (
		videoMime = "video/mp4"
		docMime   = "application/vnd.google-apps.document"
	)
	return &fakeSource{
		files: []File{
			{ID: "f-fri", Name: "vbr-vqki-nuw - 2026/12/04 20:01 GMT-03:00", MimeType: googleFolderMime},
			{ID: "f-fri-lunch", Name: "geu-jujt-bnv - 2026/10/02 13:55 GMT-03:00", MimeType: googleFolderMime},
			{ID: "f-tue", Name: "zkb-myre-fcf - 2026/10/20 21:01 GMT-03:00", MimeType: googleFolderMime},
			{ID: "f-empty", Name: "abc-defg-hij - 2026/10/09 20:01 GMT-03:00", MimeType: googleFolderMime},
			{ID: "f-legacy", Name: "Meet Recordings", MimeType: googleFolderMime},
		},
		notes: map[string]string{"n-fri": geminiNotesPT},
		folders: map[string][]File{
			"f-fri": {
				{ID: "v-fri", Name: "vbr-vqki-nuw (2026-12-04 20:01 GMT-3)", MimeType: videoMime, Size: 450, CreatedTime: ts("2026-12-05T03:00:00Z")},
				{ID: "n-fri", Name: "Reunião iniciada às 2026/12/04 20:01 GMT-03:00 - Anotações do Gemini", MimeType: docMime, CreatedTime: ts("2026-12-05T03:10:00Z")},
				{ID: "c-fri", Name: "vbr-vqki-nuw (2026-12-04 20:01 GMT-3) - Transcrição do chat", MimeType: "application/vnd.google-apps.document"},
			},
			"f-fri-lunch": {
				{ID: "v-lunch", Name: "geu-jujt-bnv (2026-10-02 13:55 GMT-3)", MimeType: videoMime, CreatedTime: ts("2026-10-02T18:00:00Z")},
			},
			"f-tue": {
				{ID: "v-tue", Name: "Mentoria extra (2026-10-20 21:01 GMT-3)", MimeType: videoMime, CreatedTime: ts("2026-10-21T01:30:00Z")},
			},
			"f-empty": {
				{ID: "c-empty", Name: "chat", MimeType: "text/plain"},
			},
			"f-legacy": {
				{ID: "v-old", Name: "fss-kkaf-uwj (2026-04-03 19:07 GMT-3)", MimeType: videoMime, CreatedTime: ts("2026-04-03T22:07:00Z")},
			},
		},
	}
}

func fridayEvenings() *Schedule {
	return &Schedule{Weekday: time.Friday, FromHour: 18, Location: time.FixedZone("BRT", -3*3600)}
}

func TestService_MeetingSubfoldersBecomeLessons(t *testing.T) {
	svc := NewService(meetFolderSource(), "root", time.Minute)
	got, err := svc.List(context.Background(), true)
	if err != nil {
		t.Fatal(err)
	}
	want := []Lesson{
		{
			ID: "v-fri", Title: "Documentação e Regras de Negócio", RecordedAt: ts("2026-12-04T23:01:00Z"),
			VideoID: "v-fri", NotesID: "n-fri", SizeBytes: 450, Visible: true,
			Summary: "Mentoria abordou APIs e regras de negócio, com transição para programação orientada a objetos e domínio.",
			Topics:  []string{"Documentação e Regras de Negócio", "Transição para Orientação a Objetos", "Conceitos de Domain-Driven Design"},
		},
		{ID: "v-tue", Title: "Mentoria extra", RecordedAt: ts("2026-10-21T00:01:00Z"), VideoID: "v-tue", Visible: true},
		{ID: "v-lunch", Title: "Encontro", RecordedAt: ts("2026-10-02T16:55:00Z"), VideoID: "v-lunch", Visible: true},
		{ID: "v-old", Title: "Encontro", RecordedAt: ts("2026-04-03T22:07:00Z"), VideoID: "v-old", Visible: true},
	}
	if len(got) != len(want) {
		t.Fatalf("got %d lessons, want %d: %+v", len(got), len(want), got)
	}
	for i := range want {
		got[i].scheduled = false
		if !got[i].RecordedAt.Equal(want[i].RecordedAt) {
			t.Errorf("lesson[%d].RecordedAt = %v, want %v", i, got[i].RecordedAt, want[i].RecordedAt)
		}
		got[i].RecordedAt, want[i].RecordedAt = time.Time{}, time.Time{}
		if !reflect.DeepEqual(got[i], want[i]) {
			t.Errorf("lesson[%d] = %+v, want %+v", i, got[i], want[i])
		}
	}
}

func TestService_ScheduleHidesOffSlotMeetingsFromStudents(t *testing.T) {
	svc := NewService(meetFolderSource(), "root", time.Minute).WithSchedule(fridayEvenings())
	ctx := context.Background()

	student, err := svc.List(ctx, false)
	if err != nil {
		t.Fatal(err)
	}
	if len(student) != 2 || student[0].ID != "v-fri" || student[1].ID != "v-old" {
		t.Fatalf("student sees %+v, want only the two Friday-evening classes", student)
	}
	teacher, _ := svc.List(ctx, true)
	if len(teacher) != 4 {
		t.Fatalf("teacher sees %d lessons, want 4", len(teacher))
	}
	for _, l := range teacher {
		if (l.ID == "v-fri" || l.ID == "v-old") != l.Visible {
			t.Errorf("%s Visible = %v", l.ID, l.Visible)
		}
	}

	tests := []struct {
		id         string
		includeAll bool
		want       FileKind
	}{
		{"v-fri", false, KindVideo},
		{"n-fri", false, KindDocument},
		{"v-lunch", false, KindUnknown},
		{"v-lunch", true, KindVideo},
		{"c-fri", true, KindUnknown},
	}
	for _, tt := range tests {
		got, _ := svc.KindOf(ctx, tt.id, tt.includeAll)
		if got != tt.want {
			t.Errorf("KindOf(%q, %v) = %v, want %v", tt.id, tt.includeAll, got, tt.want)
		}
	}
}

func TestParseMeetingFolder(t *testing.T) {
	tests := []struct {
		name string
		want string
		ok   bool
	}{
		{"vbr-vqki-nuw - 2026/12/04 20:01 GMT-03:00", "2026-12-04T23:01:00Z", true},
		{"Mentoria T8 - 2026/01/09 19:30 GMT-03:00", "2026-01-09T22:30:00Z", true},
		{"Meet Recordings", "", false},
	}
	for _, tt := range tests {
		got, ok := parseMeetingFolder(tt.name)
		if ok != tt.ok {
			t.Fatalf("parseMeetingFolder(%q) ok = %v", tt.name, ok)
		}
		if ok && !got.Equal(ts(tt.want)) {
			t.Errorf("parseMeetingFolder(%q) = %v, want %s", tt.name, got, tt.want)
		}
	}
}

func TestService_NotesFetchedOnceAndTitledMeetingsKeepTheirName(t *testing.T) {
	counting := &countingSource{fakeSource: fakeSource{
		files: []File{
			{ID: "v1", Name: "Mentoria T8 (2026-12-11 20:00 GMT-3)", MimeType: "video/mp4", CreatedTime: ts("2026-12-11T23:00:00Z")},
			{ID: "n1", Name: "Mentoria T8 - 2026/12/11 20:00 GMT-03:00 - Anotações do Gemini", MimeType: "application/vnd.google-apps.document", CreatedTime: ts("2026-12-11T23:05:00Z")},
		},
		notes: map[string]string{"n1": geminiNotesPT},
	}}
	now := ts("2026-12-20T00:00:00Z")
	svc := NewService(counting, "root", time.Minute)
	svc.now = func() time.Time { return now }
	ctx := context.Background()

	got, err := svc.List(ctx, true)
	if err != nil {
		t.Fatal(err)
	}
	if got[0].Title != "Mentoria T8" || len(got[0].Topics) != 3 {
		t.Errorf("lesson = %+v, want meeting title kept and topics filled", got[0])
	}
	now = now.Add(time.Hour)
	if _, err := svc.List(ctx, true); err != nil {
		t.Fatal(err)
	}
	if counting.exports != 1 {
		t.Errorf("notes exported %d times, want 1 (cached by doc id)", counting.exports)
	}
}

type countingSource struct {
	fakeSource
	exports int
}

func (c *countingSource) ExportText(ctx context.Context, id string) (io.ReadCloser, error) {
	c.exports++
	return c.fakeSource.ExportText(ctx, id)
}

type fakeVisibility struct {
	mu        sync.Mutex
	overrides map[string]bool
	err       error
}

func (f *fakeVisibility) Overrides(context.Context) (map[string]bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := make(map[string]bool, len(f.overrides))
	for k, v := range f.overrides {
		out[k] = v
	}
	return out, f.err
}

func (f *fakeVisibility) Set(_ context.Context, id string, visible *bool) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if visible == nil {
		delete(f.overrides, id)
	} else {
		f.overrides[id] = *visible
	}
	return nil
}

func TestService_ManualVisibilityOverridesSchedule(t *testing.T) {
	vis := &fakeVisibility{overrides: map[string]bool{}}
	svc := NewService(meetFolderSource(), "root", time.Minute).WithSchedule(fridayEvenings()).WithVisibility(vis)
	ctx := context.Background()
	yes, no := true, false

	// A Friday-evening call with friends: hide it.
	if err := svc.SetVisibility(ctx, "v-fri", &no); err != nil {
		t.Fatal(err)
	}
	// A Tuesday extra class: show it.
	if err := svc.SetVisibility(ctx, "v-tue", &yes); err != nil {
		t.Fatal(err)
	}

	student, err := svc.List(ctx, false)
	if err != nil {
		t.Fatal(err)
	}
	ids := map[string]bool{}
	for _, l := range student {
		ids[l.ID] = l.Manual
	}
	if _, ok := ids["v-fri"]; ok {
		t.Error("hidden Friday call still listed for students")
	}
	if manual, ok := ids["v-tue"]; !ok || !manual {
		t.Errorf("manually shown Tuesday class missing or not marked manual: %+v", student)
	}
	if k, _ := svc.KindOf(ctx, "n-fri", false); k != KindUnknown {
		t.Errorf("student can still open notes of a hidden lesson: %v", k)
	}
	if k, _ := svc.KindOf(ctx, "v-tue", false); k != KindVideo {
		t.Errorf("student can't open a manually shown lesson: %v", k)
	}

	// Back to automatic.
	if err := svc.SetVisibility(ctx, "v-fri", nil); err != nil {
		t.Fatal(err)
	}
	if k, _ := svc.KindOf(ctx, "v-fri", false); k != KindVideo {
		t.Errorf("v-fri should follow the schedule again, got %v", k)
	}

	if err := svc.SetVisibility(ctx, "not-a-lesson", &yes); !errors.Is(err, ErrUnknownLesson) {
		t.Errorf("SetVisibility(unknown) err = %v, want ErrUnknownLesson", err)
	}
}

func TestService_VisibilityStoreErrorHidesNothingSilently(t *testing.T) {
	vis := &fakeVisibility{overrides: map[string]bool{}, err: errors.New("db down")}
	svc := NewService(meetFolderSource(), "root", time.Minute).WithSchedule(fridayEvenings()).WithVisibility(vis)
	if _, err := svc.List(context.Background(), false); err == nil {
		t.Fatal("want error when manual choices can't be loaded")
	}
}
