package courses

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"github.com/lib/pq"
)

var (
	ErrNotFound = errors.New("não encontrado")
	// ErrNoAccess means the course exists and the viewer doesn't have it.
	ErrNoAccess = errors.New("você não tem acesso a este curso")
	ErrConflict = errors.New("já existe")
	// ErrInvalid means the change refers to something that isn't there.
	ErrInvalid = errors.New("referência inválida")
)

// Viewer is who is asking. Teacher is the effective role, so "ver como
// aluno" goes through the same checks a student does.
type Viewer struct {
	UserID, Email string
	Teacher       bool
}

type Course struct {
	Slug            string  `json:"slug"`
	Title           string  `json:"title"`
	Tagline         string  `json:"tagline"`
	Published       bool    `json:"published"`
	Open            bool    `json:"open"`
	ExpiresOn       *string `json:"expires_on"`
	Lessons         int     `json:"lessons"`
	LessonsDone     int     `json:"lessons_done"`
	Exercises       int     `json:"exercises"`
	ExercisesSolved int     `json:"exercises_solved"`
	// PriceCents is nil for a course that isn't sold through the site.
	PriceCents *int   `json:"price_cents"`
	Billing    string `json:"billing"`
}

type CourseDetail struct {
	Course
	Description string          `json:"description"`
	Offer       string          `json:"offer"`
	Requested   bool            `json:"requested"`
	Outline     []LessonSummary `json:"outline"`
}

// LessonSummary is what everyone who sees the course may know about a lesson.
type LessonSummary struct {
	ID string `json:"id"`
	// Slug names the lesson in its address, within the course.
	Slug      string `json:"slug"`
	Title     string `json:"title"`
	Summary   string `json:"summary"`
	Minutes   int    `json:"minutes"`
	Published bool   `json:"published"`
	Preview   bool   `json:"preview"`
	// Cover is a picture of the site, relative to its address; may be empty.
	Cover           string `json:"cover"`
	Open            bool   `json:"open"`
	HasVideo        bool   `json:"has_video"`
	Done            bool   `json:"done"`
	Exercises       int    `json:"exercises"`
	ExercisesSolved int    `json:"exercises_solved"`
}

type Lesson struct {
	LessonSummary
	CourseSlug  string `json:"course_slug"`
	CourseTitle string `json:"course_title"`
	Notes       string `json:"notes"`
	Items       []Item `json:"items"`
	// Quiz are the lesson's own questions; together they count as one exercise.
	Quiz []QuizState `json:"quiz"`
	// VideoLink is only sent to teachers.
	VideoLink string `json:"video_link,omitempty"`

	videoKind, videoRef string
	questions           []Question
}

// Item is one exercise of a lesson.
type Item struct {
	Kind string `json:"kind"` // challenge | design
	// Slug names it in the address.
	Slug       string `json:"slug"`
	Ref        string `json:"ref"` // challenge id or design case slug
	Title      string `json:"title"`
	Difficulty string `json:"difficulty,omitempty"`
	Solved     bool   `json:"solved"`
	CourseOnly bool   `json:"course_only"`
}

type CourseInput struct {
	Slug        string `json:"slug"`
	Title       string `json:"title"`
	Tagline     string `json:"tagline"`
	Description string `json:"description"`
	Offer       string `json:"offer"`
	PriceCents  *int   `json:"price_cents"`
	Billing     string `json:"billing"`
	Published   bool   `json:"published"`
}

type LessonInput struct {
	Title     string `json:"title"`
	Summary   string `json:"summary"`
	Notes     string `json:"notes"`
	Minutes   int    `json:"minutes"`
	Published bool   `json:"published"`
	Preview   bool   `json:"preview"`
	VideoLink string `json:"video_link"`
	Items     []Item `json:"items"`
}

type Store struct{ db *sql.DB }

func NewStore(db *sql.DB) *Store { return &Store{db: db} }

