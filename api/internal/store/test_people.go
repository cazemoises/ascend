package store

import (
	"context"
	"fmt"
)

type TestPerson struct {
	Email string `json:"email"`
	Role  string `json:"role"`
}

// TestPeople lists who a tester can be in staging, teachers first.
func (s *Store) TestPeople(ctx context.Context) ([]TestPerson, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT email, role FROM users ORDER BY role DESC, email LIMIT 200`)
	if err != nil {
		return nil, fmt.Errorf("query test people: %w", err)
	}
	defer rows.Close()
	out := []TestPerson{}
	for rows.Next() {
		var p TestPerson
		if err := rows.Scan(&p.Email, &p.Role); err != nil {
			return nil, fmt.Errorf("scan test person: %w", err)
		}
		out = append(out, p)
	}
	return out, rows.Err()
}
