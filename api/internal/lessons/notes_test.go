package lessons

import (
	"reflect"
	"testing"
)

// Shape of a real Gemini "Anotações do Gemini" doc exported as text/plain.
const geminiNotesPT = "\ufeffReunião iniciada às 2026/12/04 20:01 GMT-03:00 - Anotações do Gemini\r\n\r\n" +
	"📝 Observações\r\n\r\ndez. 4, 2026\r\n\r\nReunião em 4 de dez. de 2026 às 20:01 BRT\r\n\r\n" +
	"Registros da reunião Transcrição Gravação\r\n\r\nResumo\r\n\r\n" +
	"Mentoria abordou APIs e regras de negócio, com transição para programação orientada a objetos e domínio.\r\n\r\n" +
	"Documentação e Regras de Negócio\r\n" +
	"Discussão inicial focou em documentação de APIs. Alinhou-se que validações complexas exigem tratamento.\r\n\r\n" +
	"Transição para Orientação a Objetos\r\n" +
	"Apresentou-se a modelagem de contas bancárias.\r\n\r\n" +
	"Conceitos de Domain-Driven Design\r\n" +
	"Introduziram-se conceitos de DDD.\r\n\r\n" +
	"Próximas etapas\r\n[O grupo] Pesquisar Composição: Pesquisar o conceito.\r\n\r\n" +
	"Detalhes\r\n\r\nInício da Reunião: Moises inicia a sessão.\r\n"

const geminiNotesEN = "Meeting started 2026/07/10 19:55 GMT-03:00 - Notes by Gemini\n\nSummary\n\n" +
	"The session covered SQL indexes.\n\n" +
	"B-tree Indexes\nExplained how B-trees work.\n\n" +
	"Suggested next steps\n- Practice EXPLAIN.\n"

func TestParseNotes(t *testing.T) {
	tests := []struct {
		name string
		in   string
		want notesSummary
	}{
		{
			name: "portuguese gemini notes",
			in:   geminiNotesPT,
			want: notesSummary{
				Summary: "Mentoria abordou APIs e regras de negócio, com transição para programação orientada a objetos e domínio.",
				Topics:  []string{"Documentação e Regras de Negócio", "Transição para Orientação a Objetos", "Conceitos de Domain-Driven Design"},
			},
		},
		{
			name: "english gemini notes",
			in:   geminiNotesEN,
			want: notesSummary{Summary: "The session covered SQL indexes.", Topics: []string{"B-tree Indexes"}},
		},
		{
			name: "not a gemini doc",
			in:   "Lista de presença\nAna\nBruno\n",
			want: notesSummary{},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := parseNotes(tt.in)
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("parseNotes() = %#v, want %#v", got, tt.want)
			}
		})
	}
}