// itemSolved: did user $1 solve item i? A design case counts once every
// question of its two guided steps is right.
const itemSolved = `(CASE WHEN i.challenge_id IS NOT NULL THEN
	EXISTS (SELECT 1 FROM submissions s WHERE s.challenge_id = i.challenge_id AND s.user_id = NULLIF($1, '')::uuid AND s.status = 'accepted')
  ELSE COALESCE((SELECT jsonb_array_length(d.exercise->'pieces') + jsonb_array_length(d.exercise->'decisions') > 0
	       AND (SELECT count(*) FROM design_answers a WHERE a.case_id = d.id AND a.student_id = NULLIF($1, '')::uuid AND a.solved)
	        >= jsonb_array_length(d.exercise->'pieces') + jsonb_array_length(d.exercise->'decisions')
	  FROM design_cases d WHERE d.id = i.design_case_id), false) END)`

// quizSolved: did user $1 get every question of lesson l right?
const quizSolved = `l.quiz <> '[]' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(l.quiz) q WHERE NOT EXISTS (
	SELECT 1 FROM course_quiz_answers a WHERE a.lesson_id = l.id AND a.question = q->>'key' AND a.user_id = NULLIF($1, '')::uuid AND a.solved))`

// courseColumns needs c = courses, $1 = user id, $2 = email, $3 = teacher.
// Students only count what is published.
const courseColumns = `c.slug, c.title, c.tagline, c.published,
	($3::boolean OR has_course_access($2, c.id)),
	(SELECT CASE WHEN bool_or(m.expires_on IS NULL) THEN NULL ELSE to_char(max(m.expires_on), 'YYYY-MM-DD') END
	   FROM class_members m JOIN class_courses cc ON cc.class_id = m.class_id
	  WHERE cc.course_id = c.id AND m.email = lower($2) AND membership_active(m.expires_on)),
	(SELECT count(*) FROM course_lessons l WHERE l.course_id = c.id AND ($3 OR l.published)),
	(SELECT count(*) FROM course_lessons l JOIN course_lessons_done x ON x.lesson_id = l.id AND x.user_id = NULLIF($1, '')::uuid
	  WHERE l.course_id = c.id AND ($3 OR l.published)),
	(SELECT count(*) FROM course_lessons l JOIN course_lesson_items i ON i.lesson_id = l.id WHERE l.course_id = c.id AND ($3 OR l.published))
	  + (SELECT count(*) FROM course_lessons l WHERE l.course_id = c.id AND ($3 OR l.published) AND l.quiz <> '[]'),
	(SELECT count(*) FROM course_lessons l JOIN course_lesson_items i ON i.lesson_id = l.id
	  WHERE l.course_id = c.id AND ($3 OR l.published) AND ` + itemSolved + `)
	  + (SELECT count(*) FROM course_lessons l WHERE l.course_id = c.id AND ($3 OR l.published) AND ` + quizSolved + `),
	c.price_cents, c.billing`

func courseDest(c *Course) []any {
	return []any{&c.Slug, &c.Title, &c.Tagline, &c.Published, &c.Open, &c.ExpiresOn,
		&c.Lessons, &c.LessonsDone, &c.Exercises, &c.ExercisesSolved, &c.PriceCents, &c.Billing}
}

