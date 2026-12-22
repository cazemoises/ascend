// Package lessons exposes the mentoring class recordings and Gemini meeting
// notes that Google Meet drops into a Drive folder, so students reach them
// through Ascend (behind Pangolin) instead of per-file Drive sharing. Drive
// stays the storage and plays the video; the API lists the folder, relays
// the notes and opens each recording to the student who asks for it.
package lessons

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"
)

const (
	googleDocMime    = "application/vnd.google-apps.document"
	googleFolderMime = "application/vnd.google-apps.folder"
)

// File is a Drive file's metadata.
type File struct {
	ID          string
	Name        string
	MimeType    string
	Size        int64
	CreatedTime time.Time
}

// Source is the Drive port; DriveClient is the production adapter.
type Source interface {
	ListFolder(ctx context.Context, folderID string) ([]File, error)
	ExportHTML(ctx context.Context, id string) (io.ReadCloser, error)
	ExportText(ctx context.Context, id string) (io.ReadCloser, error)
}

// Lesson is one meeting: its recording plus the Gemini notes and transcript
// generated for it, any of which may be missing.
type Lesson struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	RecordedAt   time.Time `json:"recorded_at"`
	VideoID      string    `json:"video_id,omitempty"`
	NotesID      string    `json:"notes_id,omitempty"`
	TranscriptID string    `json:"transcript_id,omitempty"`
	SizeBytes    int64     `json:"size_bytes,omitempty"`
	// Summary and Topics come from the Gemini notes, when there are any.
	Summary string   `json:"summary,omitempty"`
	Topics  []string `json:"topics,omitempty"`
	// Visible says whether students see the lesson: the teacher's manual
	// choice when there is one (Manual), otherwise the Schedule rule.
	// Students only ever receive visible lessons; the teacher gets them all.
	Visible bool `json:"visible"`
	Manual  bool `json:"manual,omitempty"`

	// scheduled is the Schedule rule's verdict, before any manual choice.
	scheduled bool
}

// Schedule is the weekly mentoring slot: meetings that start on Weekday at
// or after FromHour (in Location) count as classes. A nil *Schedule means
// every meeting does.
type Schedule struct {
	Weekday  time.Weekday
	FromHour int
	Location *time.Location
}

func (sc *Schedule) includes(t time.Time) bool {
	if sc == nil {
		return true
	}
	local := t.In(sc.Location)
	return local.Weekday() == sc.Weekday && local.Hour() >= sc.FromHour
}

// FileKind says what a folder file may be served as.
type FileKind int

const (
	KindUnknown FileKind = iota
	KindVideo
	KindDocument
)

type fileInfo struct {
	kind     FileKind
	lessonID string
}

// Service lists lessons from one Drive folder (Meet's "Google Meet" folder:
// one subfolder per meeting, plus loose files), caching the listing so page
// loads don't hit the Drive API every time.
type Service struct {
	src        Source
	folderID   string
	ttl        time.Duration
	schedule   *Schedule
	visibility VisibilityStore
	sharer     Sharer
	grants     GrantStore
	now        func() time.Time

	mu        sync.Mutex
	fetchedAt time.Time
	lessons   []Lesson
	files     map[string]fileInfo
	loading   *loadRun
	notes     notesCache
}

func NewService(src Source, folderID string, ttl time.Duration) *Service {
	return &Service{src: src, folderID: folderID, ttl: ttl, now: time.Now}
}

// WithSchedule restricts what students see to the mentoring slot.
func (s *Service) WithSchedule(sc *Schedule) *Service {
	s.schedule = sc
	return s
}

// WithVisibility lets the teacher override the schedule per lesson.
func (s *Service) WithVisibility(v VisibilityStore) *Service {
	s.visibility = v
	return s
}

// loadTimeout bounds one full read of the folder; staleWait is how long a
// page load waits for a newer listing when there is an older one to show.
const (
	loadTimeout = time.Minute
	staleWait   = 1500 * time.Millisecond
)

