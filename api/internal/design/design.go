// Package design holds the pure rules of the design journey (DDD/POO): checking
// how a student classified the concepts of a case, where they put each piece
// and how they keep each rule, always against the case's answer key. No
// database or HTTP here.
package design

import (
	"errors"
	"fmt"
	"slices"
)

// Concept kinds a student can give a [[key|texto]] span of the case story.
var ConceptKinds = []string{"entidade", "objeto_de_valor", "atributo", "regra", "acao", "fora"}

// Concept is one classifiable span of a case and the kinds accepted for it.
type Concept struct {
	Key    string   `json:"key"`
	Accept []string `json:"accept"`
	Why    string   `json:"why"`
}

// Rule is a business rule the model must keep.
type Rule struct {
	Key  string `json:"key"`
	Text string `json:"text"`
}

// ValidateMarks rejects marks for concepts the case doesn't have or kinds
// that don't exist. Leaving concepts unmarked is fine.
func ValidateMarks(concepts []Concept, marks map[string]string) error {
	known := make(map[string]bool, len(concepts))
	for _, c := range concepts {
		known[c.Key] = true
	}
	for key, kind := range marks {
		if !known[key] {
			return fmt.Errorf("conceito desconhecido: %s", key)
		}
		if !slices.Contains(ConceptKinds, kind) {
			return fmt.Errorf("tipo desconhecido: %s", kind)
		}
	}
	return nil
}

// MarkFeedback says whether one concept was classified acceptably.
type MarkFeedback struct {
	Key     string   `json:"key"`
	Chosen  string   `json:"chosen"`
	Accept  []string `json:"accept"`
	Correct bool     `json:"correct"`
	Why     string   `json:"why"`
}

// MarkResult is the feedback for a whole classification.
type MarkResult struct {
	Correct int            `json:"correct"`
	Total   int            `json:"total"`
	Items   []MarkFeedback `json:"items"`
}

// CheckMarks compares a student's classification with the accepted kinds,
// in the order the concepts appear in the case. Only classified concepts
// get feedback: revealing the answer for one the student skipped would
// spoil it.
func CheckMarks(concepts []Concept, marks map[string]string) MarkResult {
	res := MarkResult{Total: len(concepts), Items: make([]MarkFeedback, 0, len(marks))}
	for _, c := range concepts {
		chosen := marks[c.Key]
		if chosen == "" {
			continue
		}
		ok := slices.Contains(c.Accept, chosen)
		if ok {
			res.Correct++
		}
		res.Items = append(res.Items, MarkFeedback{Key: c.Key, Chosen: chosen, Accept: c.Accept, Correct: ok, Why: c.Why})
	}
	return res
}

// Steps that are answered one question at a time.
const (
	StepBuild = "montar"   // put each piece in its class
	StepGuard = "proteger" // pick the code that keeps each rule
)

// OutOfModel is the "class" of pieces that belong nowhere in the model.
const OutOfModel = "fora"

// ClassBox is one class of the case's answer key.
type ClassBox struct {
	Key   string `json:"key"`
	Name  string `json:"name"`
	Kind  string `json:"kind"`
	About string `json:"about"`
}

// Piece is a datum or an action that belongs to exactly one class.
type Piece struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Part  string `json:"part"` // dado | acao
	Class string `json:"class"`
	Why   string `json:"why"`
	Hint  string `json:"hint"`
}

// Option is one way to keep a rule, with why it works or fails.
type Option struct {
	Key  string `json:"key"`
	Text string `json:"text"`
	Code string `json:"code"`
	Why  string `json:"why"`
}

// Decision asks how to keep one business rule.
type Decision struct {
	Rule     string   `json:"rule"`
	Question string   `json:"question"`
	Answer   string   `json:"answer"`
	Options  []Option `json:"options"`
}

// Exercise is the answer key of the build and guard steps.
type Exercise struct {
	Classes   []ClassBox `json:"classes"`
	Pieces    []Piece    `json:"pieces"`
	Decisions []Decision `json:"decisions"`
	CodeNote  string     `json:"code_note"`
}

// Verdict is the answer to one try: the why when right, a hint when wrong.
type Verdict struct {
	Correct bool   `json:"correct"`
	Text    string `json:"text"`
}