func (s *Store) List(ctx context.Context, v Viewer) ([]Course, error) {
	rows, err := s.db.QueryContext(ctx,
		`SELECT `+courseColumns+` FROM courses c WHERE $3 OR c.published ORDER BY c.created_at, c.slug`,
		v.UserID, v.Email, v.Teacher)
	if err != nil {
		return nil, fmt.Errorf("query courses: %w", err)
	}
	defer rows.Close()
	out := []Course{}
	for rows.Next() {
		var c Course
		if err := rows.Scan(courseDest(&c)...); err != nil {
			return nil, fmt.Errorf("scan course: %w", err)
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) Get(ctx context.Context, v Viewer, slug string) (CourseDetail, error) {
	var d CourseDetail
	dest := append(courseDest(&d.Course), &d.Description, &d.Offer, &d.Requested)
	err := s.db.QueryRowContext(ctx, `SELECT `+courseColumns+`, c.description, c.offer,
		EXISTS (SELECT 1 FROM course_requests r WHERE r.course_id = c.id AND r.user_id = NULLIF($1, '')::uuid)
		FROM courses c WHERE c.slug = $4 AND ($3 OR c.published)`,
		v.UserID, v.Email, v.Teacher, slug).Scan(dest...)
	if errors.Is(err, sql.ErrNoRows) {
		return CourseDetail{}, ErrNotFound
	}
	if err != nil {
		return CourseDetail{}, fmt.Errorf("query course: %w", err)
	}

	rows, err := s.db.QueryContext(ctx, `SELECT `+lessonColumns+`
		FROM course_lessons l JOIN courses c ON c.id = l.course_id
		WHERE c.slug = $4 AND ($3 OR l.published) ORDER BY l.ordinal, l.created_at`,
		v.UserID, v.Email, v.Teacher, slug)
	if err != nil {
		return CourseDetail{}, fmt.Errorf("query outline: %w", err)
	}
	defer rows.Close()
	d.Outline = []LessonSummary{}
	for rows.Next() {
		var l LessonSummary
		if err := rows.Scan(lessonDest(&l)...); err != nil {
			return CourseDetail{}, fmt.Errorf("scan outline: %w", err)
		}
		d.Outline = append(d.Outline, l)
	}
	return d, rows.Err()
}

// lessonColumns needs l = course_lessons, c = courses and the same $1-$3.
const lessonColumns = `l.id, l.slug, l.title, l.summary, l.minutes, l.published, l.preview, l.cover,
	($3::boolean OR l.preview OR has_course_access($2, c.id)), l.video_ref IS NOT NULL,
	EXISTS (SELECT 1 FROM course_lessons_done x WHERE x.lesson_id = l.id AND x.user_id = NULLIF($1, '')::uuid),
	(SELECT count(*) FROM course_lesson_items i WHERE i.lesson_id = l.id) + (l.quiz <> '[]')::int,
	(SELECT count(*) FROM course_lesson_items i WHERE i.lesson_id = l.id AND ` + itemSolved + `) + (` + quizSolved + `)::int`

func lessonDest(l *LessonSummary) []any {
	return []any{&l.ID, &l.Slug, &l.Title, &l.Summary, &l.Minutes, &l.Published, &l.Preview, &l.Cover, &l.Open, &l.HasVideo, &l.Done,
		&l.Exercises, &l.ExercisesSolved}
}

// GetLesson returns the whole lesson, or ErrNoAccess when the viewer may
// know it exists but not open it.
func (s *Store) GetLesson(ctx context.Context, v Viewer, slug, id string) (Lesson, error) {
	var l Lesson
	var quiz []byte
	dest := append(lessonDest(&l.LessonSummary), &l.CourseSlug, &l.CourseTitle, &l.Notes, &l.videoKind, &l.videoRef, &quiz)
	err := s.db.QueryRowContext(ctx, `SELECT `+lessonColumns+`, c.slug, c.title, l.notes,
		COALESCE(l.video_kind, ''), COALESCE(l.video_ref, ''), l.quiz
		FROM course_lessons l JOIN courses c ON c.id = l.course_id
		WHERE c.slug = $4 AND $5 IN (l.id::text, l.slug) AND ($3 OR (c.published AND l.published))`,
		v.UserID, v.Email, v.Teacher, slug, id).Scan(dest...)
	if errors.Is(err, sql.ErrNoRows) {
		return Lesson{}, ErrNotFound
	}
	if err != nil {
		return Lesson{}, fmt.Errorf("query lesson: %w", err)
	}
	if !l.Open {
		return Lesson{}, ErrNoAccess
	}
	if l.questions, err = parseQuiz(quiz); err != nil {
		return Lesson{}, err
	}
	if err := s.quizStates(ctx, v.UserID, &l); err != nil {
		return Lesson{}, err
	}
	if v.Teacher {
		l.VideoLink = VideoLink(l.videoKind, l.videoRef)
	}

	rows, err := s.db.QueryContext(ctx, `
		SELECT CASE WHEN i.challenge_id IS NULL THEN 'design' ELSE 'challenge' END,
		       COALESCE(ch.id::text, d.slug), COALESCE(ch.slug, d.slug), COALESCE(ch.title, d.title), COALESCE(ch.difficulty::text, ''),
		       `+itemSolved+`, COALESCE(ch.course_only, false)
		  FROM course_lesson_items i
		  LEFT JOIN challenges ch ON ch.id = i.challenge_id
		  LEFT JOIN design_cases d ON d.id = i.design_case_id
		 WHERE i.lesson_id = $2::uuid ORDER BY i.ordinal`, v.UserID, l.ID)
	if err != nil {
		return Lesson{}, fmt.Errorf("query lesson items: %w", err)
	}
	defer rows.Close()
	l.Items = []Item{}
	for rows.Next() {
		var it Item
		if err := rows.Scan(&it.Kind, &it.Ref, &it.Slug, &it.Title, &it.Difficulty, &it.Solved, &it.CourseOnly); err != nil {
			return Lesson{}, fmt.Errorf("scan lesson item: %w", err)
		}
		l.Items = append(l.Items, it)
	}
	return l, rows.Err()
}

func (s *Store) SetDone(ctx context.Context, userID, lessonID string, done bool) error {
	query := `DELETE FROM course_lessons_done WHERE lesson_id = $1 AND user_id = $2`
	if done {
		query = `INSERT INTO course_lessons_done (lesson_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`
	}
	if _, err := s.db.ExecContext(ctx, query, lessonID, userID); err != nil {
		return fmt.Errorf("save lesson done: %w", err)
	}
	return nil
}

// --- editing ---------------------------------------------------------------

func (s *Store) CreateCourse(ctx context.Context, in CourseInput) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO courses (slug, title, tagline, description, offer, published, price_cents, billing)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		in.Slug, in.Title, in.Tagline, in.Description, in.Offer, in.Published, in.PriceCents, in.Billing)
	return wrap("create course", err)
}

