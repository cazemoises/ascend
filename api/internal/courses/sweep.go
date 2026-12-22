package courses

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/caze/ascend/api/internal/lessons"
)

// LapsedGrants lists the Drive permissions Ascend gave to people who may no
// longer watch that video: the membership ended, the course or lesson was
// unpublished, or their classes don't include the mentoring recordings.
func (s *Store) LapsedGrants(ctx context.Context) ([]lessons.Grant, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT g.file_id, g.email, g.permission_id
		  FROM lesson_grants g
		 WHERE NOT EXISTS (SELECT 1 FROM users u WHERE u.email = g.email AND u.role = 'teacher')
		   AND CASE WHEN EXISTS (SELECT 1 FROM course_lessons l WHERE l.video_kind = 'drive' AND l.video_ref = g.file_id)
		       THEN NOT EXISTS (
		         SELECT 1 FROM course_lessons l JOIN courses c ON c.id = l.course_id
		          WHERE l.video_kind = 'drive' AND l.video_ref = g.file_id AND l.published AND c.published
		            AND (l.preview OR has_course_access(g.email, c.id)))
		       ELSE NOT sees_recordings(g.email) END`)
	if err != nil {
		return nil, fmt.Errorf("query lapsed grants: %w", err)
	}
	defer rows.Close()
	var out []lessons.Grant
	for rows.Next() {
		var g lessons.Grant
		if err := rows.Scan(&g.FileID, &g.Email, &g.PermissionID); err != nil {
			return nil, fmt.Errorf("scan lapsed grant: %w", err)
		}
		out = append(out, g)
	}
	return out, rows.Err()
}

// Sweep takes back every lapsed permission, now and then every interval,
// until ctx ends. A failure is retried on the next round.
func Sweep(ctx context.Context, s *Store, revoke func(context.Context, lessons.Grant) error, every time.Duration) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		lapsed, err := s.LapsedGrants(ctx)
		if err != nil {
			slog.Error("courses: list lapsed Drive access", "err", err)
		}
		for _, g := range lapsed {
			if err := revoke(ctx, g); err != nil {
				slog.Warn("courses: take back Drive access", "file", g.FileID, "err", err)
				continue
			}
			slog.Info("courses: Drive access taken back", "file", g.FileID)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}
