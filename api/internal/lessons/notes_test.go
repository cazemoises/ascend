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
			name: "gemini could not summarize the meeting",
			in: "Reunião iniciada às 2026/07/20 16:45 GMT-03:00 - Anotações do Gemini\n\nResumo\n\n" +
				"O resumo desta reunião não foi gerado porque não havia conversas suficientes em um idioma aceito.\n\n" +
				"Acesse a Central de Ajuda para ver informações de solução de problemas\n" +
				"jul. 20, 2026\n00:03:39\nAndré Luís Lessa Junior: Eu eu não\n",
			want: notesSummary{},
		},
		{
			name: "newer layout with decisions section and noise lines",
			in: "Resumo\n\nA reunião analisou código e segurança de banco.\n\n" +
				"Configuração de Câmeras e Código\nAnalisou-se o código.\n\n" +
				"00:12:01\nCazé: vamos lá\n\n" +
				"Operações de Banco de Dados\nDiscutiu-se SQL.\n\n" +
				"Decisões\n\nAlinhada\nUsar Postgres.\n",
			want: notesSummary{
				Summary: "A reunião analisou código e segurança de banco.",
				Topics:  []string{"Configuração de Câmeras e Código", "Operações de Banco de Dados"},
			},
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