func (s *Store) UpdateCourse(ctx context.Context, slug string, in CourseInput) error {
	return s.one(ctx, "update course", `
		UPDATE courses SET slug = $2, title = $3, tagline = $4, description = $5, offer = $6, published = $7,
		       price_cents = $8, billing = $9, updated_at = now()
		 WHERE slug = $1`, slug, in.Slug, in.Title, in.Tagline, in.Description, in.Offer, in.Published, in.PriceCents, in.Billing)
}

func (s *Store) DeleteCourse(ctx context.Context, slug string) error {
	if err := s.one(ctx, "delete course", `DELETE FROM courses WHERE slug = $1`, slug); err != nil {
		return err
	}
	return releaseChallenges(ctx, s.db)
}

// SaveLesson creates (id == "") or replaces a lesson and its exercises.
func (s *Store) SaveLesson(ctx context.Context, slug, id string, in LessonInput) (string, error) {
	kind, ref, err := ParseVideo(in.VideoLink)
	if err != nil {
		return "", err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after commit

	args := []any{slug, in.Title, in.Summary, in.Notes, in.Minutes, in.Published, in.Preview, kind, ref}
	if id == "" {
		err = tx.QueryRowContext(ctx, `
			INSERT INTO course_lessons (course_id, ordinal, title, summary, notes, minutes, published, preview, video_kind, video_ref)
			SELECT c.id, COALESCE((SELECT max(ordinal) + 1 FROM course_lessons WHERE course_id = c.id), 0),
			       $2, $3, $4, $5, $6, $7, NULLIF($8, ''), NULLIF($9, '')
			  FROM courses c WHERE c.slug = $1 RETURNING id`, args...).Scan(&id)
	} else {
		err = tx.QueryRowContext(ctx, `
			UPDATE course_lessons l
			   SET title = $2, summary = $3, notes = $4, minutes = $5, published = $6, preview = $7,
			       video_kind = NULLIF($8, ''), video_ref = NULLIF($9, ''), updated_at = now()
			  FROM courses c
			 WHERE c.id = l.course_id AND c.slug = $1 AND $10 IN (l.id::text, l.slug) RETURNING l.id`, append(args, id)...).Scan(&id)
	}
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", wrap("save lesson", err)
	}

	if _, err := tx.ExecContext(ctx, `DELETE FROM course_lesson_items WHERE lesson_id = $1`, id); err != nil {
		return "", fmt.Errorf("clear lesson items: %w", err)
	}
	for n, it := range in.Items {
		res, err := tx.ExecContext(ctx, `
			INSERT INTO course_lesson_items (lesson_id, ordinal, challenge_id, design_case_id)
			SELECT $1, $2, x.challenge_id, x.design_case_id FROM (
			  SELECT id AS challenge_id, NULL::uuid AS design_case_id FROM challenges WHERE $3 = 'challenge' AND id::text = $4
			  UNION ALL
			  SELECT NULL, id FROM design_cases WHERE $3 = 'design' AND slug = $4) x`, id, n, it.Kind, it.Ref)
		if err != nil {
			return "", wrap("save lesson item", err)
		}
		if added, _ := res.RowsAffected(); added != 1 {
			return "", fmt.Errorf("%w: exercício %q", ErrInvalid, it.Ref)
		}
		if it.Kind == "challenge" {
			if _, err := tx.ExecContext(ctx, `UPDATE challenges SET course_only = $2 WHERE id::text = $1 AND course_only <> $2`, it.Ref, it.CourseOnly); err != nil {
				return "", fmt.Errorf("mark course-only challenge: %w", err)
			}
		}
	}
	if err := releaseChallenges(ctx, tx); err != nil {
		return "", err
	}
	return id, wrap("commit lesson", tx.Commit())
}

