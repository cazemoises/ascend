// Package payments sells courses: it opens a charge at the provider, asks
// the provider what was paid, and turns that into a class membership.
package payments

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"time"
)

var (
	ErrNotFound = errors.New("não encontrado")
	ErrNotSold  = errors.New("este curso não está à venda por aqui")
	ErrHasIt    = errors.New("você já tem este curso")
)

// Provider is the payment company; *Asaas implements it.
type Provider interface {
	Create(ctx context.Context, o Order, p Payer) (ref string, err error)
	Charges(ctx context.Context, billing, ref string) ([]Charge, error)
	Cancel(ctx context.Context, billing, ref string) error
}

type Service struct {
	db       *sql.DB
	provider Provider
}

func NewService(db *sql.DB, provider Provider) *Service {
	return &Service{db: db, provider: provider}
}

// Purchase is what the buyer sees of theirs.
type Purchase struct {
	ID         string  `json:"-"`
	Status     string  `json:"status"`
	Billing    string  `json:"billing"`
	PriceCents int     `json:"price_cents"`
	Paid       bool    `json:"paid"`
	PaidUntil  *string `json:"paid_until"`
	InvoiceURL string  `json:"invoice_url"`
	InvoiceDue *string `json:"invoice_due"`

	ref       string
	syncedAt  sql.NullTime
	createdAt time.Time
}

const purchaseColumns = `p.id, p.status, p.billing, p.price_cents, p.paid, to_char(p.paid_until, 'YYYY-MM-DD'),
	p.invoice_url, to_char(p.invoice_due, 'YYYY-MM-DD'), COALESCE(p.provider_ref, ''), p.synced_at, p.created_at`

func dest(p *Purchase) []any {
	return []any{&p.ID, &p.Status, &p.Billing, &p.PriceCents, &p.Paid, &p.PaidUntil,
		&p.InvoiceURL, &p.InvoiceDue, &p.ref, &p.syncedAt, &p.createdAt}
}

func (s *Service) one(ctx context.Context, where string, args ...any) (Purchase, error) {
	var p Purchase
	err := s.db.QueryRowContext(ctx, `SELECT `+purchaseColumns+`
		FROM purchases p JOIN courses c ON c.id = p.course_id WHERE `+where, args...).Scan(dest(&p)...)
	if errors.Is(err, sql.ErrNoRows) {
		return Purchase{}, ErrNotFound
	}
	if err != nil {
		return Purchase{}, fmt.Errorf("query purchase: %w", err)
	}
	return p, nil
}

// Current is the user's latest purchase of a course. While it's waiting for
// payment, each look also asks the provider, at most every few seconds.
func (s *Service) Current(ctx context.Context, userID, slug string) (Purchase, error) {
	const where = `c.slug = $1 AND p.user_id = $2 ORDER BY p.created_at DESC LIMIT 1`
	p, err := s.one(ctx, where, slug, userID)
	if err != nil {
		return Purchase{}, err
	}
	waiting := p.Status == "pending" || (p.Status == "active" && p.InvoiceURL != "")
	if waiting && p.ref != "" && (!p.syncedAt.Valid || time.Since(p.syncedAt.Time) > 4*time.Second) {
		if err := s.sync(ctx, p); err != nil {
			slog.WarnContext(ctx, "payments: sync", "purchase", p.ID, "err", err)
			return p, nil
		}
		return s.one(ctx, where, slug, userID)
	}
	return p, nil
}

