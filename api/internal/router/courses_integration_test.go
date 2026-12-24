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
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/caze/ascend/api/internal/courses"
	"github.com/caze/ascend/api/internal/lessons"
	appmw "github.com/caze/ascend/api/internal/middleware"
	"github.com/caze/ascend/api/internal/router"
	"github.com/caze/ascend/api/internal/store"
)

const (
	courseVideo = "drive-course-video"
	meetVideo   = "meet-recording"
)

// fakeDrive has one mentoring recording and remembers who can open what.
type fakeDrive struct{ shared map[string]string }

func (d *fakeDrive) ListFolder(context.Context, string) ([]lessons.File, error) {
	return []lessons.File{{ID: meetVideo, Name: "Mentoria - 2026/12/18 19:00 GMT-03:00 - Recording", MimeType: "video/mp4", CreatedTime: time.Now()}}, nil
}
func (d *fakeDrive) ExportHTML(context.Context, string) (io.ReadCloser, error) {
	return io.NopCloser(strings.NewReader("")), nil
}
func (d *fakeDrive) ExportText(ctx context.Context, id string) (io.ReadCloser, error) {
	return d.ExportHTML(ctx, id)
}
func (d *fakeDrive) Permissions(context.Context, string) ([]lessons.Permission, error) {
	return nil, nil
}
func (d *fakeDrive) Share(_ context.Context, file, email string) (string, error) {
	d.shared[file+" "+email] = "perm"
	return "perm " + email, nil
}
func (d *fakeDrive) Unshare(_ context.Context, file, perm string) error {
	delete(d.shared, file+" "+strings.TrimPrefix(perm, "perm "))
	return nil
}
func (d *fakeDrive) Protect(context.Context, string) error { return nil }
func (d *fakeDrive) Account() string                       { return "ascend@sa" }