func (s *Store) DeleteLesson(ctx context.Context, slug, id string) error {
	if err := s.one(ctx, "delete lesson", `
		DELETE FROM course_lessons l USING courses c WHERE c.id = l.course_id AND c.slug = $1 AND $2 IN (l.id::text, l.slug)`, slug, id); err != nil {
		return err
	}
	return releaseChallenges(ctx, s.db)
}

// releaseChallenges opens to everyone the course-only challenges no lesson
// uses any more; otherwise nobody but the teacher would ever see them again.
func releaseChallenges(ctx context.Context, db interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}) error {
	_, err := db.ExecContext(ctx, `
		UPDATE challenges ch SET course_only = false
		 WHERE course_only AND NOT EXISTS (SELECT 1 FROM course_lesson_items i WHERE i.challenge_id = ch.id)`)
	return wrap("release challenges", err)
}

// Reorder puts the lessons in the order of ids; lessons left out go last.
func (s *Store) Reorder(ctx context.Context, slug string, ids []string) error {
	_, err := s.db.ExecContext(ctx, `
		UPDATE course_lessons l SET ordinal = COALESCE(array_position($2::text[], l.id::text), 100000 + l.ordinal)
		  FROM courses c WHERE c.id = l.course_id AND c.slug = $1`, slug, pq.Array(ids))
	return wrap("reorder lessons", err)
}

// --- requests --------------------------------------------------------------

type Request struct {
	CourseSlug  string `json:"course_slug"`
	CourseTitle string `json:"course_title"`
	UserID      string `json:"user_id"`
	Email       string `json:"email"`
	CreatedAt   string `json:"created_at"`
}

func (s *Store) RequestAccess(ctx context.Context, userID, slug string) error {
	_, err := s.db.ExecContext(ctx, `
		INSERT INTO course_requests (course_id, user_id) SELECT id, $2 FROM courses WHERE slug = $1
		ON CONFLICT DO NOTHING`, slug, userID)
	return wrap("request access", err)
}