// Buy opens a charge for the course, or returns the one already open.
func (s *Service) Buy(ctx context.Context, userID, email, slug string, payer Payer) (Purchase, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Purchase{}, fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after commit

	// One purchase of this person at a time: a second click waits here and
	// then finds the first one's charge.
	if _, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock(hashtextextended('purchase ' || $1, 0))`, userID); err != nil {
		return Purchase{}, fmt.Errorf("lock purchase: %w", err)
	}

	var courseID, title, billing, today string
	var price sql.NullInt64
	var open bool
	err = tx.QueryRowContext(ctx, `
		SELECT id, title, billing, price_cents, has_course_access($2, id),
		       to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD')
		  FROM courses WHERE slug = $1 AND published`, slug, email).
		Scan(&courseID, &title, &billing, &price, &open, &today)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return Purchase{}, ErrNotFound
	case err != nil:
		return Purchase{}, fmt.Errorf("query course: %w", err)
	case open:
		return Purchase{}, ErrHasIt
	case !price.Valid:
		return Purchase{}, ErrNotSold
	}

	var p Purchase
	const byCourse = `SELECT ` + purchaseColumns + ` FROM purchases p WHERE p.course_id = $1 AND p.user_id = $2 AND p.status <> 'canceled'`
	err = tx.QueryRowContext(ctx, byCourse, courseID, userID).Scan(dest(&p)...)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return Purchase{}, fmt.Errorf("query open purchase: %w", err)
	}
	found := err == nil
	// The price changed since a charge nobody paid: open another.
	if found && p.Status == "pending" && (p.PriceCents != int(price.Int64) || p.Billing != billing) {
		if p.ref != "" {
			if err := s.provider.Cancel(ctx, p.Billing, p.ref); err != nil {
				return Purchase{}, fmt.Errorf("cancel outdated charge: %w", err)
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE purchases SET status = 'canceled', invoice_url = '', invoice_due = NULL WHERE id = $1`, p.ID); err != nil {
			return Purchase{}, fmt.Errorf("cancel outdated purchase: %w", err)
		}
		found = false
	}
	if !found {
		// Outside the transaction: if anything fails from here on, the next
		// attempt finds this row and, by its id, what was created over there.
		if err := tx.Commit(); err != nil {
			return Purchase{}, fmt.Errorf("commit: %w", err)
		}
		if _, err := s.db.ExecContext(ctx, `INSERT INTO purchases (course_id, user_id, billing, price_cents)
			VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, courseID, userID, billing, price.Int64); err != nil {
			return Purchase{}, fmt.Errorf("insert purchase: %w", err)
		}
		return s.Buy(ctx, userID, email, slug, payer)
	}

	if p.ref == "" {
		p.ref, err = s.provider.Create(ctx, Order{ID: p.ID, Email: email, Title: title,
			Billing: p.Billing, PriceCents: p.PriceCents, Today: today}, payer)
		if err != nil {
			return Purchase{}, fmt.Errorf("create charge: %w", err)
		}
		if _, err := tx.ExecContext(ctx, `UPDATE purchases SET provider_ref = $2 WHERE id = $1`, p.ID, p.ref); err != nil {
			return Purchase{}, fmt.Errorf("save charge: %w", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return Purchase{}, fmt.Errorf("commit: %w", err)
	}
	if err := s.sync(ctx, p); err != nil {
		return Purchase{}, err
	}
	return s.one(ctx, `p.id = $1`, p.ID)
}

// sync asks the provider about a purchase and applies the answer. Safe to
// run any number of times, from anywhere.
func (s *Service) sync(ctx context.Context, p Purchase) error {
	charges, err := s.provider.Charges(ctx, p.Billing, p.ref)
	if err != nil {
		return fmt.Errorf("ask charges: %w", err)
	}
	now := Assess(p.Billing, charges)

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after commit

	var wasPaid bool
	var wasUntil sql.NullString
	var courseID, email, status string
	if err := tx.QueryRowContext(ctx, `
		SELECT p.paid, to_char(p.paid_until, 'YYYY-MM-DD'), p.course_id, lower(u.email), p.status
		  FROM purchases p JOIN users u ON u.id = p.user_id WHERE p.id = $1 FOR UPDATE OF p`, p.ID).
		Scan(&wasPaid, &wasUntil, &courseID, &email, &status); err != nil {
		return fmt.Errorf("lock purchase: %w", err)
	}
	if status == "canceled" {
		now.InvoiceURL, now.InvoiceDue = "", nil
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE purchases SET paid = $2, paid_until = $3::date, invoice_url = $4, invoice_due = $5::date, synced_at = now(),
		       status = CASE WHEN status = 'pending' AND $2 THEN 'active' ELSE status END
		 WHERE id = $1`, p.ID, now.Paid, now.Until, now.InvoiceURL, now.InvoiceDue); err != nil {
		return fmt.Errorf("update purchase: %w", err)
	}

	until := ""
	if now.Until != nil {
		until = *now.Until
	}
	// Only a change touches the class, so what the teacher adjusts by hand
	// lasts until the next payment.
	if now.Paid != wasPaid || until != wasUntil.String {
		if now.Paid {
			err = grant(ctx, tx, courseID, email, now.Until)
		} else {
			err = revoke(ctx, tx, courseID, email)
		}
		if err != nil {
			return err
		}
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit sync: %w", err)
	}
	return nil
}

