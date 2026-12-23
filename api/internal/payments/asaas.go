package payments

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"
)

const (
	AsaasProduction = "https://api.asaas.com/v3"
	AsaasSandbox    = "https://api-sandbox.asaas.com/v3"
)

// Asaas talks to the payment provider. Amounts are in cents here and in
// reais there; people are identified there by name and CPF, which pass
// through and are never kept.
type Asaas struct {
	base, key string
	http      *http.Client
}

func NewAsaas(base, key string) *Asaas {
	return &Asaas{base: base, key: key, http: &http.Client{Timeout: 15 * time.Second}}
}

// Charge is one payment of a purchase, as the provider sees it now.
type Charge struct {
	Ref        string `json:"id"`
	Status     string `json:"status"`
	DueDate    string `json:"dueDate"`
	InvoiceURL string `json:"invoiceUrl"`
	Deleted    bool   `json:"deleted"`
}

// Paid reports whether the money is there. RECEIVED_IN_CASH is the teacher
// marking by hand, at the provider, a payment made outside it.
func (c Charge) Paid() bool {
	return c.Status == "CONFIRMED" || c.Status == "RECEIVED" || c.Status == "RECEIVED_IN_CASH"
}

func (c Charge) awaiting() bool {
	return !c.Deleted && (c.Status == "PENDING" || c.Status == "OVERDUE")
}

// Order is a purchase to be charged.
type Order struct {
	ID, Email, Title string // ID is ours; it comes back as externalReference
	Billing          string
	PriceCents       int
	Today            string
}

type Payer struct{ Name, CPF string }

// Create registers the payer and the charge (or subscription) and returns
// its reference. If a previous attempt got there and its answer was lost,
// returns that one.
func (a *Asaas) Create(ctx context.Context, o Order, p Payer) (string, error) {
	path := "/payments"
	if o.Billing == Monthly {
		path = "/subscriptions"
	}
	var found struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := a.call(ctx, http.MethodGet, path+"?externalReference="+url.QueryEscape(o.ID), nil, &found); err != nil {
		return "", err
	}
	if len(found.Data) > 0 {
		return found.Data[0].ID, nil
	}

	var customer, created struct {
		ID string `json:"id"`
	}
	if err := a.call(ctx, http.MethodPost, "/customers", map[string]any{
		"name": p.Name, "cpfCnpj": p.CPF, "email": o.Email,
	}, &customer); err != nil {
		return "", err
	}
	body := map[string]any{
		"customer": customer.ID,
		// The payer picks Pix, card or boleto on the provider's page.
		"billingType":       "UNDEFINED",
		"value":             json.Number(fmt.Sprintf("%d.%02d", o.PriceCents/100, o.PriceCents%100)),
		"description":       "Curso " + o.Title,
		"externalReference": o.ID,
	}
	if o.Billing == Monthly {
		body["cycle"], body["nextDueDate"] = "MONTHLY", o.Today
	} else {
		body["dueDate"] = o.Today
	}
	if err := a.call(ctx, http.MethodPost, path, body, &created); err != nil {
		return "", err
	}
	return created.ID, nil
}

// Charges lists every payment of a purchase.
func (a *Asaas) Charges(ctx context.Context, billing, ref string) ([]Charge, error) {
	if billing != Monthly {
		var c Charge
		if err := a.call(ctx, http.MethodGet, "/payments/"+url.PathEscape(ref), nil, &c); err != nil {
			return nil, err
		}
		return []Charge{c}, nil
	}
	var out []Charge
	for {
		var page struct {
			Data    []Charge `json:"data"`
			HasMore bool     `json:"hasMore"`
		}
		path := fmt.Sprintf("/subscriptions/%s/payments?limit=100&offset=%d", url.PathEscape(ref), len(out))
		if err := a.call(ctx, http.MethodGet, path, nil, &page); err != nil {
			return nil, err
		}
		out = append(out, page.Data...)
		if !page.HasMore || len(page.Data) == 0 {
			return out, nil
		}
	}
}

// Cancel stops future charges and drops the unpaid ones. What was paid stays.
func (a *Asaas) Cancel(ctx context.Context, billing, ref string) error {
	path := "/payments/"
	if billing == Monthly {
		path = "/subscriptions/"
	}
	err := a.call(ctx, http.MethodDelete, path+url.PathEscape(ref), nil, nil)
	var refused *Refused
	if errors.As(err, &refused) && refused.Status == http.StatusNotFound {
		return nil // already gone
	}
	return err
}

// Refused is the provider saying no, with the reason it gives.
type Refused struct {
	Status int
	Reason string
}

func (e *Refused) Error() string { return fmt.Sprintf("asaas answered %d: %s", e.Status, e.Reason) }

func (a *Asaas) call(ctx context.Context, method, path string, body, into any) error {
	var payload io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return fmt.Errorf("encode asaas request: %w", err)
		}
		payload = bytes.NewReader(raw)
	}
	req, err := http.NewRequestWithContext(ctx, method, a.base+path, payload)
	if err != nil {
		return fmt.Errorf("build asaas request: %w", err)
	}
	req.Header.Set("access_token", a.key)
	req.Header.Set("User-Agent", "ascend")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := a.http.Do(req)
	if err != nil {
		return fmt.Errorf("asaas %s: %w", method, err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if err != nil {
		return fmt.Errorf("read asaas answer: %w", err)
	}
	if res.StatusCode >= 300 {
		var e struct {
			Errors []struct {
				Description string `json:"description"`
			} `json:"errors"`
		}
		_ = json.Unmarshal(raw, &e)
		refused := &Refused{Status: res.StatusCode}
		if len(e.Errors) > 0 {
			refused.Reason = e.Errors[0].Description
		}
		return refused
	}
	if into == nil {
		return nil
	}
	if err := json.Unmarshal(raw, into); err != nil {
		return fmt.Errorf("decode asaas answer: %w", err)
	}
	return nil
}