func (s *Store) Requests(ctx context.Context) ([]Request, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT c.slug, c.title, u.id, u.email, to_char(r.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
		  FROM course_requests r JOIN courses c ON c.id = r.course_id JOIN users u ON u.id = r.user_id
		 ORDER BY r.created_at`)
	if err != nil {
		return nil, fmt.Errorf("query requests: %w", err)
	}
	defer rows.Close()
	out := []Request{}
	for rows.Next() {
		var r Request
		if err := rows.Scan(&r.CourseSlug, &r.CourseTitle, &r.UserID, &r.Email, &r.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan request: %w", err)
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// Approve turns a request into a membership of a class that has the course.
func (s *Store) Approve(ctx context.Context, slug, userID, classID string, expiresOn *string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after commit

	var courseID, email string
	err = tx.QueryRowContext(ctx, `
		DELETE FROM course_requests r USING courses c, users u
		 WHERE c.id = r.course_id AND u.id = r.user_id AND c.slug = $1 AND r.user_id::text = $2
		RETURNING c.id, lower(u.email)`, slug, userID).Scan(&courseID, &email)
	if errors.Is(err, sql.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("take request: %w", err)
	}
	res, err := tx.ExecContext(ctx, `
		INSERT INTO class_members (class_id, email, expires_on)
		SELECT cc.class_id, $3, $4::date FROM class_courses cc WHERE cc.class_id::text = $1 AND cc.course_id = $2
		ON CONFLICT (class_id, email) DO UPDATE SET expires_on = EXCLUDED.expires_on`, classID, courseID, email, expiresOn)
	if err != nil {
		return wrap("add member", err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return fmt.Errorf("%w: esta turma não inclui o curso pedido", ErrInvalid)
	}
	return wrap("commit approval", tx.Commit())
}

func (s *Store) Dismiss(ctx context.Context, slug, userID string) error {
	return s.one(ctx, "dismiss request", `
		DELETE FROM course_requests r USING courses c WHERE c.id = r.course_id AND c.slug = $1 AND r.user_id::text = $2`, slug, userID)
}

// --- classes ---------------------------------------------------------------

type Class struct {
	ID             string   `json:"id"`
	Name           string   `json:"name"`
	SeesRecordings bool     `json:"sees_recordings"`
	Courses        []string `json:"courses"`
	Members        []Member `json:"members"`
}

type Member struct {
	Email     string  `json:"email"`
	ExpiresOn *string `json:"expires_on"`
	Active    bool    `json:"active"`
	// Joined is false until the person logs in for the first time.
	Joined bool `json:"joined"`
}

type ClassInput struct {
	Name           string   `json:"name"`
	SeesRecordings bool     `json:"sees_recordings"`
	Courses        []string `json:"courses"`
}

func (s *Store) Classes(ctx context.Context) ([]Class, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT k.id, k.name, k.sees_recordings,
		       ARRAY(SELECT c.slug FROM class_courses cc JOIN courses c ON c.id = cc.course_id WHERE cc.class_id = k.id ORDER BY c.created_at)
		  FROM classes k ORDER BY k.created_at`)
	if err != nil {
		return nil, fmt.Errorf("query classes: %w", err)
	}
	defer rows.Close()
	out := []Class{}
	index := map[string]int{}
	for rows.Next() {
		k := Class{Members: []Member{}}
		if err := rows.Scan(&k.ID, &k.Name, &k.SeesRecordings, pq.Array(&k.Courses)); err != nil {
			return nil, fmt.Errorf("scan class: %w", err)
		}
		index[k.ID] = len(out)
		out = append(out, k)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate classes: %w", err)
	}

	members, err := s.db.QueryContext(ctx, `
		SELECT m.class_id, m.email, to_char(m.expires_on, 'YYYY-MM-DD'), membership_active(m.expires_on),
		       EXISTS (SELECT 1 FROM users u WHERE u.email = m.email)
		  FROM class_members m ORDER BY m.email`)
	if err != nil {
		return nil, fmt.Errorf("query members: %w", err)
	}
	defer members.Close()
	for members.Next() {
		var classID string
		var m Member
		if err := members.Scan(&classID, &m.Email, &m.ExpiresOn, &m.Active, &m.Joined); err != nil {
			return nil, fmt.Errorf("scan member: %w", err)
		}
		if i, ok := index[classID]; ok {
			out[i].Members = append(out[i].Members, m)
		}
	}
	return out, members.Err()
}