func grant(ctx context.Context, tx *sql.Tx, courseID, email string, until *string) error {
	var classID string
	if err := tx.QueryRowContext(ctx, `
		INSERT INTO classes (name, buyers_of) SELECT 'Compradores: ' || title, id FROM courses WHERE id = $1
		ON CONFLICT (buyers_of) DO UPDATE SET buyers_of = EXCLUDED.buyers_of RETURNING id`, courseID).Scan(&classID); err != nil {
		return fmt.Errorf("find buyers class: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO class_courses (class_id, course_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, classID, courseID); err != nil {
		return fmt.Errorf("link buyers class: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO class_members (class_id, email, expires_on) VALUES ($1, $2, $3::date)
		ON CONFLICT (class_id, email) DO UPDATE SET expires_on = EXCLUDED.expires_on`, classID, email, until); err != nil {
		return fmt.Errorf("add buyer: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM course_requests r USING users u
		WHERE u.id = r.user_id AND r.course_id = $1 AND lower(u.email) = $2`, courseID, email); err != nil {
		return fmt.Errorf("clear request: %w", err)
	}
	return nil
}

// revoke ends the membership a payment gave, after a refund or chargeback.
func revoke(ctx context.Context, tx *sql.Tx, courseID, email string) error {
	_, err := tx.ExecContext(ctx, `
		UPDATE class_members m SET expires_on = (now() AT TIME ZONE 'America/Sao_Paulo')::date - 1
		  FROM classes k WHERE k.id = m.class_id AND k.buyers_of = $1 AND m.email = $2
		   -- Unless another purchase of the same course is paid.
		   AND NOT EXISTS (SELECT 1 FROM purchases p JOIN users u ON u.id = p.user_id
		                    WHERE p.course_id = $1 AND lower(u.email) = $2 AND p.paid AND membership_active(p.paid_until))`, courseID, email)
	if err != nil {
		return fmt.Errorf("end access: %w", err)
	}
	return nil
}

// Cancel stops the user's monthly charges. Access stays until paid_until.
func (s *Service) Cancel(ctx context.Context, userID, slug string) error {
	p, err := s.one(ctx, `c.slug = $1 AND p.user_id = $2 AND p.status <> 'canceled' AND p.billing = 'monthly'`, slug, userID)
	if err != nil {
		return err
	}
	return s.cancel(ctx, p)
}

func (s *Service) cancel(ctx context.Context, p Purchase) error {
	if p.ref != "" {
		if err := s.provider.Cancel(ctx, p.Billing, p.ref); err != nil {
			return fmt.Errorf("cancel charge: %w", err)
		}
	}
	if _, err := s.db.ExecContext(ctx,
		`UPDATE purchases SET status = 'canceled', invoice_url = '', invoice_due = NULL WHERE id = $1`, p.ID); err != nil {
		return fmt.Errorf("cancel purchase: %w", err)
	}
	return nil
}

// Notified looks again at the purchase a webhook mentions. What the webhook
// says about it is ignored.
func (s *Service) Notified(ctx context.Context, externalReference string) error {
	p, err := s.one(ctx, `p.id::text = $1 AND p.provider_ref IS NOT NULL`, externalReference)
	if errors.Is(err, ErrNotFound) {
		return nil // a charge that isn't ours, or not saved yet: the rounds get it
	}
	if err != nil {
		return err
	}
	return s.sync(ctx, p)
}

// Run looks at every open purchase, now and then: the ones waiting for the
// first payment every few minutes, the others a few times a day. It's what
// guarantees access follows payment even if no webhook arrives.
func (s *Service) Run(ctx context.Context, every time.Duration) {
	ticker := time.NewTicker(every)
	defer ticker.Stop()
	for {
		if err := s.round(ctx, time.Now()); err != nil {
			slog.ErrorContext(ctx, "payments: round", "err", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (s *Service) round(ctx context.Context, now time.Time) error {
	rows, err := s.db.QueryContext(ctx, `SELECT `+purchaseColumns+` FROM purchases p
		 WHERE p.status = 'pending' OR (p.status = 'active' AND p.synced_at < now() - interval '6 hours')
		 ORDER BY p.synced_at NULLS FIRST LIMIT 200`)
	if err != nil {
		return fmt.Errorf("query open purchases: %w", err)
	}
	defer rows.Close()
	var due []Purchase
	for rows.Next() {
		var p Purchase
		if err := rows.Scan(dest(&p)...); err != nil {
			return fmt.Errorf("scan purchase: %w", err)
		}
		due = append(due, p)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("read open purchases: %w", err)
	}

	for _, p := range due {
		if p.ref != "" {
			// Before giving up on it: it may have just been paid.
			if err := s.sync(ctx, p); err != nil {
				slog.WarnContext(ctx, "payments: sync", "purchase", p.ID, "err", err)
				continue
			}
			if p, err = s.one(ctx, `p.id = $1`, p.ID); err != nil {
				return err
			}
		}
		if !abandoned(p, now) {
			continue
		}
		if err := s.cancel(ctx, p); err != nil {
			slog.WarnContext(ctx, "payments: cancel abandoned", "purchase", p.ID, "err", err)
			continue
		}
		slog.InfoContext(ctx, "payments: abandoned purchase cancelled", "purchase", p.ID)
	}
	return nil
}

func abandoned(p Purchase, now time.Time) bool {
	if p.Status == "pending" {
		return now.Sub(p.createdAt) > abandonedAfter
	}
	if p.PaidUntil == nil {
		return false
	}
	until, err := time.Parse(time.DateOnly, *p.PaidUntil)
	return err == nil && now.Sub(until) > lapsedAfter
}

// Sale is one purchase, for the teacher.
type Sale struct {
	Purchase
	CourseTitle string `json:"course_title"`
	Email       string `json:"email"`
	CreatedAt   string `json:"created_at"`
}

func (s *Service) Sales(ctx context.Context) ([]Sale, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT `+purchaseColumns+`, c.title, u.email
		  FROM purchases p JOIN courses c ON c.id = p.course_id JOIN users u ON u.id = p.user_id
		 WHERE p.paid OR p.status <> 'canceled' ORDER BY p.created_at DESC LIMIT 500`)
	if err != nil {
		return nil, fmt.Errorf("query sales: %w", err)
	}
	defer rows.Close()
	out := []Sale{}
	for rows.Next() {
		var x Sale
		if err := rows.Scan(append(dest(&x.Purchase), &x.CourseTitle, &x.Email)...); err != nil {
			return nil, fmt.Errorf("scan sale: %w", err)
		}
		x.CreatedAt = x.createdAt.UTC().Format(time.RFC3339)
		out = append(out, x)
	}
	return out, rows.Err()
}
