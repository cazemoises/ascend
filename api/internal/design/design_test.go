package design

import (
	"encoding/json"
	"strings"
	"testing"
)

var caseConcepts = []Concept{
	{Key: "conta", Accept: []string{"entidade"}, Why: "tem identidade"},
	{Key: "dinheiro", Accept: []string{"objeto_de_valor"}, Why: "vale pelo valor"},
	{Key: "item", Accept: []string{"objeto_de_valor", "entidade"}, Why: "os dois servem"},
	{Key: "agencia", Accept: []string{"fora"}, Why: "não participa"},
}

var caseRules = []Rule{{Key: "r1", Text: "O saldo nunca fica negativo."}, {Key: "r2", Text: "Valor maior que zero."}}

func TestValidateMarks(t *testing.T) {
	tests := []struct {
		name    string
		marks   map[string]string
		wantErr string
	}{
		{"partial marks are fine", map[string]string{"conta": "entidade"}, ""},
		{"unknown concept", map[string]string{"banco": "entidade"}, "banco"},
		{"unknown kind", map[string]string{"conta": "tabela"}, "tabela"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := ValidateMarks(caseConcepts, tt.marks)
			if tt.wantErr == "" && err != nil {
				t.Fatalf("unexpected error %v", err)
			}
			if tt.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tt.wantErr)) {
				t.Fatalf("err = %v, want mention of %q", err, tt.wantErr)
			}
		})
	}
}

func TestCheckMarks(t *testing.T) {
	got := CheckMarks(caseConcepts, map[string]string{
		"conta":    "entidade",
		"dinheiro": "atributo",
		"item":     "entidade",
	})
	if got.Correct != 2 || got.Total != 4 {
		t.Fatalf("score = %d/%d, want 2/4", got.Correct, got.Total)
	}
	byKey := map[string]MarkFeedback{}
	for _, f := range got.Items {
		byKey[f.Key] = f
	}
	if !byKey["conta"].Correct || byKey["dinheiro"].Correct || !byKey["item"].Correct {
		t.Errorf("feedback = %+v", got.Items)
	}
	if _, revealed := byKey["agencia"]; revealed {
		t.Error("an unmarked concept must not have its answer revealed")
	}
	if byKey["dinheiro"].Why != "vale pelo valor" {
		t.Errorf("why missing for a marked concept: %+v", got.Items)
	}
}

func goodModel() Model {
	return Model{
		Classes: []Class{
			{ID: "c1", Name: "Conta", Kind: KindEntity,
				Attributes: []Attribute{{Name: "numero", Private: true, Identity: true}, {Name: "saldo", Type: "Dinheiro", Private: true}},
				Methods:    []Method{{Name: "sacar"}, {Name: "depositar"}},
				Invariants: []string{"saldo >= 0"},
				Relations:  []Relation{{To: "c2", Kind: "composicao"}}},
			{ID: "c2", Name: "Dinheiro", Kind: KindValueObject, Immutable: true,
				Attributes: []Attribute{{Name: "centavos", Private: true}}},
		},
		RuleLinks: map[string]RuleLink{
			"r1": {Class: "c1", Member: "saldo >= 0"},
			"r2": {Class: "c1", Member: "depositar"},
		},
	}
}

func checklistByKey(items []CheckItem) map[string]CheckItem {
	m := map[string]CheckItem{}
	for _, it := range items {
		m[it.Key] = it
	}
	return m
}

func TestChecklist_GoodModelPassesEverything(t *testing.T) {
	for _, it := range Checklist(goodModel(), caseRules, caseConcepts) {
		if !it.OK {
			t.Errorf("%s failed: %s", it.Key, it.Detail)
		}
	}
}

func TestChecklist_FlagsEachProblem(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(*Model)
		key    string
		detail string
	}{
		{"rule not placed anywhere", func(m *Model) { delete(m.RuleLinks, "r2") }, "regras", "Valor maior que zero."},
		{"rule linked to a member that does not exist", func(m *Model) { m.RuleLinks["r2"] = RuleLink{Class: "c1", Member: "voar"} }, "regras", "Valor maior que zero."},
		{"entity without identity", func(m *Model) { m.Classes[0].Attributes[0].Identity = false }, "identidade", "Conta"},
		{"public entity state", func(m *Model) { m.Classes[0].Attributes[1].Private = false }, "estado_protegido", "Conta.saldo"},
		{"anemic entity", func(m *Model) { m.Classes[0].Methods = nil; delete(m.RuleLinks, "r2") }, "comportamento", "Conta"},
		{"mutable value object", func(m *Model) { m.Classes[1].Immutable = false }, "valor_imutavel", "Dinheiro"},
		{"value object with identity", func(m *Model) { m.Classes[1].Attributes[0].Identity = true }, "valor_imutavel", "Dinheiro"},
		{"no value object although the case has one", func(m *Model) { m.Classes = m.Classes[:1]; m.Classes[0].Relations = nil }, "valor_imutavel", "objeto de valor"},
		{"relation to missing class", func(m *Model) { m.Classes[0].Relations[0].To = "c9" }, "relacoes", "Conta"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			m := goodModel()
			tt.mutate(&m)
			it := checklistByKey(Checklist(m, caseRules, caseConcepts))[tt.key]
			if it.OK {
				t.Fatalf("%s passed, want failure", tt.key)
			}
			if !strings.Contains(it.Detail, tt.detail) {
				t.Errorf("detail %q does not mention %q", it.Detail, tt.detail)
			}
		})
	}
}

func TestDecodeModel_Limits(t *testing.T) {
	ok, _ := json.Marshal(goodModel())
	if _, err := DecodeModel(ok); err != nil {
		t.Fatalf("good model rejected: %v", err)
	}
	tests := []struct {
		name string
		raw  string
	}{
		{"not json", `{`},
		{"unknown class kind", `{"classes":[{"id":"a","name":"X","kind":"tabela"}]}`},
		{"empty class name", `{"classes":[{"id":"a","name":" ","kind":"entidade"}]}`},
		{"duplicate class id", `{"classes":[{"id":"a","name":"X","kind":"entidade"},{"id":"a","name":"Y","kind":"entidade"}]}`},
		{"unknown relation kind", `{"classes":[{"id":"a","name":"X","kind":"entidade","relations":[{"to":"a","kind":"heranca"}]}]}`},
		{"name too long", `{"classes":[{"id":"a","name":"` + strings.Repeat("x", 81) + `","kind":"entidade"}]}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if _, err := DecodeModel([]byte(tt.raw)); err == nil {
				t.Fatal("want error")
			}
		})
	}
}
