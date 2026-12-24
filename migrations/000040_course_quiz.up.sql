-- Questions of a lesson: put in order, or pick one. They live in the lesson,
-- with their answer key, and the API never sends the key before the student
-- gets it right. Also the draft of the from-scratch course, with its first two
-- lessons, without videos.
BEGIN;

-- [{key, type: choice|order, prompt, pieces: [{key, text, why}], answer: [key...], why, hint}]
ALTER TABLE course_lessons ADD COLUMN quiz JSONB NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(quiz) = 'array');

CREATE TABLE course_quiz_answers (
  lesson_id  UUID        NOT NULL REFERENCES course_lessons(id) ON DELETE CASCADE,
  question   TEXT        NOT NULL,
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tries      INT         NOT NULL,
  solved     BOOLEAN     NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (lesson_id, question, user_id)
);

INSERT INTO courses (slug, title, tagline, description) VALUES (
  'programacao-do-zero',
  'Programação do zero',
  'Do que um computador faz até um sistema inteiro seu, no ar.',
  $ASC$Para quem nunca programou. Cada aula tem um vídeo curto, com desenho e animação, e exercícios corrigidos na hora.

O curso inteiro acompanha um mercadinho: começa no troco do caixa e termina com o sistema da loja funcionando.$ASC$)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO course_lessons (course_id, ordinal, title, minutes, preview, summary, notes, quiz)
SELECT c.id, v.ordinal, v.title, v.minutes, v.preview, v.summary, v.notes, v.quiz
  FROM courses c, (VALUES
  (0, 'O que um computador faz', 3, true,
   'Ele recebe, guarda, calcula e mostra. E só faz o que você mandar, na ordem que você mandar.',
   $ASC$## O que fica desta aula

- Um computador faz quatro coisas: **recebe**, **guarda**, **calcula** e **mostra**.
- Um **programa** é uma lista de ordens. Ele cumpre uma de cada vez, de cima para baixo.
- A sequência importa: não dá para usar um nome que ainda não foi guardado.
- Ele não desconfia de nada. Quem pensa é você.

```python
total = 37.50
pago = 50.00
troco = pago - total
print(troco)
```$ASC$,
   $ASC$[
  {
    "key": "sabao",
    "type": "order",
    "prompt": "O cliente leva três sabões de R$ 8,00 e paga com uma nota de R$ 50,00. Coloque as ordens na sequência certa.",
    "pieces": [
      {
        "key": "mostre",
        "text": "mostre troco"
      },
      {
        "key": "troco",
        "text": "calcule 50 − total → troco"
      },
      {
        "key": "preco",
        "text": "guarde 8 → preço"
      },
      {
        "key": "total",
        "text": "calcule preço × 3 → total"
      }
    ],
    "answer": [
      "preco",
      "total",
      "troco",
      "mostre"
    ],
    "hint": "Uma ordem só pode usar um nome que já foi guardado.",
    "why": "Cada ordem usa o que a anterior guardou: o total precisa do preço, o troco precisa do total, e só dá para mostrar o troco depois de calcular."
  },
  {
    "key": "resultado",
    "type": "choice",
    "prompt": "Na sequência certa, o que o computador mostra no final?",
    "pieces": [
      {
        "key": "24",
        "text": "24",
        "why": "24 é o total da compra: 8 × 3. O programa ainda tira esse valor dos 50."
      },
      {
        "key": "26",
        "text": "26"
      },
      {
        "key": "42",
        "text": "42",
        "why": "42 seria o troco de um sabão só. O cliente leva três."
      }
    ],
    "answer": [
      "26"
    ],
    "why": "O total é 8 × 3 = 24, e o troco é 50 − 24 = 26."
  },
  {
    "key": "antes",
    "type": "choice",
    "prompt": "E se “mostre troco” for a primeira ordem?",
    "pieces": [
      {
        "key": "zero",
        "text": "Ele mostra 0",
        "why": "Ele não inventa um valor. Zero também precisaria ter sido guardado."
      },
      {
        "key": "espera",
        "text": "Ele espera o troco ser calculado",
        "why": "Ele não olha para a frente. Cumpre uma ordem de cada vez, de cima para baixo."
      },
      {
        "key": "para",
        "text": "Ele para e avisa que não conhece “troco”"
      }
    ],
    "answer": [
      "para"
    ],
    "why": "Nessa hora nada foi guardado com o nome troco. O programa para ali e avisa, e as ordens de baixo nem chegam a rodar."
  },
  {
    "key": "catraca",
    "type": "choice",
    "prompt": "Você encosta o cartão na catraca do ônibus. Das quatro coisas que um computador faz, qual acontece primeiro?",
    "pieces": [
      {
        "key": "mostra",
        "text": "Mostra",
        "why": "Mostrar é o fim: a luz verde só acende depois que ele confere o cartão."
      },
      {
        "key": "calcula",
        "text": "Calcula",
        "why": "Para tirar a passagem do saldo, ele precisa antes saber qual é o cartão."
      },
      {
        "key": "recebe",
        "text": "Recebe"
      },
      {
        "key": "guarda",
        "text": "Guarda",
        "why": "Ele só guarda alguma coisa depois que ela chega."
      }
    ],
    "answer": [
      "recebe"
    ],
    "why": "O cartão é a entrada. Depois ele calcula o novo saldo, guarda e libera a passagem."
  }
]$ASC$::jsonb),
  (1, 'As peças lá de dentro', 3, false,
   'Disco, memória e CPU: o estoque, o balcão e a atendente de um mercadinho.',
   $ASC$## O que fica desta aula

- **Disco**: o estoque. Cabe muita coisa e continua lá quando desliga, mas fica longe.
- **Memória RAM**: o balcão. É pequena, fica à mão e segura o que está em uso agora.
- **CPU**: a atendente. Faz uma coisa simples de cada vez, muito rápido.
- Abrir um programa é levar do disco para a memória. Por isso demora na primeira vez.

## Lendo a ficha de um computador

- **16 GB de RAM**: o tamanho do balcão.
- **512 GB de SSD**: o tamanho do estoque.
- **8 núcleos**: oito atendentes trabalhando ao mesmo tempo.$ASC$,
   $ASC$[
  {
    "key": "foto",
    "type": "choice",
    "prompt": "“Não cabe mais nenhuma foto no computador.” Qual peça está no limite?",
    "pieces": [
      {
        "key": "cpu",
        "text": "CPU",
        "why": "A CPU trabalha, mas não guarda foto."
      },
      {
        "key": "disco",
        "text": "Disco"
      },
      {
        "key": "ram",
        "text": "Memória RAM",
        "why": "A memória só segura o que está aberto agora. As fotos continuam lá com o computador desligado."
      }
    ],
    "answer": [
      "disco"
    ],
    "why": "Foto salva fica no disco, que é o estoque. Encheu o estoque, não entra mais nada."
  },
  {
    "key": "abas",
    "type": "choice",
    "prompt": "“Trava quando abro muitas abas.” Qual peça está no limite?",
    "pieces": [
      {
        "key": "cpu",
        "text": "CPU",
        "why": "Aba parada quase não dá trabalho para a CPU, mas ocupa lugar."
      },
      {
        "key": "disco",
        "text": "Disco",
        "why": "Aba aberta está em uso agora. O disco só entra na história quando o balcão já encheu."
      },
      {
        "key": "ram",
        "text": "Memória RAM"
      }
    ],
    "answer": [
      "ram"
    ],
    "why": "Cada aba ocupa um pedaço do balcão. Quando ele enche, o computador fica indo e voltando do disco, e tudo fica lento."
  },
  {
    "key": "video",
    "type": "choice",
    "prompt": "“Demora demais para exportar um vídeo.” Qual peça mais trabalha aqui?",
    "pieces": [
      {
        "key": "cpu",
        "text": "CPU"
      },
      {
        "key": "disco",
        "text": "Disco",
        "why": "O disco guarda o arquivo pronto, mas a demora está em montar cada imagem do vídeo."
      },
      {
        "key": "ram",
        "text": "Memória RAM",
        "why": "O vídeo já coube no balcão. O que demora é o trabalho em cima dele."
      }
    ],
    "answer": [
      "cpu"
    ],
    "why": "Exportar é conta atrás de conta, milhões delas. Quem faz é a CPU, e mais núcleos ajudam. Em alguns computadores a placa de vídeo divide esse trabalho."
  },
  {
    "key": "clique",
    "type": "order",
    "prompt": "Você clica no ícone de um programa. Coloque os passos na ordem.",
    "pieces": [
      {
        "key": "tela",
        "text": "o resultado aparece na tela"
      },
      {
        "key": "memoria",
        "text": "copia o programa para a memória"
      },
      {
        "key": "cpu",
        "text": "a CPU executa as ordens"
      },
      {
        "key": "disco",
        "text": "acha o programa no disco"
      }
    ],
    "answer": [
      "disco",
      "memoria",
      "cpu",
      "tela"
    ],
    "hint": "A CPU pega as ordens no balcão, não no estoque.",
    "why": "Do estoque para o balcão, do balcão para a atendente, e o resultado para a tela. A viagem do disco para a memória é a parte que você mais espera."
  },
  {
    "key": "troca",
    "type": "choice",
    "prompt": "Um computador antigo tem disco rígido e demora para abrir qualquer programa. Qual troca ajuda mais?",
    "pieces": [
      {
        "key": "nucleos",
        "text": "Um processador com mais núcleos",
        "why": "Mais atendentes não encurtam o corredor. Elas ficariam esperando a mercadoria chegar."
      },
      {
        "key": "ssd",
        "text": "Trocar o disco rígido por um SSD"
      },
      {
        "key": "hd",
        "text": "Um disco rígido maior",
        "why": "Um estoque maior continua longe. Cabe mais, mas a viagem demora o mesmo."
      }
    ],
    "answer": [
      "ssd"
    ],
    "why": "Na comparação da aula, buscar no SSD levaria uns 17 minutos, e no disco rígido, mais de um dia. É essa espera que some."
  }
]$ASC$::jsonb)
  ) AS v(ordinal, title, minutes, preview, summary, notes, quiz)
 WHERE c.slug = 'programacao-do-zero'
   AND NOT EXISTS (SELECT 1 FROM course_lessons l WHERE l.course_id = c.id);

COMMIT;
