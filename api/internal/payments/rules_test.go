package payments

import (
	"testing"
	"time"
)

func TestAssess(t *testing.T) {
	c := func(status, due string) Charge {
		return Charge{Status: status, DueDate: due, InvoiceURL: "https://pay/" + due}
	}
	tests := []struct {
		name    string
		billing string
		charges []Charge
		paid    bool
		until   string
		invoice string
	}{
		{"nothing paid yet", Monthly, []Charge{c("PENDING", "2027-01-10")}, false, "", "https://pay/2027-01-10"},
		{"one month and three days", Monthly, []Charge{c("CONFIRMED", "2027-01-10")}, true, "2027-02-13", ""},
		{"latest paid month counts, next one is offered", Monthly,
			[]Charge{c("PENDING", "2027-03-10"), c("RECEIVED", "2027-02-10"), c("RECEIVED", "2027-01-10")}, true, "2027-03-13", "https://pay/2027-03-10"},
		{"oldest open charge comes first", Monthly, []Charge{c("PENDING", "2027-03-10"), c("OVERDUE", "2027-02-10")}, false, "", "https://pay/2027-02-10"},
		{"end of January does not spill into March", Monthly, []Charge{c("RECEIVED", "2027-01-31")}, true, "2027-03-03", ""},
		{"refund takes the month back", Monthly, []Charge{c("REFUNDED", "2027-02-10"), c("RECEIVED", "2027-01-10")}, true, "2027-02-13", ""},
		{"chargeback of the only month", Monthly, []Charge{c("CHARGEBACK_REQUESTED", "2027-01-10")}, false, "", ""},
		{"risk analysis is not payment", Monthly, []Charge{c("AWAITING_RISK_ANALYSIS", "2027-01-10")}, false, "", ""},
		{"deleted charge is ignored", Monthly, []Charge{{Status: "PENDING", DueDate: "2027-01-10", InvoiceURL: "x", Deleted: true}}, false, "", ""},
		{"paid once has no end", Once, []Charge{c("RECEIVED", "2027-01-10")}, true, "", ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := Assess(tt.billing, tt.charges)
			until := ""
			if got.Until != nil {
				until = *got.Until
			}
			if got.Paid != tt.paid || until != tt.until || got.InvoiceURL != tt.invoice {
				t.Errorf("Assess = paid %v until %q invoice %q; want %v %q %q", got.Paid, until, got.InvoiceURL, tt.paid, tt.until, tt.invoice)
			}
		})
	}
}

func TestCleanCPF(t *testing.T) {
	for in, want := range map[string]string{
		"529.982.247-25": "52998224725", "11144477735": "11144477735",
		"529.982.247-24": "", "111.111.111-11": "", "123": "", "": "",
	} {
		if got, ok := CleanCPF(in); got != want || ok != (want != "") {
			t.Errorf("CleanCPF(%q) = %q, %v", in, got, ok)
		}
	}
}

func TestAbandoned(t *testing.T) {
	now := time.Date(2027, 3, 1, 12, 0, 0, 0, time.UTC)
	day := func(s string) *string { return &s }
	tests := []struct {
		name string
		p    Purchase
		want bool
	}{
		{"just opened", Purchase{Status: "pending", createdAt: now.AddDate(0, 0, -6)}, false},
		{"a week unpaid", Purchase{Status: "pending", createdAt: now.AddDate(0, 0, -8)}, true},
		{"late but recent", Purchase{Status: "active", PaidUntil: day("2027-02-10")}, false},
		{"stopped renewing", Purchase{Status: "active", PaidUntil: day("2027-01-15")}, true},
		{"paid once", Purchase{Status: "active"}, false},
	}
	for _, tt := range tests {
		if got := abandoned(tt.p, now); got != tt.want {
			t.Errorf("%s: abandoned = %v", tt.name, got)
		}
	}
}