// refresh makes sure there is a listing to serve, reloading an expired one.
//
// Reading Drive can take over ten seconds, so the load belongs to the
// service, not to the request that triggered it: everyone shares a single
// one, and a student who leaves the page doesn't cancel it for the others.
func (s *Service) refresh(ctx context.Context) error {
	s.mu.Lock()
	if s.files != nil && s.now().Sub(s.fetchedAt) < s.ttl {
		s.mu.Unlock()
		return nil
	}
	hasOld := s.files != nil
	run := s.loading
	if run == nil {
		run = &loadRun{done: make(chan struct{})}
		s.loading = run
		go s.reload(run)
	}
	s.mu.Unlock()

	var giveUp <-chan time.Time
	if hasOld {
		timer := time.NewTimer(staleWait)
		defer timer.Stop()
		giveUp = timer.C
	}
	select {
	case <-run.done:
		if run.err != nil && !hasOld {
			return run.err
		}
		// With an old listing, a Drive hiccup just keeps serving it.
		return nil
	case <-giveUp:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

// loadRun is one load in progress; err is readable once done is closed.
type loadRun struct {
	done chan struct{}
	err  error
}

func (s *Service) reload(run *loadRun) {
	ctx, cancel := context.WithTimeout(context.Background(), loadTimeout)
	defer cancel()
	lessons, err := s.load(ctx)

	s.mu.Lock()
	defer s.mu.Unlock()
	defer close(run.done)
	s.loading = nil
	if err != nil {
		run.err = err
		return
	}
	files := make(map[string]fileInfo)
	for i := range lessons {
		l := &lessons[i]
		l.scheduled = s.schedule.includes(l.RecordedAt)
		if l.VideoID != "" {
			files[l.VideoID] = fileInfo{KindVideo, l.ID}
		}
		for _, id := range []string{l.NotesID, l.TranscriptID} {
			if id != "" {
				files[id] = fileInfo{KindDocument, l.ID}
			}
		}
	}
	s.lessons, s.files, s.fetchedAt = lessons, files, s.now()
}

// KeepWarm loads the listing at startup and again every ttl until ctx ends,
// so no student waits for Drive and a new recording shows up by itself.
func (s *Service) KeepWarm(ctx context.Context) {
	ticker := time.NewTicker(max(s.ttl, time.Second))
	defer ticker.Stop()
	for {
		if err := s.refresh(ctx); err != nil && ctx.Err() == nil {
			slog.Warn("lessons: listing not refreshed", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// load reads the root folder and one level of subfolders. A subfolder named
// like Meet's per-meeting folders ("vbr-vqki-nuw - 2026/12/04 20:01
// GMT-03:00") becomes one lesson; any other subfolder (e.g. the old "Meet
// Recordings") contributes its files to the loose-file grouping.
func (s *Service) load(ctx context.Context) ([]Lesson, error) {
	root, err := s.src.ListFolder(ctx, s.folderID)
	if err != nil {
		return nil, err
	}
	// List the meeting subfolders concurrently: one Drive call each, and
	// there's one per recorded meeting.
	var folders []File
	var loose []File
	for _, f := range root {
		if f.MimeType == googleFolderMime {
			folders = append(folders, f)
		} else {
			loose = append(loose, f)
		}
	}
	children := make([][]File, len(folders))
	errs := make([]error, len(folders))
	sem := make(chan struct{}, 6)
	var wg sync.WaitGroup
	for i, f := range folders {
		wg.Add(1)
		sem <- struct{}{}
		go func(i int, id string) {
			defer wg.Done()
			defer func() { <-sem }()
			children[i], errs[i] = s.src.ListFolder(ctx, id)
		}(i, f.ID)
	}
	wg.Wait()

	var lessons []Lesson
	for i, f := range folders {
		if errs[i] != nil {
			return nil, errs[i]
		}
		if start, ok := parseMeetingFolder(f.Name); ok {
			if l, ok := folderLesson(children[i], start); ok {
				lessons = append(lessons, l)
			}
			continue
		}
		loose = append(loose, children[i]...)
	}
	lessons = append(lessons, groupLessons(loose)...)
	s.notes.summarize(ctx, s.src, lessons)
	sort.SliceStable(lessons, func(i, j int) bool { return lessons[i].RecordedAt.After(lessons[j].RecordedAt) })
	return lessons, nil
}

var meetingFolderName = regexp.MustCompile(`^.+? - (\d{4})/(\d{2})/(\d{2}) (\d{2}):(\d{2}) GMT([+-]\d{2}):(\d{2})$`)

// parseMeetingFolder reads the meeting start time out of a Meet folder name.
func parseMeetingFolder(name string) (time.Time, bool) {
	m := meetingFolderName.FindStringSubmatch(strings.TrimSpace(name))
	if m == nil {
		return time.Time{}, false
	}
	t, err := time.Parse("2006/01/02 15:04 -07:00", m[1]+"/"+m[2]+"/"+m[3]+" "+m[4]+":"+m[5]+" "+m[6]+":"+m[7])
	if err != nil {
		return time.Time{}, false
	}
	return t, true
}

// folderLesson builds the lesson of a per-meeting folder: everything in it
// belongs to the same meeting, so no time matching is needed.
func folderLesson(files []File, start time.Time) (Lesson, bool) {
	l := Lesson{RecordedAt: start}
	for _, f := range files {
		if isChatLog(f.Name) {
			continue
		}
		switch {
		case isVideo(f):
			// Several recordings in one meeting: keep the longest.
			if f.Size >= l.SizeBytes || l.VideoID == "" {
				l.VideoID, l.SizeBytes = f.ID, f.Size
			}
		case f.MimeType == googleDocMime && isTranscript(f.Name):
			l.TranscriptID = f.ID
		case f.MimeType == googleDocMime:
			l.NotesID = f.ID
		default:
			continue
		}
		if l.Title == "" {
			l.Title = meetingTitle(f.Name)
		}
	}
	switch {
	case l.VideoID != "":
		l.ID = l.VideoID
	case l.NotesID != "":
		l.ID = l.NotesID
	case l.TranscriptID != "":
		l.ID = l.TranscriptID
	default:
		return Lesson{}, false
	}
	if l.Title == "" {
		l.Title = untitledLesson
	}
	return l, true
}

// overrides loads the teacher's manual choices. Without a store there are
// none. A failing store is an error, not "no overrides": falling back to the
// schedule could show students a call the teacher hid.
func (s *Service) overrides(ctx context.Context) (map[string]bool, error) {
	if s.visibility == nil {
		return nil, nil
	}
	return s.visibility.Overrides(ctx)
}

func resolve(l *Lesson, overrides map[string]bool) {
	if v, ok := overrides[l.ID]; ok {
		l.Visible, l.Manual = v, true
		return
	}
	l.Visible, l.Manual = l.scheduled, false
}

// List returns lessons newest first. Unless includeAll (the teacher), only
// lessons visible to students are returned.
func (s *Service) List(ctx context.Context, includeAll bool) ([]Lesson, error) {
	if err := s.refresh(ctx); err != nil {
		return nil, err
	}
	overrides, err := s.overrides(ctx)
	if err != nil {
		return nil, err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]Lesson, 0, len(s.lessons))
	for _, l := range s.lessons {
		resolve(&l, overrides)
		if includeAll || l.Visible {
			out = append(out, l)
		}
	}
	return out, nil
}

// KindOf reports whether id is a file of a lesson the caller may see and
// what it is. Anything else is KindUnknown, so the API never proxies files
// the service account can read outside the lessons folder, nor hidden
// meetings to students.
func (s *Service) KindOf(ctx context.Context, id string, includeAll bool) (FileKind, error) {
	if err := s.refresh(ctx); err != nil {
		return KindUnknown, err
	}
	s.mu.Lock()
	fi, ok := s.files[id]
	var lesson Lesson
	for _, l := range s.lessons {
		if l.ID == fi.lessonID {
			lesson = l
			break
		}
	}
	s.mu.Unlock()
	if !ok {
		return KindUnknown, nil
	}
	if includeAll {
		return fi.kind, nil
	}
	overrides, err := s.overrides(ctx)
	if err != nil {
		return KindUnknown, err
	}
	resolve(&lesson, overrides)
	if !lesson.Visible {
		return KindUnknown, nil
	}
	return fi.kind, nil
}

// ErrUnknownLesson is returned when setting visibility for an id that is
// not a lesson of the folder.
var ErrUnknownLesson = errors.New("lessons: unknown lesson")

// ErrStillShared means a lesson was hidden, but some students can still
// open its recording directly in Drive.
var ErrStillShared = errors.New("lessons: recording still shared")

// SetVisibility records the teacher's choice for a lesson; nil goes back to
// the schedule rule. Hiding also takes back the Drive access Ascend gave.
func (s *Service) SetVisibility(ctx context.Context, lessonID string, visible *bool) error {
	if s.visibility == nil {
		return errors.New("lessons: visibility store not configured")
	}
	if err := s.refresh(ctx); err != nil {
		return err
	}
	s.mu.Lock()
	known, scheduled, videoID := false, false, ""
	for _, l := range s.lessons {
		if l.ID == lessonID {
			known, scheduled, videoID = true, l.scheduled, l.VideoID
			break
		}
	}
	s.mu.Unlock()
	if !known {
		return ErrUnknownLesson
	}
	if err := s.visibility.Set(ctx, lessonID, visible); err != nil {
		return err
	}
	if visible != nil && *visible || visible == nil && scheduled {
		return nil
	}
	if err := s.revoke(ctx, videoID); err != nil {
		return fmt.Errorf("%w: %w", ErrStillShared, err)
	}
	return nil
}

func (s *Service) ExportHTML(ctx context.Context, id string) (io.ReadCloser, error) {
	return s.src.ExportHTML(ctx, id)
}

func isVideo(f File) bool { return strings.HasPrefix(f.MimeType, "video/") }

// pairWindow bounds how far apart (by creation time) a recording and its
// notes may be to count as the same meeting.
const pairWindow = 6 * time.Hour

var (
	// Meet: "Mentoria T8 (2026-12-15 19:02 GMT-3)"; Gemini: "Mentoria T8 -
	// 2026/12/15 19:02 GMT-03:00 - Anotações do Gemini".
	trailingParens = regexp.MustCompile(`\s*\([^()]*\)\s*$`)
	dateSuffix     = regexp.MustCompile(`\s+-\s+\d{4}[/-]\d{2}[/-]\d{2}.*$`)
	kindSuffix     = regexp.MustCompile(`(?i)\s+-\s+(anotações do gemini|notes by gemini|transcrição|transcript|gravação|recording)\s*$`)
	// Untitled meetings: Meet names the recording after the meeting code
	// ("fss-kkaf-uwj (...)") and Gemini names the notes "Reunião iniciada
	// às ..." / "Meeting started ...". Neither says anything to a student.
	meetCode       = regexp.MustCompile(`^[a-z]{3}-[a-z]{4}-[a-z]{3}$`)
	genericMeeting = regexp.MustCompile(`(?i)^(reunião iniciada|meeting started)\b`)
)

// untitledLesson is shown for meetings that had no name of their own.
const untitledLesson = "Encontro"

// meetingTitle extracts the meeting name from a Meet/Gemini file name, or ""
// when the meeting was untitled.
func meetingTitle(name string) string {
	t := kindSuffix.ReplaceAllString(name, "")
	t = dateSuffix.ReplaceAllString(t, "")
	t = trailingParens.ReplaceAllString(t, "")
	t = strings.TrimSpace(t)
	if meetCode.MatchString(t) || genericMeeting.MatchString(t) {
		return ""
	}
	return t
}

func isTranscript(name string) bool {
	n := strings.ToLower(name)
	return strings.Contains(n, "transcri") && !isChatLog(name)
}

// isChatLog spots Meet's chat export ("... - Transcrição do chat"), which is
// not the meeting transcript and is never shown.
func isChatLog(name string) bool {
	n := strings.ToLower(name)
	return strings.Contains(n, "transcrição do chat") || strings.Contains(n, "chat transcript")
}

// groupLessons turns a flat folder listing into lessons: each recording is a
// lesson, and Google Docs created within pairWindow of it attach as notes or
// transcript when the meeting titles match, or when either side is untitled
// (Meet and Gemini name untitled meetings differently, so time is all they
// share). Docs with no recording become lessons of their own. Other files
// (chat logs, etc.) are ignored.
func groupLessons(files []File) []Lesson {
	var videos, docs []File
	for _, f := range files {
		switch {
		case isChatLog(f.Name):
			continue
		case isVideo(f):
			videos = append(videos, f)
		case f.MimeType == googleDocMime:
			docs = append(docs, f)
		}
	}

	lessons := make([]Lesson, 0, len(videos))
	for _, v := range videos {
		lessons = append(lessons, Lesson{
			ID: v.ID, Title: meetingTitle(v.Name), RecordedAt: v.CreatedTime,
			VideoID: v.ID, SizeBytes: v.Size,
		})
	}

	for _, d := range docs {
		title := meetingTitle(d.Name)
		transcript := isTranscript(d.Name)
		best := -1
		var bestGap time.Duration
		for i := range lessons {
			l := &lessons[i]
			if l.VideoID == "" {
				continue
			}
			if l.Title != title && l.Title != "" && title != "" {
				continue
			}
			if transcript && l.TranscriptID != "" || !transcript && l.NotesID != "" {
				continue
			}
			gap := d.CreatedTime.Sub(l.RecordedAt)
			if gap < 0 {
				gap = -gap
			}
			if gap <= pairWindow && (best == -1 || gap < bestGap) {
				best, bestGap = i, gap
			}
		}
		if best >= 0 {
			l := &lessons[best]
			if transcript {
				l.TranscriptID = d.ID
			} else {
				l.NotesID = d.ID
			}
			if l.Title == "" {
				l.Title = title
			}
			continue
		}
		l := Lesson{ID: d.ID, Title: title, RecordedAt: d.CreatedTime}
		if transcript {
			l.TranscriptID = d.ID
		} else {
			l.NotesID = d.ID
		}
		lessons = append(lessons, l)
	}

	for i := range lessons {
		if lessons[i].Title == "" {
			lessons[i].Title = untitledLesson
		}
	}
	sort.SliceStable(lessons, func(i, j int) bool { return lessons[i].RecordedAt.After(lessons[j].RecordedAt) })
	return lessons
}