// ErrUnknownAnswer means the step, item or choice isn't part of the case.
var ErrUnknownAnswer = errors.New("resposta desconhecida para este caso")

// Check compares one choice with the answer key.
func (e Exercise) Check(step, item, choice string) (Verdict, error) {
	switch step {
	case StepBuild:
		return e.checkPiece(item, choice)
	case StepGuard:
		return e.checkDecision(item, choice)
	}
	return Verdict{}, ErrUnknownAnswer
}

func (e Exercise) checkPiece(item, choice string) (Verdict, error) {
	known := choice == OutOfModel || slices.ContainsFunc(e.Classes, func(c ClassBox) bool { return c.Key == choice })
	i := slices.IndexFunc(e.Pieces, func(p Piece) bool { return p.Key == item })
	if !known || i < 0 {
		return Verdict{}, ErrUnknownAnswer
	}
	if p := e.Pieces[i]; p.Class != choice {
		return Verdict{Text: p.Hint}, nil
	}
	return Verdict{Correct: true, Text: e.Pieces[i].Why}, nil
}

func (e Exercise) checkDecision(item, choice string) (Verdict, error) {
	i := slices.IndexFunc(e.Decisions, func(d Decision) bool { return d.Rule == item })
	if i < 0 {
		return Verdict{}, ErrUnknownAnswer
	}
	d := e.Decisions[i]
	why, ok := d.whyOf(choice)
	if !ok {
		return Verdict{}, ErrUnknownAnswer
	}
	return Verdict{Correct: choice == d.Answer, Text: why}, nil
}

func (d Decision) whyOf(choice string) (string, bool) {
	for _, o := range d.Options {
		if o.Key == choice {
			return o.Why, true
		}
	}
	return "", false
}

// Answer is where a student stands on one item.
type Answer struct {
	Solved bool
	Misses int
}

// PublicPiece is a piece as the student may see it: the class and the why
// only once they got it right.
type PublicPiece struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Part   string `json:"part"`
	Class  string `json:"class,omitempty"`
	Why    string `json:"why,omitempty"`
	Misses int    `json:"misses"`
}

type PublicOption struct {
	Key  string `json:"key"`
	Text string `json:"text"`
	Code string `json:"code,omitempty"`
}

type PublicDecision struct {
	Rule     string         `json:"rule"`
	Question string         `json:"question"`
	Options  []PublicOption `json:"options"`
	Answer   string         `json:"answer,omitempty"`
	Why      string         `json:"why,omitempty"`
	Misses   int            `json:"misses"`
}

type PublicExercise struct {
	Classes   []ClassBox       `json:"classes"`
	Pieces    []PublicPiece    `json:"pieces"`
	Decisions []PublicDecision `json:"decisions"`
	CodeNote  string           `json:"code_note"`
}

// Public hides from the exercise every answer the student hasn't found yet.
// answers is keyed by step, then item.
func (e Exercise) Public(answers map[string]map[string]Answer) PublicExercise {
	out := PublicExercise{
		Classes:   append([]ClassBox{}, e.Classes...),
		Pieces:    make([]PublicPiece, 0, len(e.Pieces)),
		Decisions: make([]PublicDecision, 0, len(e.Decisions)),
		CodeNote:  e.CodeNote,
	}
	for _, p := range e.Pieces {
		a := answers[StepBuild][p.Key]
		pub := PublicPiece{Key: p.Key, Label: p.Label, Part: p.Part, Misses: a.Misses}
		if a.Solved {
			pub.Class, pub.Why = p.Class, p.Why
		}
		out.Pieces = append(out.Pieces, pub)
	}
	for _, d := range e.Decisions {
		a := answers[StepGuard][d.Rule]
		pub := PublicDecision{Rule: d.Rule, Question: d.Question, Misses: a.Misses, Options: make([]PublicOption, 0, len(d.Options))}
		for _, o := range d.Options {
			pub.Options = append(pub.Options, PublicOption{Key: o.Key, Text: o.Text, Code: o.Code})
		}
		if a.Solved {
			pub.Answer = d.Answer
			pub.Why, _ = d.whyOf(d.Answer)
		}
		out.Decisions = append(out.Decisions, pub)
	}
	return out
}
