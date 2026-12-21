// Package design holds the pure rules of the design journey (DDD/POO): checking
// how a student classified the concepts of a case and the advisory checklist
// for the class model they built. No database or HTTP here.
package design

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sort"
	"strings"
)

// Concept kinds a student can give a [[key|texto]] span of the case story.
var ConceptKinds = []string{"entidade", "objeto_de_valor", "atributo", "regra", "acao", "fora"}

// Concept is one classifiable span of a case and the kinds accepted for it.
type Concept struct {
	Key    string   `json:"key"`
	Accept []string `json:"accept"`
	Why    string   `json:"why"`
}

// Rule is a business rule every model must place in some class.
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

// Class kinds in a model.
const (
	KindEntity      = "entidade"
	KindValueObject = "objeto_de_valor"
	KindService     = "servico"
)

var classKinds = []string{KindEntity, KindValueObject, KindService}
var relationKinds = []string{"composicao", "associacao"}

type Attribute struct {
	Name     string `json:"name"`
	Type     string `json:"type"`
	Private  bool   `json:"private"`
	Identity bool   `json:"identity"`
}

type Method struct {
	Name string `json:"name"`
}

type Relation struct {
	To   string `json:"to"`
	Kind string `json:"kind"`
}

type Class struct {
	ID         string      `json:"id"`
	Name       string      `json:"name"`
	Kind       string      `json:"kind"`
	Immutable  bool        `json:"immutable"`
	Attributes []Attribute `json:"attributes"`
	Methods    []Method    `json:"methods"`
	Invariants []string    `json:"invariants"`
	Relations  []Relation  `json:"relations"`
}

// RuleLink places a case rule in a class member: one of its methods or
// one of its invariants (by text).
type RuleLink struct {
	Class  string `json:"class"`
	Member string `json:"member"`
}

// Model is what a student builds in step 2.
type Model struct {
	Classes   []Class             `json:"classes"`
	RuleLinks map[string]RuleLink `json:"rule_links"`
}

const (
	maxModelBytes = 64 * 1024
	maxClasses    = 20
	maxMembers    = 30
	maxNameLen    = 80
	maxTextLen    = 240
)

var ErrInvalidModel = errors.New("modelo inválido")

func invalid(format string, args ...any) error {
	return fmt.Errorf("%w: %s", ErrInvalidModel, fmt.Sprintf(format, args...))
}

// DecodeModel parses and bounds a model sent by the client. It checks shape
// and size only; whether the design is good is the checklist's job.
func DecodeModel(raw []byte) (Model, error) {
	if len(raw) > maxModelBytes {
		return Model{}, invalid("modelo grande demais")
	}
	var m Model
	if err := json.Unmarshal(raw, &m); err != nil {
		return Model{}, invalid("JSON inválido")
	}
	if len(m.Classes) > maxClasses {
		return Model{}, invalid("no máximo %d classes", maxClasses)
	}
	ids := map[string]bool{}
	for _, c := range m.Classes {
		if strings.TrimSpace(c.ID) == "" || ids[c.ID] {
			return Model{}, invalid("cada classe precisa de um id único")
		}
		ids[c.ID] = true
		if err := checkName(c.Name); err != nil {
			return Model{}, err
		}
		if !slices.Contains(classKinds, c.Kind) {
			return Model{}, invalid("tipo de classe desconhecido: %s", c.Kind)
		}
		if len(c.Attributes) > maxMembers || len(c.Methods) > maxMembers || len(c.Invariants) > maxMembers || len(c.Relations) > maxMembers {
			return Model{}, invalid("no máximo %d itens por lista em %s", maxMembers, c.Name)
		}
		for _, a := range c.Attributes {
			if err := checkName(a.Name); err != nil {
				return Model{}, err
			}
			if len(a.Type) > maxNameLen {
				return Model{}, invalid("tipo grande demais em %s", c.Name)
			}
		}
		for _, me := range c.Methods {
			if err := checkName(me.Name); err != nil {
				return Model{}, err
			}
		}
		for _, inv := range c.Invariants {
			if strings.TrimSpace(inv) == "" || len(inv) > maxTextLen {
				return Model{}, invalid("invariante vazia ou longa demais em %s", c.Name)
			}
		}
		for _, r := range c.Relations {
			if !slices.Contains(relationKinds, r.Kind) {
				return Model{}, invalid("tipo de relação desconhecido: %s", r.Kind)
			}
		}
	}
	if len(m.RuleLinks) > maxMembers {
		return Model{}, invalid("ligações de regra demais")
	}
	for _, l := range m.RuleLinks {
		if len(l.Class) > maxNameLen || len(l.Member) > maxTextLen {
			return Model{}, invalid("ligação de regra inválida")
		}
	}
	return m, nil
}

