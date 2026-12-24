package courses

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
)

// Question types.
const (
	QuizChoice = "choice" // pick one piece
	QuizOrder  = "order"  // put every piece in its place
)

// ErrUnknownAnswer means the question or a piece isn't part of the lesson.
var ErrUnknownAnswer = errors.New("esta resposta não faz parte da pergunta")

// Piece is one option of a choice, or one step to put in order.
type Piece struct {
	Key  string `json:"key"`
	Text string `json:"text"`
	// Why says what is wrong with picking it (choice only).
	Why string `json:"why,omitempty"`
}

// Question is one question of a lesson, with its answer key.
type Question struct {
	Key    string   `json:"key"`
	Type   string   `json:"type"`
	Prompt string   `json:"prompt"`
	Pieces []Piece  `json:"pieces"`
	Answer []string `json:"answer"`
	Why    string   `json:"why"`
	Hint   string   `json:"hint,omitempty"` // order only
}

// Verdict is the reply to one try: the why when right, a hint when wrong.
type Verdict struct {
	Correct bool   `json:"correct"`
	Text    string `json:"text"`
}

// Hidden is the question as the student sees it: the answer key only comes
// after they get it right.
func (q Question) Hidden(solved bool) Question {
	pieces := make([]Piece, len(q.Pieces))
	for i, p := range q.Pieces {
		pieces[i] = Piece{Key: p.Key, Text: p.Text}
	}
	q.Pieces, q.Hint = pieces, ""
	if !solved {
		q.Answer, q.Why = nil, ""
	}
	return q
}

// Check answers one try.
func (q Question) Check(answer []string) (Verdict, error) {
	picked := make([]Piece, 0, len(answer))
	seen := map[string]bool{}
	for _, key := range answer {
		i := slices.IndexFunc(q.Pieces, func(p Piece) bool { return p.Key == key })
		if i < 0 || seen[key] {
			return Verdict{}, ErrUnknownAnswer
		}
		seen[key] = true
		picked = append(picked, q.Pieces[i])
	}
	if len(picked) != len(q.Answer) {
		return Verdict{}, ErrUnknownAnswer
	}
	if slices.Equal(answer, q.Answer) {
		return Verdict{Correct: true, Text: q.Why}, nil
	}
	if q.Type == QuizChoice {
		return Verdict{Text: picked[0].Why}, nil
	}
	right := 0
	for answer[right] == q.Answer[right] {
		right++
	}
	start := "A primeira ainda não é essa."
	switch right {
	case 0:
	case 1:
		start = "A primeira está certa. Olhe da segunda em diante."
	default:
		start = fmt.Sprintf("As %d primeiras estão certas. Olhe da %dª em diante.", right, right+1)
	}
	if q.Hint != "" {
		start += " " + q.Hint
	}
	return Verdict{Text: start}, nil
}

// QuizState is a question plus how this student is doing.
type QuizState struct {
	Question
	Solved bool `json:"solved"`
}

func (s *Store) quizStates(ctx context.Context, userID string, l *Lesson) error {
	l.Quiz = []QuizState{}
	if len(l.questions) == 0 {
		return nil
	}
	rows, err := s.db.QueryContext(ctx, `
		SELECT question FROM course_quiz_answers WHERE lesson_id = $1 AND user_id = NULLIF($2, '')::uuid AND solved`, l.ID, userID)
	if err != nil {
		return fmt.Errorf("query quiz answers: %w", err)
	}
	defer rows.Close()
	solved := map[string]bool{}
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return fmt.Errorf("scan quiz answer: %w", err)
		}
		solved[key] = true
	}
	for _, q := range l.questions {
		l.Quiz = append(l.Quiz, QuizState{Question: q.Hidden(solved[q.Key]), Solved: solved[q.Key]})
	}
	return rows.Err()
}

// AnswerQuiz checks one try and remembers it. A right answer stays right.
func (s *Store) AnswerQuiz(ctx context.Context, userID string, l Lesson, key string, answer []string) (Verdict, error) {
	i := slices.IndexFunc(l.questions, func(q Question) bool { return q.Key == key })
	if i < 0 {
		return Verdict{}, ErrNotFound
	}
	v, err := l.questions[i].Check(answer)
	if err != nil {
		return Verdict{}, err
	}
	_, err = s.db.ExecContext(ctx, `
		INSERT INTO course_quiz_answers (lesson_id, question, user_id, tries, solved) VALUES ($1, $2, $3, 1, $4)
		ON CONFLICT (lesson_id, question, user_id) DO UPDATE
		   SET tries = course_quiz_answers.tries + (NOT course_quiz_answers.solved)::int,
		       solved = course_quiz_answers.solved OR EXCLUDED.solved, updated_at = now()`, l.ID, key, userID, v.Correct)
	if err != nil {
		return Verdict{}, fmt.Errorf("save quiz answer: %w", err)
	}
	return v, nil
}

func parseQuiz(raw []byte) ([]Question, error) {
	var out []Question
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("decode quiz: %w", err)
	}
	return out, nil
}
