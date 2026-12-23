package payments

import (
	"strings"
	"time"
)

// How a course is charged.
const (
	Monthly = "monthly"
	Once    = "once"
)

const (
	graceDays = 3
	// A purchase never paid, and one that stopped being renewed.
	abandonedAfter = 7 * 24 * time.Hour
	lapsedAfter    = 30 * 24 * time.Hour
)

// Standing is what a purchase's charges amount to.
type Standing struct {
	Paid bool
	// Until is the last day with access; nil when paid and without an end.
	Until *string
	// The oldest charge waiting for payment.
	InvoiceURL string
	InvoiceDue *string
}

// Assess is the one place that turns payments into access: a paid month
// lasts until a month after its due date, plus a few days to pay the next.
func Assess(billing string, charges []Charge) Standing {
	var s Standing
	for _, c := range charges {
		if c.awaiting() && (s.InvoiceDue == nil || c.DueDate < *s.InvoiceDue) {
			due := c.DueDate
			s.InvoiceURL, s.InvoiceDue = c.InvoiceURL, &due
		}
		if c.Deleted || !c.Paid() {
			continue
		}
		s.Paid = true
		if billing != Monthly {
			continue
		}
		due, err := time.Parse(time.DateOnly, c.DueDate)
		if err != nil {
			continue
		}
		until := nextMonth(due).AddDate(0, 0, graceDays).Format(time.DateOnly)
		if s.Until == nil || until > *s.Until {
			s.Until = &until
		}
	}
	return s
}

// nextMonth is the same day a month later, or the month's last day when it
// has no such day (31 January → 28 February, not 3 March).
func nextMonth(d time.Time) time.Time {
	next := d.AddDate(0, 1, 0)
	if next.Day() != d.Day() {
		next = next.AddDate(0, 0, -next.Day())
	}
	return next
}

// CleanCPF returns the CPF's digits, or false when its check digits are wrong.
func CleanCPF(s string) (string, bool) {
	digits := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, s)
	if len(digits) != 11 || strings.Count(digits, digits[:1]) == 11 {
		return "", false
	}
	for n := 9; n < 11; n++ {
		sum := 0
		for i := range n {
			sum += int(digits[i]-'0') * (n + 1 - i)
		}
		if check := sum * 10 % 11 % 10; check != int(digits[n]-'0') {
			return "", false
		}
	}
	return digits, true
}
