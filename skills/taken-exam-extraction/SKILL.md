---
name: taken-exam-extraction
description: Lê uma prova de concurso já realizada (PDF ou fotos), com as marcações da pessoa e o gabarito, e gera o pacote JSON taken-exam-package/v1 para importar na área "Minhas provas" do concurso-simulator. Use quando alguém pedir para transcrever, extrair, digitalizar ou converter uma prova feita em JSON para o simulador, montar o diagnóstico de uma prova ou preparar o caderno de erros.
---

# Extração de prova realizada → `taken-exam-package/v1`

Você transforma uma prova de concurso que a pessoa **já fez** num arquivo JSON que ela
importa em **Minhas provas**. O app calcula acertos, erros, brancos e duplas marcações,
monta o diagnóstico por disciplina e assunto, o caderno de erros e o plano de estudo.

Seu trabalho é **transcrever com fidelidade e classificar**; o resultado é calculado pelo
app a partir do gabarito e das marcações. Leia antes:

- `references/package-format.md`: o contrato do JSON, campo a campo, e os limites.
- `references/extraction-rules.md`: regras de transcrição, marcações, gabarito e imagens.
- `references/catalog.md`: IDs canônicos de disciplinas, assuntos e cargos.
- `examples/exam.json` e `examples/taken-exam-package.json`: um exemplo sintético completo.

## Fluxo

1. **Entradas.** Peça (ou confirme que recebeu): o PDF ou as fotos da prova; a folha de
   respostas ou as marcações feitas no caderno; e, se existir, o gabarito oficial
   (preliminar ou definitivo). Pergunte o concurso, a banca, o ano, o cargo e a data, se
   não estiverem no material.
2. **Leitura das páginas.** Se for PDF e você puder executar código, converta as páginas em
   imagens (`pdftoppm -r 150` ou PyMuPDF) para ler figuras e marcações. Se não puder, leia o
   PDF diretamente. Fotos tortas ou escuras: leia com cuidado e registre trechos ilegíveis
   como dúvida para a pessoa, nunca invente texto.
3. **Transcrição fiel.** Copie enunciado e alternativas como estão, sem corrigir a banca,
   sem resumir e sem HTML/Markdown. Preserve quebras de parágrafo com `\n`. Textos de apoio
   compartilhados por várias questões entram no enunciado de cada uma.
4. **Marcações.** Para cada questão, registre em `marked` as letras marcadas pela pessoa:
   lista vazia para branco; **duas ou mais letras para dupla marcação** (o app anula). Se a
   marcação for ambígua (rasura, seta, círculo fraco, borracha), **pergunte à pessoa** antes
   de decidir.
5. **Gabarito.** Use o oficial quando houver: `OFFICIAL_FINAL` (definitivo) ou
   `OFFICIAL_PRELIMINARY`. Questão anulada pela banca usa `"answer": {"voided": true}`. Sem
   gabarito oficial, resolva cada questão, use `UNOFFICIAL` e explique em `answerKeyNote`
   (ex.: "gabarito resolvido por IA, conferir com o da banca").
6. **Classificação.** Crie disciplinas e assuntos com chaves curtas (`a-z`, `0-9`, `-`).
   Quando o assunto corresponder a um do `references/catalog.md`, preencha
   `canonicalDisciplineId` na disciplina e `canonicalTopicId` no assunto: isso liga a aula,
   a prática e o simulado do app. O tópico canônico precisa ser da disciplina canônica da
   disciplina dona. Sem correspondência, crie o assunto sem campo canônico. Use o mesmo
   nome e a mesma chave para o mesmo assunto em provas diferentes da mesma pessoa.
7. **Imagens.** Figuras, tirinhas, gráficos e tabelas desenhadas viram imagens PNG ou JPEG.
   Recorte só a figura quando puder; se não puder, use a página inteira. Cada imagem precisa
   de `description` acessível (o que ela mostra e os dados necessários para resolver).
   Limites: 1 MiB por imagem, 8 MiB no total, 120 imagens, 8 por bloco. Reduza a resolução
   ou converta para JPEG se passar.
8. **Resolução (opcional).** Explique passo a passo em `resolution`, começando com
   "Resolução gerada por IA:". Ela fica oculta no app até a pessoa refazer a questão.
9. **Conferência de resultado.** Preencha `declaredOutcome` com o resultado que você espera
   (`CORRECT`, `WRONG`, `BLANK`, `ANNULLED_MULTIPLE_MARK`, `VOIDED_BY_BOARD`). O app e o
   script recusam o pacote se ele divergir do calculado: é a sua conferência da extração.
10. **Pacote.**
    - Escreva `exam.json` numa pasta privada (ex.: `provas-privadas/<prova>/`), com as
      imagens por caminho relativo: `{"path": "imagens/q12.png", "description": "…"}`.
    - Se puder executar código, rode:

      ```
      python -I scripts/taken_exam_package.py build <pasta> --out <pasta>/pacote.json
      python -I scripts/taken_exam_package.py validate <pasta>/pacote.json
      ```

      Corrija tudo o que o script apontar e rode de novo até "Pacote válido".
    - Se não puder executar código, entregue o `exam.json` e as imagens e diga à pessoa para
      rodar os dois comandos acima (Python 3.10+, sem instalar nada). Prova sem imagens pode
      ir direto como pacote, com `"format": "taken-exam-package/v1"` e `"images": []`.

## Checklist de conferência humana

Antes de importar, mostre à pessoa e peça que confira:

- número de questões igual ao da prova e numeração sem saltos;
- marcações de cada questão, principalmente brancos e duplas marcações;
- gabarito e sua origem (oficial ou não oficial);
- disciplinas e assuntos, e os vínculos canônicos;
- o resumo do script (acertos, erros, brancos, duplas, anuladas).

Depois: **Minhas provas → Importar prova → escolher `pacote.json`**. Corrigir algo depois
de importar exige excluir a prova e importar de novo.

## Privacidade

- A prova e o pacote são **privados**: guarde-os numa pasta que não vá para repositório,
  nuvem pública ou site. Não publique o pacote.
- Esta skill **não chama a API**, não pede login, senha, cookie ou token e não envia nada
  pela rede. A importação é feita pela própria pessoa, logada no app.
- Não inclua dados pessoais da folha de respostas (nome, CPF, inscrição) no pacote.
