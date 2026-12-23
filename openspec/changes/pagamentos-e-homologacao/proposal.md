## Why

Vender curso pedindo comprovante de Pix não escala nem combina com um curso de programação. E, com gente pagando,
testar em produção deixou de ser aceitável.

## What Changes

- Curso ganha preço, mensal ou único. Quem compra paga na página do Asaas (Pix, cartão ou boleto) e o acesso abre,
  renova e termina sozinho.
- Ambiente de homologação na mesma VM, com banco, fila e juiz próprios, pagamento de mentira e uma massa de teste
  que pode ser zerada.
- Push na main publica em homologação. Produção recebe a mesma imagem, por um clique, só depois de passar lá.
- **BREAKING**: as gravações da mentoria passam a ser só de quem está numa turma que as vê. A migration cria a turma
  "Mentoria" com todos os alunos atuais.

## Capabilities

### New Capabilities
- `payments`: preço, compra, conciliação com o Asaas e cancelamento
- `environments`: homologação, massa de teste e promoção para produção

### Modified Capabilities
- `class-recordings`: gravações exigem turma

## Impact

Migration 39, `api/internal/payments`, tela do curso e de acessos, `scripts/deploy`, `scripts/staging`, workflows.

## Non-goals

Nota fiscal, cupom, parcelamento, troca de plano, e cadastro de aluno sem o Pangolin: quem compra ainda precisa de um
login criado lá.
