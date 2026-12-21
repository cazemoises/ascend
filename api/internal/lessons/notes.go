package lessons

import (
	"context"
	"io"
	"regexp"
	"strings"
	"sync"
)

// notesSummary is what we read out of a Gemini "Anotações do Gemini" doc:
// the one-line summary and the topic headings that follow it.
type notesSummary struct {
	Summary string
	Topics  []string
}

var (
	summaryHeadings = map[string]bool{"resumo": true, "summary": true}
	// Sections after the topics; parsing stops at the first of these.
	endHeadings = map[string]bool{
		"próximas etapas": true, "próximas etapas sugeridas": true,
		"next steps": true, "suggested next steps": true,
		"detalhes": true, "details": true,
		"decisões": true, "decisions": true,
	}
	// Gemini writes a stub instead of a summary when it couldn't follow the
	// meeting (silence, unsupported language); such notes carry nothing.
	noSummaryMarkers = []string{
		"não foi gerado", "central de ajuda", "wasn't generated", "was not generated",
		"wasn't produced", "help center",
	}
	timestampLine = regexp.MustCompile(`^\d{1,2}:\d{2}(:\d{2})?$|\d{4}$`)
)

// maxTopics bounds what a card shows; Gemini usually writes three or four.
const maxTopics = 6

// parseNotes reads a Gemini notes doc exported as text/plain. Its layout is:
//
//	Resumo
//	<one-sentence summary>
//	<topic heading>
//	<paragraph>
//	...
//	Próximas etapas
//
// Anything that doesn't follow it yields an empty summary.
func parseNotes(text string) notesSummary {
	var lines []string
	for _, l := range strings.Split(strings.TrimPrefix(text, "\ufeff"), "\n") {
		if l = strings.TrimSpace(l); l != "" {
			lines = append(lines, l)
		}
	}

	start := -1
	for i, l := range lines {
		if summaryHeadings[strings.ToLower(l)] {
			start = i + 1
			break
		}
	}
	if start < 0 || start >= len(lines) {
		return notesSummary{}
	}

	summary := lines[start]
	lower := strings.ToLower(summary)
	for _, m := range noSummaryMarkers {
		if strings.Contains(lower, m) {
			return notesSummary{}
		}
	}
	out := notesSummary{Summary: summary}
	// Topics come as heading/paragraph pairs: a short line without final
	// punctuation, followed by its paragraph.
	for i := start + 1; i+1 < len(lines) && len(out.Topics) < maxTopics; i++ {
		l := lines[i]
		if endHeadings[strings.ToLower(l)] {
			break
		}
		if isHeading(l) {
			out.Topics = append(out.Topics, l)
			i++ // skip its paragraph
		}
	}
	return out
}

// isHeading accepts short multi-word lines that aren't sentences, and
// rejects transcript noise: timestamps, dates, "Name: speech" lines.
func isHeading(l string) bool {
	if len([]rune(l)) > 90 || len(strings.Fields(l)) < 2 {
		return false
	}
	if strings.Contains(l, ": ") || strings.HasPrefix(l, "[") || timestampLine.MatchString(l) {
		return false
	}
	last := l[len(l)-1]
	return last != '.' && last != ':' && last != '!' && last != '?'
}

// notesCache keeps parsed summaries per doc id. Gemini writes the notes
// once, right after the meeting, so a summary never needs refetching.
type notesCache struct {
	mu   sync.Mutex
	byID map[string]notesSummary
}

// summarize fills in summaries for lessons with notes, fetching unseen docs
// a few at a time. A doc that fails to export is just left without one.
func (c *notesCache) summarize(ctx context.Context, src Source, lessons []Lesson) {
	c.mu.Lock()
	if c.byID == nil {
		c.byID = make(map[string]notesSummary)
	}
	var missing []string
	for _, l := range lessons {
		if _, ok := c.byID[l.NotesID]; l.NotesID != "" && !ok {
			missing = append(missing, l.NotesID)
		}
	}
	c.mu.Unlock()

	sem := make(chan struct{}, 4)
	var wg sync.WaitGroup
	for _, id := range missing {
		wg.Add(1)
		sem <- struct{}{}
		go func(id string) {
			defer wg.Done()
			defer func() { <-sem }()
			rc, err := src.ExportText(ctx, id)
			if err != nil {
				return
			}
			defer rc.Close()
			body, err := io.ReadAll(io.LimitReader(rc, 1<<20))
			if err != nil {
				return
			}
			s := parseNotes(string(body))
			c.mu.Lock()
			c.byID[id] = s
			c.mu.Unlock()
		}(id)
	}
	wg.Wait()

	c.mu.Lock()
	defer c.mu.Unlock()
	for i := range lessons {
		l := &lessons[i]
		s, ok := c.byID[l.NotesID]
		if !ok || l.NotesID == "" {
			continue
		}
		l.Summary, l.Topics = s.Summary, s.Topics
		// A meeting someone named keeps its name; untitled ones (most Meet
		// recordings) take the first topic Gemini identified.
		if l.Title == untitledLesson && len(s.Topics) > 0 {
			l.Title = s.Topics[0]
		}
	}
}
