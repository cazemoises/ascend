package lessons

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"strings"
)

// Recordings play in Google's own player, straight from Drive to the
// student. Meet recordings only let editors download, so the API could not
// relay their bytes as a reader anyway. What Ascend does is make sure the
// student may open the file: the first time they press play, it adds them
// as a reader; when the teacher hides the lesson, it takes that back.

// ErrCannotShare means the service account isn't an editor of the file, so
// Drive won't let it see or change who has access.
var ErrCannotShare = errors.New("drive: not allowed to manage sharing")

// Permission is one entry of a file's sharing list.
type Permission struct {
	ID    string `json:"id"`
	Type  string `json:"type"` // user, group, domain, anyone
	Role  string `json:"role"`
	Email string `json:"emailAddress"`
}

// Sharer manages who can open a Drive file; DriveClient implements it.
type Sharer interface {
	Permissions(ctx context.Context, fileID string) ([]Permission, error)
	Share(ctx context.Context, fileID, email string) (permissionID string, err error)
	Unshare(ctx context.Context, fileID, permissionID string) error
	// Protect stops readers from downloading or copying the file.
	Protect(ctx context.Context, fileID string) error
	// Account is the address the teacher must add as an editor.
	Account() string
}

// Grant is a permission Ascend created.
type Grant struct {
	FileID, Email, PermissionID string
}

// GrantStore remembers the permissions Ascend created.
type GrantStore interface {
	Save(ctx context.Context, g Grant) error
	ForFile(ctx context.Context, fileID string) ([]Grant, error)
	Delete(ctx context.Context, g Grant) error
}

// Playback is what the page needs to show a recording.
type Playback struct {
	EmbedURL string `json:"embed_url"`
	DriveURL string `json:"drive_url"`
	// Shared is false when Ascend couldn't make sure the viewer has access;
	// Drive may still let them in, or ask them to request it.
	Shared bool `json:"shared"`
	// ShareWith is the account to make an editor of the folder; only sent to
	// the teacher, and only when Shared is false.
	ShareWith string `json:"share_with,omitempty"`
}

// WithSharing lets the service open recordings to each student on demand.
func (s *Service) WithSharing(sharer Sharer, grants GrantStore) *Service {
	s.sharer, s.grants = sharer, grants
	return s
}

// Play returns the player's address, after making sure email can open the
// file. A sharing failure is returned along with a usable Playback.
func (s *Service) Play(ctx context.Context, fileID, email string) (Playback, error) {
	base := "https://drive.google.com/file/d/" + url.PathEscape(fileID)
	p := Playback{EmbedURL: base + "/preview", DriveURL: base + "/view"}
	if s.sharer == nil {
		return p, nil
	}
	if err := s.ensureAccess(ctx, fileID, email); err != nil {
		p.ShareWith = s.sharer.Account()
		return p, fmt.Errorf("share lesson video: %w", err)
	}
	p.Shared = true
	return p, nil
}

func (s *Service) ensureAccess(ctx context.Context, fileID, email string) error {
	perms, err := s.sharer.Permissions(ctx, fileID)
	if err != nil {
		return err
	}
	for _, p := range perms {
		if p.Type == "anyone" || (p.Type == "user" && strings.EqualFold(p.Email, email)) {
			return nil
		}
	}
	id, err := s.sharer.Share(ctx, fileID, email)
	if err != nil {
		return err
	}
	g := Grant{FileID: fileID, Email: strings.ToLower(email), PermissionID: id}
	if err := s.grants.Save(ctx, g); err != nil {
		// Without the record nobody would ever take the permission back.
		return errors.Join(err, s.sharer.Unshare(ctx, fileID, id))
	}
	return nil
}

// revoke takes back every permission Ascend created on a file. Grants that
// fail stay recorded, so hiding the lesson again retries them.
func (s *Service) revoke(ctx context.Context, fileID string) error {
	if s.sharer == nil || fileID == "" {
		return nil
	}
	grants, err := s.grants.ForFile(ctx, fileID)
	if err != nil {
		return err
	}
	var errs []error
	for _, g := range grants {
		errs = append(errs, s.Revoke(ctx, g))
	}
	return errors.Join(errs...)
}

// Revoke takes back one permission Ascend created. On failure the grant
// stays recorded, so it can be tried again.
func (s *Service) Revoke(ctx context.Context, g Grant) error {
	// Already gone in Drive counts as taken back.
	if err := s.sharer.Unshare(ctx, g.FileID, g.PermissionID); err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	return s.grants.Delete(ctx, g)
}

// Protect makes sure Ascend controls the file, by turning off downloads for
// readers. When it can't, account is who must be made an editor.
func (s *Service) Protect(ctx context.Context, fileID string) (account string, err error) {
	if s.sharer == nil {
		return "", nil
	}
	return s.sharer.Account(), s.sharer.Protect(ctx, fileID)
}

// PGGrants stores grants in the lesson_grants table (migration 000034).
type PGGrants struct{ db *sql.DB }

func NewPGGrants(db *sql.DB) *PGGrants { return &PGGrants{db: db} }

func (p *PGGrants) Save(ctx context.Context, g Grant) error {
	_, err := p.db.ExecContext(ctx, `
		INSERT INTO lesson_grants (file_id, email, permission_id) VALUES ($1, $2, $3)
		ON CONFLICT (file_id, email) DO UPDATE SET permission_id = EXCLUDED.permission_id, granted_at = now()`,
		g.FileID, g.Email, g.PermissionID)
	if err != nil {
		return fmt.Errorf("save lesson grant: %w", err)
	}
	return nil
}

func (p *PGGrants) ForFile(ctx context.Context, fileID string) ([]Grant, error) {
	rows, err := p.db.QueryContext(ctx, `SELECT file_id, email, permission_id FROM lesson_grants WHERE file_id = $1`, fileID)
	if err != nil {
		return nil, fmt.Errorf("query lesson grants: %w", err)
	}
	defer rows.Close()
	var out []Grant
	for rows.Next() {
		var g Grant
		if err := rows.Scan(&g.FileID, &g.Email, &g.PermissionID); err != nil {
			return nil, fmt.Errorf("scan lesson grant: %w", err)
		}
		out = append(out, g)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate lesson grants: %w", err)
	}
	return out, nil
}

func (p *PGGrants) Delete(ctx context.Context, g Grant) error {
	if _, err := p.db.ExecContext(ctx, `DELETE FROM lesson_grants WHERE file_id = $1 AND email = $2`, g.FileID, g.Email); err != nil {
		return fmt.Errorf("delete lesson grant: %w", err)
	}
	return nil
}