// SaveClass creates (id == "") or replaces a class and its courses.
func (s *Store) SaveClass(ctx context.Context, id string, in ClassInput) (string, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after commit

	if id == "" {
		err = tx.QueryRowContext(ctx, `INSERT INTO classes (name, sees_recordings) VALUES ($1, $2) RETURNING id`,
			in.Name, in.SeesRecordings).Scan(&id)
	} else {
		err = tx.QueryRowContext(ctx, `UPDATE classes SET name = $2, sees_recordings = $3 WHERE id::text = $1 RETURNING id`,
			id, in.Name, in.SeesRecordings).Scan(&id)
	}
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", wrap("save class", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM class_courses WHERE class_id = $1`, id); err != nil {
		return "", fmt.Errorf("clear class courses: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO class_courses (class_id, course_id) SELECT $1, id FROM courses WHERE slug = ANY($2)`, id, pq.Array(in.Courses)); err != nil {
		return "", wrap("save class courses", err)
	}
	return id, wrap("commit class", tx.Commit())
}

func (s *Store) DeleteClass(ctx context.Context, id string) error {
	return s.one(ctx, "delete class", `DELETE FROM classes WHERE id::text = $1`, id)
}

// AddMembers adds or renews members; emails must already be valid.
func (s *Store) AddMembers(ctx context.Context, classID string, emails []string, expiresOn *string) error {
	return s.one(ctx, "add members", `
		INSERT INTO class_members (class_id, email, expires_on)
		SELECT DISTINCT k.id, lower(e), $3::date FROM classes k, unnest($2::text[]) e WHERE k.id::text = $1
		ON CONFLICT (class_id, email) DO UPDATE SET expires_on = EXCLUDED.expires_on`, classID, pq.Array(emails), expiresOn)
}

func (s *Store) RemoveMember(ctx context.Context, classID, email string) error {
	return s.one(ctx, "remove member", `DELETE FROM class_members WHERE class_id::text = $1 AND email = lower($2)`, classID, email)
}

// Sections reports what the navigation offers a student: the mentoring
// recordings, and the courses once one is published.
func (s *Store) Sections(ctx context.Context, email string) (recordings, courses bool, err error) {
	err = s.db.QueryRowContext(ctx, `SELECT sees_recordings($1), EXISTS (SELECT 1 FROM courses WHERE published)`, email).
		Scan(&recordings, &courses)
	return recordings, courses, wrap("query sections", err)
}

// SeesRecordings reports whether a student may see the mentoring recordings.
func (s *Store) SeesRecordings(ctx context.Context, email string) (bool, error) {
	var ok bool
	if err := s.db.QueryRowContext(ctx, `SELECT sees_recordings($1)`, email).Scan(&ok); err != nil {
		return false, fmt.Errorf("query recordings access: %w", err)
	}
	return ok, nil
}

// one runs a statement that must touch something.
func (s *Store) one(ctx context.Context, what, query string, args ...any) error {
	res, err := s.db.ExecContext(ctx, query, args...)
	if err != nil {
		return wrap(what, err)
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

func wrap(what string, err error) error {
	var pqErr *pq.Error
	switch {
	case err == nil:
		return nil
	case errors.As(err, &pqErr) && pqErr.Code == "23505":
		return ErrConflict
	case errors.As(err, &pqErr) && (pqErr.Code == "23503" || pqErr.Code == "23514" || pqErr.Code == "22P02" || pqErr.Code == "22008" || pqErr.Code == "22007"):
		return fmt.Errorf("%w: %s", ErrInvalid, pqErr.Message)
	}
	return fmt.Errorf("%s: %w", what, err)
}
