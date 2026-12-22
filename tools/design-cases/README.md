# Casos da jornada de design

Fonte dos casos semeados pela migration `000033_design_journey`. Para cada caso:

- `cases.py`: história, conceitos (com os tipos aceitos e o porquê) e regras.
- `exercises.py`: o gabarito das etapas 2 (peças e classes) e 3 (regras), com o porquê de cada resposta. `gen_exercises.py` confere e gera a migration `000035_design_answer_key`.
- `*_stub.py`: o esqueleto que o aluno vê no desafio de código.
- `*_harness.py`: o código de teste escondido abaixo do marcador `[[ASCEND::RUNNER]]`.
- `*_ref.py`: solução de referência, usada para gerar as saídas esperadas e mostrada ao aluno depois que ele passa nos testes.
- `*_cases.json`: entradas dos testes, com a saída esperada gerada pela referência.

Para mudar um caso, edite estes arquivos, rode a referência contra os testes e gere uma **nova** migration
(as migrations são append-only); `gen_migration.py` mostra o formato do SQL.