func checkName(name string) error {
	if strings.TrimSpace(name) == "" {
		return invalid("nome vazio")
	}
	if len([]rune(name)) > maxNameLen {
		return invalid("nome longo demais: %.20s…", name)
	}
	return nil
}

// CheckItem is one line of the advisory checklist.
type CheckItem struct {
	Key    string `json:"key"`
	Title  string `json:"title"`
	OK     bool   `json:"ok"`
	Detail string `json:"detail"`
}

// Checklist reviews a model against the case. Nothing here has a single
// right answer; each item points at a concrete thing to look at again.
func Checklist(m Model, rules []Rule, concepts []Concept) []CheckItem {
	byID := make(map[string]Class, len(m.Classes))
	for _, c := range m.Classes {
		byID[c.ID] = c
	}

	var unplaced []string
	for _, r := range rules {
		link, ok := m.RuleLinks[r.Key]
		cls, found := byID[link.Class]
		if !ok || !found || !hasMember(cls, link.Member) {
			unplaced = append(unplaced, r.Text)
		}
	}

	var noIdentity, publicState, anemic, badValue, badRelation []string
	valueObjects := 0
	for _, c := range m.Classes {
		switch c.Kind {
		case KindEntity:
			identity := false
			for _, a := range c.Attributes {
				identity = identity || a.Identity
				if !a.Private {
					publicState = append(publicState, c.Name+"."+a.Name)
				}
			}
			if !identity {
				noIdentity = append(noIdentity, c.Name)
			}
			if len(c.Methods) == 0 {
				anemic = append(anemic, c.Name)
			}
		case KindValueObject:
			valueObjects++
			identity := false
			for _, a := range c.Attributes {
				identity = identity || a.Identity
			}
			if !c.Immutable || identity {
				badValue = append(badValue, c.Name)
			}
		}
		for _, r := range c.Relations {
			if _, ok := byID[r.To]; !ok || r.To == c.ID {
				badRelation = append(badRelation, c.Name)
			}
		}
	}

	valueDetail := ""
	if len(badValue) > 0 {
		valueDetail = "Mutável ou com identidade:\n" + strings.Join(badValue, "\n")
	} else if valueObjects == 0 && caseHasValueObject(concepts) {
		badValue = append(badValue, "-")
		valueDetail = "O caso tem conceitos que valem pelo valor, mas o modelo não tem nenhum objeto de valor."
	}

	return []CheckItem{
		item("regras", "Toda regra do caso mora em algum método ou invariante", unplaced, "Sem lugar:"),
		item("identidade", "Toda entidade tem um atributo de identidade", noIdentity, "Sem identidade:"),
		item("estado_protegido", "O estado das entidades é privado (só muda por comportamento)", publicState, "Públicos:"),
		item("comportamento", "Toda entidade tem comportamento, não só dados", anemic, "Só dados:"),
		{Key: "valor_imutavel", Title: "Objetos de valor são imutáveis e sem identidade", OK: len(badValue) == 0, Detail: valueDetail},
		item("relacoes", "Relações apontam para outras classes do modelo", dedupe(badRelation), "Relação quebrada em:"),
	}
}

// item builds a checklist line; the detail lists one offender per line.
func item(key, title string, offenders []string, prefix string) CheckItem {
	if len(offenders) == 0 {
		return CheckItem{Key: key, Title: title, OK: true}
	}
	return CheckItem{Key: key, Title: title, Detail: prefix + "\n" + strings.Join(offenders, "\n")}
}

func hasMember(c Class, member string) bool {
	member = strings.TrimSpace(member)
	if member == "" {
		return false
	}
	for _, m := range c.Methods {
		if m.Name == member {
			return true
		}
	}
	return slices.Contains(c.Invariants, member)
}

func caseHasValueObject(concepts []Concept) bool {
	for _, c := range concepts {
		if len(c.Accept) == 1 && c.Accept[0] == KindValueObject {
			return true
		}
	}
	return false
}

func dedupe(s []string) []string {
	sort.Strings(s)
	return slices.Compact(s)
}
