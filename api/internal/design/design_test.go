package design

import (
	"errors"
	"strings"
	"testing"
)

var caseConcepts = []Concept{
	{Key: "conta", Accept: []string{"entidade"}, Why: "tem identidade"},
	{Key: "dinheiro", Accept: []string{"objeto_de_valor"}, Why: "vale pelo valor"},
	{Key: "item", Accept: []string{"objeto_de_valor", "entidade"}, Why: "os dois servem"},
	{Key: "agencia", Accept: []string{"fora"}, Why: "não participa"},
}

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

var exercise = Exercise{
	Classes: []ClassBox{{Key: "conta", Name: "Conta"}, {Key: "cliente", Name: "Cliente"}},
	Pieces: []Piece{
		{Key: "saldo", Label: "saldo", Class: "conta", Why: "cada conta tem o seu", Hint: "de quem é?"},
		{Key: "horario", Label: "horário", Class: OutOfModel, Why: "nenhuma regra usa", Hint: "alguma regra usa?"},
	},
	Decisions: []Decision{{Rule: "r1", Question: "Quem impede?", Answer: "dentro", Options: []Option{
		{Key: "tela", Text: "A tela", Why: "só nessa tela"},
		{Key: "dentro", Text: "sacar()", Why: "não há outro caminho"},
	}}},
}

func TestExerciseCheck(t *testing.T) {
	tests := []struct {
		name, step, item, choice string
		want                     Verdict
		wantErr                  bool
	}{
		{"right class", StepBuild, "saldo", "conta", Verdict{true, "cada conta tem o seu"}, false},
		{"wrong class gets the hint, not the answer", StepBuild, "saldo", "cliente", Verdict{false, "de quem é?"}, false},
		{"out of the model", StepBuild, "horario", OutOfModel, Verdict{true, "nenhuma regra usa"}, false},
		{"right option", StepGuard, "r1", "dentro", Verdict{true, "não há outro caminho"}, false},
		{"wrong option explains itself", StepGuard, "r1", "tela", Verdict{false, "só nessa tela"}, false},
		{"unknown class", StepBuild, "saldo", "banco", Verdict{}, true},
		{"unknown piece", StepBuild, "juros", "conta", Verdict{}, true},
		{"unknown option", StepGuard, "r1", "x", Verdict{}, true},
		{"unknown step", "revisar", "r1", "dentro", Verdict{}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := exercise.Check(tt.step, tt.item, tt.choice)
			if errors.Is(err, ErrUnknownAnswer) != tt.wantErr || got != tt.want {
				t.Fatalf("Check = %+v, %v; want %+v, err %v", got, err, tt.want, tt.wantErr)
			}
		})
	}
}

func TestPublicHidesUnsolvedAnswers(t *testing.T) {
	pub := exercise.Public(map[string]map[string]Answer{
		StepBuild: {"saldo": {Solved: true, Misses: 1}, "horario": {Misses: 2}},
		StepGuard: {"r1": {Misses: 1}},
	})
	if p := pub.Pieces[0]; p.Class != "conta" || p.Why == "" || p.Misses != 1 {
		t.Errorf("solved piece = %+v, want its class and why", p)
	}
	if p := pub.Pieces[1]; p.Class != "" || p.Why != "" || p.Misses != 2 {
		t.Errorf("unsolved piece leaks its answer: %+v", p)
	}
	if d := pub.Decisions[0]; d.Answer != "" || d.Why != "" || len(d.Options) != 2 {
		t.Errorf("unsolved decision leaks its answer: %+v", d)
	}
}
