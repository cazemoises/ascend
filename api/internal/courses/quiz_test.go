package courses

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"
)

func TestQuizCheck(t *testing.T) {
	order := Question{Key: "o", Type: QuizOrder, Why: "porque", Hint: "Pense no preço.", Answer: []string{"a", "b", "c"},
		Pieces: []Piece{{Key: "c"}, {Key: "a"}, {Key: "b"}}}
	choice := Question{Key: "e", Type: QuizChoice, Why: "isso", Answer: []string{"x"}, Pieces: []Piece{{Key: "x"}, {Key: "y", Why: "esse não"}}}
	for _, c := range []struct {
		q       Question
		answer  string
		correct bool
		text    string
	}{
		{order, "a b c", true, "porque"},
		{order, "c a b", false, "A primeira ainda não é essa. Pense no preço."},
		{order, "a c b", false, "A primeira está certa. Olhe da segunda em diante. Pense no preço."},
		{choice, "x", true, "isso"},
		{choice, "y", false, "esse não"},
	} {
		v, err := c.q.Check(strings.Fields(c.answer))
		if err != nil || v.Correct != c.correct || v.Text != c.text {
			t.Errorf("%s %q = %+v, %v", c.q.Key, c.answer, v, err)
		}
	}
	for _, bad := range []string{"", "a", "a b", "a a b", "a b z", "a b c c"} {
		if _, err := order.Check(strings.Fields(bad)); !errors.Is(err, ErrUnknownAnswer) {
			t.Errorf("order %q: err = %v", bad, err)
		}
	}
}

func TestQuizHidesTheAnswer(t *testing.T) {
	q := Question{Key: "e", Type: QuizChoice, Why: "SEGREDO", Hint: "SEGREDO", Answer: []string{"x"}, Pieces: []Piece{{Key: "x"}, {Key: "y", Why: "SEGREDO"}}}
	b, _ := json.Marshal(QuizState{Question: q.Hidden(false)})
	if strings.Contains(string(b), "SEGREDO") || strings.Contains(string(b), `["x"]`) {
		t.Errorf("answer key sent to the student: %s", b)
	}
	if h := q.Hidden(true); h.Why == "" || len(h.Answer) != 1 {
		t.Errorf("solved question without its answer: %+v", h)
	}
	if q.Pieces[1].Why == "" {
		t.Error("hiding changed the original")
	}
}