// Walks the scenarios of openspec/changes/cursos-e-turmas through the
// production router: identity, ViewAs and role checks included.
func TestCoursesAndClasses(t *testing.T) {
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
	exec := func(q string, args ...any) {
		t.Helper()
		if _, err := db.ExecContext(ctx, q, args...); err != nil {
			t.Fatalf("%s: %v", q, err)
		}
	}
	const (
		teacher = "c-prof@example.com"
		buyer   = "c-comprador@example.com"
		mentee  = "c-mentoria@example.com" // in a class that sees recordings
		visitor = "c-visitante@example.com"
	)
	ids := map[string]string{}
	for _, e := range []string{teacher, buyer, mentee, visitor} {
		u, err := s.CreateUser(ctx, e, "unused")
		if err != nil {
			t.Fatal(err)
		}
		ids[e] = u.ID
	}
	exec(`UPDATE users SET role = 'teacher' WHERE id = $1`, ids[teacher])
	var chID, openID string
	for slug, id := range map[string]*string{"c-exclusivo": &chID, "c-comum": &openID} {
		ch, err := s.CreateChallenge(ctx, store.CreateChallengeRequest{Slug: slug, Title: slug, Difficulty: "easy"})
		if err != nil {
			t.Fatal(err)
		}
		*id = ch.ID
	}
	t.Cleanup(func() {
		db.ExecContext(ctx, `DELETE FROM courses WHERE slug LIKE 'c-%'`)
		db.ExecContext(ctx, `DELETE FROM classes WHERE name LIKE 'c-%'`)
		db.ExecContext(ctx, `DELETE FROM lesson_grants WHERE email LIKE 'c-%'`)
		db.ExecContext(ctx, `DELETE FROM submissions WHERE challenge_id IN ($1, $2)`, chID, openID)
		db.ExecContext(ctx, `DELETE FROM challenges WHERE id IN ($1, $2)`, chID, openID)
		db.ExecContext(ctx, `DELETE FROM users WHERE email LIKE 'c-%'`)
	})

	drive := &fakeDrive{shared: map[string]string{}}
	svc := lessons.NewService(drive, "root", time.Minute).WithSharing(drive, lessons.NewPGGrants(db))
	cs := courses.NewStore(db)
	r := router.New(s, appmw.NewPangolinAuth(s, ""), nil, router.WithLessons(svc), router.WithCourses(cs))

	call := func(email, method, path string, body any, want int, into any) {
		t.Helper()
		var rd io.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rd = strings.NewReader(string(b))
		}
		req := httptest.NewRequest(method, "/api/v1"+path, rd)
		if email != "" {
			req.Header.Set("Remote-Email", email)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s %s as %q = %d %s; want %d", method, path, email, w.Code, w.Body, want)
		}
		if into != nil {
			if err := json.Unmarshal(w.Body.Bytes(), into); err != nil {
				t.Fatalf("decode %s: %v", path, err)
			}
		}
	}
	type m = map[string]any
	day := func(offset int) string {
		loc, _ := time.LoadLocation("America/Sao_Paulo")
		return time.Now().In(loc).AddDate(0, 0, offset).Format(time.DateOnly)
	}

	// Students can't touch anything of the teacher's.
	for _, p := range [][2]string{{"GET", "/classes"}, {"POST", "/classes"}, {"POST", "/courses"}, {"PUT", "/courses/c-curso"},
		{"POST", "/courses/c-curso/lessons"}, {"GET", "/course-requests"}, {"POST", "/course-requests/approve"}} {
		call(buyer, p[0], p[1], m{}, http.StatusForbidden, nil)
		call("", p[0], p[1], m{}, http.StatusUnauthorized, nil)
	}

	// The teacher builds a draft.
	course := m{"slug": "c-curso", "title": "Curso", "offer": "Pix", "published": false}
	call(teacher, "POST", "/courses", course, 200, nil)
	call(teacher, "POST", "/courses", course, http.StatusConflict, nil)
	call(teacher, "POST", "/courses", m{"slug": "Com Espaço", "title": "x"}, 422, nil)
	var saved struct{ ID string }
	lesson := func(title string, extra m) string {
		t.Helper()
		in := m{"title": title, "notes": "SEGREDO", "published": true}
		for k, v := range extra {
			in[k] = v
		}
		call(teacher, "POST", "/courses/c-curso/lessons", in, 200, &saved)
		return saved.ID
	}
	paid := lesson("Paga", m{"video_link": "https://drive.google.com/file/d/" + courseVideo + "/view",
		"items": []m{{"kind": "challenge", "ref": chID, "course_only": true}, {"kind": "challenge", "ref": openID}, {"kind": "design", "ref": "conta-bancaria"}}})
	sample := lesson("Grátis", m{"preview": true, "video_link": "https://youtu.be/dQw4w9WgXcQ"})
	hidden := lesson("Em gravação", m{"published": false})
	call(teacher, "POST", "/courses/c-curso/lessons", m{"title": "x", "video_link": "https://vimeo.com/1"}, 422, nil)
	call(teacher, "POST", "/courses/c-curso/lessons", m{"title": "x", "items": []m{{"kind": "challenge", "ref": "nada"}}}, 422, nil)

	at := func(id string) string { return "/courses/c-curso/lessons/" + id }
	call(buyer, "GET", "/courses/c-curso", nil, 404, nil) // draft
	call(buyer, "GET", at(sample), nil, 404, nil)
	course["published"] = true
	call(teacher, "PUT", "/courses/c-curso", course, 200, nil)

	// Without the course: outline and sample, nothing else.
	var detail courses.CourseDetail
	call(buyer, "GET", "/courses/c-curso", nil, 200, &detail)
	if detail.Open || len(detail.Outline) != 2 || detail.Outline[0].Open || !detail.Outline[1].Open || detail.Offer != "Pix" {
		t.Fatalf("locked course = %+v", detail)
	}
	call(buyer, "GET", at(paid), nil, 403, nil)
	call(buyer, "POST", at(paid)+"/play", nil, 403, nil)
	call(buyer, "PUT", at(paid)+"/done", m{"done": true}, 403, nil)
	call(buyer, "GET", at(hidden), nil, 404, nil)
	call(buyer, "GET", at(sample), nil, 200, nil)

	// Quiz: counts as one exercise, hides its key, a right answer stays right.
	const quiz = `[{"key":"a","type":"choice","prompt":"?","pieces":[{"key":"x","text":"X"},{"key":"y","text":"Y","why":"não"}],"answer":["x"],"why":"CHAVE"},
		{"key":"b","type":"order","prompt":"?","pieces":[{"key":"2","text":"2"},{"key":"1","text":"1"}],"answer":["1","2"],"why":"CHAVE"}]`
	exec(`UPDATE course_lessons SET quiz = $2 WHERE id = $1`, sample, quiz)
	exec(`UPDATE course_lessons SET quiz = $2 WHERE id = $1`, paid, quiz)
	var withQuiz courses.Lesson
	solvedNow := func(want int) {
		t.Helper()
		call(buyer, "GET", at(sample), nil, 200, &withQuiz)
		if withQuiz.Exercises != 1 || withQuiz.ExercisesSolved != want {
			t.Fatalf("quiz lesson = %d of %d exercises, want %d of 1", withQuiz.ExercisesSolved, withQuiz.Exercises, want)
		}
	}
	solvedNow(0)
	if len(withQuiz.Quiz) != 2 || withQuiz.Quiz[0].Answer != nil || withQuiz.Quiz[0].Why != "" {
		t.Fatalf("quiz before answering = %+v", withQuiz.Quiz)
	}
	call(buyer, "POST", at(paid)+"/quiz/a", m{"answer": []string{"x"}}, 403, nil)
	call(buyer, "POST", at(sample)+"/quiz/nada", m{"answer": []string{"x"}}, 404, nil)
	call(buyer, "POST", at(sample)+"/quiz/a", m{"answer": []string{"z"}}, 422, nil)
	var verdict courses.Verdict
	call(buyer, "POST", at(sample)+"/quiz/a", m{"answer": []string{"x"}}, 200, &verdict)
	if !verdict.Correct || verdict.Text != "CHAVE" {
		t.Errorf("right answer = %+v", verdict)
	}
	call(buyer, "POST", at(sample)+"/quiz/a", m{"answer": []string{"y"}}, 200, &verdict)
	solvedNow(0)
	if !withQuiz.Quiz[0].Solved || withQuiz.Quiz[1].Solved {
		t.Errorf("quiz halfway = %+v", withQuiz.Quiz)
	}
	call(buyer, "POST", at(sample)+"/quiz/b", m{"answer": []string{"1", "2"}}, 200, nil)
	solvedNow(1)
	exec(`UPDATE course_lessons SET quiz = '[]' WHERE id IN ($1, $2)`, sample, paid)
	var play courses.Playback
	call(buyer, "POST", at(sample)+"/play", nil, 200, &play)
	if !strings.Contains(play.EmbedURL, "youtube-nocookie.com/embed/dQw4w9WgXcQ") {
		t.Errorf("sample player = %+v", play)
	}

	// The lesson's name is its address, and stays when the title changes.
	var byName courses.Lesson
	call(buyer, "GET", "/courses/c-curso/lessons/gratis", nil, 200, &byName)
	if byName.ID != sample || byName.Slug != "gratis" {
		t.Errorf("lesson by name = %+v", byName.LessonSummary)
	}
	call(buyer, "GET", "/courses/c-curso/lessons/paga", nil, 403, nil)
	call(teacher, "PUT", "/courses/c-curso/lessons/gratis", m{"title": "Outro título", "published": true, "preview": true, "video_link": "https://youtu.be/dQw4w9WgXcQ"}, 200, nil)
	call(buyer, "GET", "/courses/c-curso/lessons/gratis", nil, 200, &byName)
	if byName.Title != "Outro título" {
		t.Errorf("renamed lesson = %+v", byName.LessonSummary)
	}
	for _, title := range []string{"Nova", "Grátis"} {
		twin := lesson(title, nil)
		call(teacher, "GET", at(twin), nil, 200, &byName)
		if want := map[string]string{"Nova": "nova-2", "Grátis": "gratis-2"}[title]; byName.Slug != want {
			t.Errorf("slug of a second %q = %q, want %q", title, byName.Slug, want)
		}
		call(teacher, "DELETE", at(twin), nil, 204, nil)
	}
	// A challenge's too, with the same rules as its id.
	call(buyer, "GET", "/challenges/c-comum", nil, 200, nil)
	call(buyer, "GET", "/challenges/c-exclusivo", nil, 404, nil)
	call(buyer, "GET", "/challenges/nao-existe", nil, 404, nil)
	call(buyer, "GET", "/challenges/c-comum/stats", nil, 200, nil)

	// Course-only challenge.
	lists := func(email, id string) bool {
		t.Helper()
		var l []struct{ ID string }
		call(email, "GET", "/challenges?limit=100", nil, 200, &l)
		return slices.ContainsFunc(l, func(c struct{ ID string }) bool { return c.ID == id })
	}
	for _, e := range []string{buyer, mentee} {
		if lists(e, chID) || !lists(e, openID) {
			t.Errorf("%s: exclusive listed = %v, ordinary listed = %v", e, lists(e, chID), lists(e, openID))
		}
		call(e, "GET", "/challenges/"+chID, nil, 404, nil)
		call(e, "POST", "/challenges/"+chID+"/submissions", m{"language": "python", "source_code": "x"}, 404, nil)
		call(e, "GET", "/challenges/"+chID+"/stats", nil, 404, nil)
		call(e, "GET", "/challenges/"+openID, nil, 200, nil)
	}
	if !lists(teacher, chID) {
		t.Error("teacher lost the exclusive challenge")
	}

	// Request, then approval into the wrong and the right class.
	call(buyer, "POST", "/courses/c-curso/request", nil, 204, nil)
	call(buyer, "POST", "/courses/c-curso/request", nil, 204, nil)
	call(buyer, "GET", "/courses/c-curso", nil, 200, &detail)
	if !detail.Requested {
		t.Error("request not shown back to the student")
	}
	var empty, class struct{ ID string }
	call(teacher, "POST", "/classes", m{"name": "c-vazia"}, 200, &empty)
	call(teacher, "POST", "/classes", m{"name": "c-turma", "courses": []string{"c-curso"}}, 200, &class)
	approve := m{"course_slug": "c-curso", "user_id": ids[buyer], "class_id": empty.ID, "expires_on": day(0)}
	call(teacher, "POST", "/course-requests/approve", approve, 422, nil)
	var reqs []courses.Request
	call(teacher, "GET", "/course-requests", nil, 200, &reqs)
	if len(reqs) != 1 || reqs[0].Email != buyer {
		t.Fatalf("requests after a refused approval = %+v; want it still pending", reqs)
	}
	approve["class_id"] = class.ID
	call(teacher, "POST", "/course-requests/approve", approve, 204, nil)

	// Last day: everything opens.
	var got courses.Lesson
	call(buyer, "GET", at(paid), nil, 200, &got)
	if got.Notes != "SEGREDO" || len(got.Items) != 3 || got.VideoLink != "" {
		t.Errorf("open lesson = %+v; want notes, 3 items and no raw link", got)
	}
	call(buyer, "POST", "/courses/c-curso/request", nil, http.StatusConflict, nil)
	call(buyer, "PUT", at(paid)+"/done", m{"done": true}, 204, nil)
	exec(`INSERT INTO submissions (challenge_id, user_id, language, source_code, status) VALUES ($1, $2, 'python', 'x', 'accepted')`, chID, ids[buyer])
	call(buyer, "GET", "/courses/c-curso", nil, 200, &detail)
	if !detail.Open || detail.LessonsDone != 1 || detail.Lessons != 2 || detail.Exercises != 3 || detail.ExercisesSolved != 1 {
		t.Errorf("progress = %+v", detail.Course)
	}
	if detail.ExpiresOn == nil || *detail.ExpiresOn != day(0) {
		t.Errorf("expires_on = %v, want today", detail.ExpiresOn)
	}
	call(buyer, "GET", "/challenges/"+chID, nil, 200, nil)
	if !lists(buyer, chID) || lists(mentee, chID) {
		t.Error("exclusive challenge must be listed only for the buyer")
	}
	call(buyer, "POST", at(paid)+"/play", nil, 200, &play)
	if drive.shared[courseVideo+" "+buyer] == "" {
		t.Fatal("play did not open the Drive file to the buyer")
	}

	// Mentoring recordings.
	var rec []lessons.Lesson
	call(buyer, "GET", "/lessons", nil, 200, &rec)
	if len(rec) != 0 {
		t.Error("buyer sees the mentoring recordings")
	}
	call(buyer, "POST", "/lessons/"+meetVideo+"/play", nil, 404, nil)
	call(mentee, "GET", "/lessons", nil, 200, &rec)
	if len(rec) != 0 {
		t.Error("someone in no class sees the recordings")
	}
	var mentoring struct{ ID string }
	call(teacher, "POST", "/classes", m{"name": "c-mentoria", "sees_recordings": true, "courses": []string{}}, 200, &mentoring)
	call(teacher, "POST", "/classes/"+mentoring.ID+"/members", m{"emails": []string{mentee}}, 204, nil)
	call(mentee, "GET", "/lessons", nil, 200, &rec)
	if len(rec) != 1 {
		t.Error("mentoring student does not see the recordings")
	}
	call(mentee, "POST", "/lessons/"+meetVideo+"/play", nil, 200, nil)
	var me struct {
		Rec     bool `json:"sees_recordings"`
		Courses bool `json:"has_courses"`
	}
	if call(buyer, "GET", "/auth/me", nil, 200, &me); me.Rec || !me.Courses {
		t.Errorf("buyer's sections = %+v", me)
	}

	// Expired yesterday: closed again, and Drive follows.
	lapsed, err := cs.LapsedGrants(ctx)
	if err != nil || slices.ContainsFunc(lapsed, func(g lessons.Grant) bool { return strings.HasPrefix(g.Email, "c-") }) {
		t.Fatalf("grants of active people listed as lapsed: %v, %v", lapsed, err)
	}
	call(teacher, "POST", "/classes/"+class.ID+"/members", m{"emails": []string{buyer}, "expires_on": day(-1)}, 204, nil)
	call(buyer, "GET", at(paid), nil, 403, nil)
	call(buyer, "POST", at(paid)+"/play", nil, 403, nil)
	call(buyer, "GET", "/challenges/"+chID, nil, 404, nil)
	lapsed, err = cs.LapsedGrants(ctx)
	if err != nil || len(lapsed) != 1 || lapsed[0].Email != buyer {
		t.Fatalf("lapsed = %+v, %v; want only the buyer's", lapsed, err)
	}
	if err := svc.Revoke(ctx, lapsed[0]); err != nil {
		t.Fatal(err)
	}
	if drive.shared[courseVideo+" "+buyer] != "" || drive.shared[meetVideo+" "+mentee] == "" {
		t.Errorf("Drive access after revoking = %v", drive.shared)
	}

	// Members: all or nothing, and renewing replaces the date.
	call(teacher, "POST", "/classes/"+class.ID+"/members", m{"emails": []string{visitor, "não é e-mail"}}, 422, nil)
	call(visitor, "GET", at(paid), nil, 403, nil)
	call(teacher, "POST", "/classes/"+class.ID+"/members", m{"emails": []string{strings.ToUpper(visitor), "c-novo@example.com"}}, 204, nil)
	call(visitor, "GET", at(paid), nil, 200, nil)
	var classes []courses.Class
	call(teacher, "GET", "/classes", nil, 200, &classes)
	i := slices.IndexFunc(classes, func(k courses.Class) bool { return k.ID == class.ID })
	if i < 0 || len(classes[i].Members) != 3 || classes[i].Members[0].Active || classes[i].Members[1].Joined || !classes[i].Members[2].Joined {
		t.Errorf("classes = %+v", classes)
	}
	call(teacher, "DELETE", "/classes/"+class.ID+"/members/"+visitor, nil, 204, nil)
	call(visitor, "GET", at(paid), nil, 403, nil)

	// "Ver como aluno" goes through the same doors.
	req := httptest.NewRequest("GET", "/api/v1"+at(paid), nil)
	req.Header.Set("Remote-Email", teacher)
	req.Header.Set("X-View-As", "student")
	w := httptest.NewRecorder()
	if r.ServeHTTP(w, req); w.Code != 403 {
		t.Errorf("teacher as student = %d, want 403", w.Code)
	}

	// Order, and an exclusive challenge no lesson uses goes back to everyone.
	call(teacher, "PUT", "/courses/c-curso/lessons/order", m{"ids": []string{sample, paid, hidden}}, 204, nil)
	call(teacher, "GET", "/courses/c-curso", nil, 200, &detail)
	if len(detail.Outline) != 3 || detail.Outline[0].ID != sample || detail.Outline[2].ID != hidden {
		t.Errorf("order = %+v", detail.Outline)
	}
	call(teacher, "DELETE", at(paid), nil, 204, nil)
	call(mentee, "GET", "/challenges/"+chID, nil, 200, nil)
}
