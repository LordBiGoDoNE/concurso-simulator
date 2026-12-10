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
- `references/extraction-rules.md`: regras de transcrição, marcações, gabarito e fotos das
  páginas.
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
   compartilhados por várias questões entram no enunciado de cada uma. Enunciado e
   alternativas são sempre texto puro e não vazio: figura, gráfico ou tabela desenhada fica
   na foto da página, e o texto traz uma descrição curta entre colchetes
   (`[Figura: gráfico de barras…]`) com os dados necessários para resolver.
   Registre em `page` a página onde a questão começa e, se ela continuar em outras páginas,
   `sourcePages` com todas elas em ordem crescente (ex.: `"page": 3, "sourcePages": [3, 4]`).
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
7. **Fotos das páginas (fonte da verdade).** As imagens do pacote são as **fotos originais
   das páginas** da prova que a pessoa enviou, uma por página, inteiras e sem recorte. O app
   mostra a foto ao lado da transcrição para provar que o texto não foi inventado; no modo
   Refazer erradas ela só aparece depois da resposta, porque traz as marcações da pessoa.
   - Inclua só páginas que tenham alguma questão (capa e instruções ficam de fora: foto sem
     questão é recusada). A questão se liga às fotos das páginas de `page`/`sourcePages`.
   - A foto é opcional: página sem foto deixa a questão com o aviso "sem foto da página de
     origem". Prefira sempre enviar a foto.
   - Não edite o conteúdo: não apague, não retoque e não acrescente marcas; não escreva o
     gabarito na foto. Girar para a posição de leitura é permitido.
   - Limites: PNG ou JPEG, até 1 MiB por foto, 8 MiB no total, 120 fotos. Se passar, reduza
     sem perder a leitura: diminua a resolução (por volta de 1600 px no lado maior) e salve
     como JPEG com qualidade 75–85 (ex.: `magick pagina.jpg -resize 1600x1600 -quality 80
     pagina-03.jpg`, ou Pillow: `img.thumbnail((1600, 1600)); img.save(..., quality=80)`).
     Confira que o texto e as marcações continuam legíveis.
8. **Resolução (opcional).** Explique passo a passo em `resolution`, começando com
   "Resolução gerada por IA:". Ela fica oculta no app até a pessoa refazer a questão.
9. **Conferência de resultado.** Preencha `declaredOutcome` com o resultado que você espera
   (`CORRECT`, `WRONG`, `BLANK`, `ANNULLED_MULTIPLE_MARK`, `VOIDED_BY_BOARD`). O app e o
   script recusam o pacote se ele divergir do calculado: é a sua conferência da extração.
10. **Pacote.**
    - Escreva `exam.json` numa pasta privada (ex.: `provas-privadas/<prova>/`), com as
      fotos das páginas em `images` por caminho relativo:
      `"images": [{"page": 3, "path": "paginas/pagina-03.jpg"}]`.
    - Se puder executar código, rode:

      ```
      python -I scripts/taken_exam_package.py build <pasta> --out <pasta>/pacote.json
      python -I scripts/taken_exam_package.py validate <pasta>/pacote.json
      ```

      Corrija tudo o que o script apontar e rode de novo até "Pacote válido".
    - Se não puder executar código, entregue o `exam.json` e as fotos e diga à pessoa para
      rodar os dois comandos acima (Python 3.10+, sem instalar nada). Pacote sem fotos pode
      ir direto, com `"format": "taken-exam-package/v1"` e `"images": []`, mas todas as
      questões ficam com o aviso "sem foto da página de origem".

## Checklist de conferência humana

Antes de importar, mostre à pessoa e peça que confira:

- número de questões igual ao da prova e numeração sem saltos;
- marcações de cada questão, principalmente brancos e duplas marcações;
- gabarito e sua origem (oficial ou não oficial);
- disciplinas e assuntos, e os vínculos canônicos;
- as fotos das páginas e a lista de questões sem foto que o script mostra;
- o resumo do script (acertos, erros, brancos, duplas, anuladas).

Depois: **Minhas provas → Importar prova → escolher `pacote.json`**. Corrigir algo depois
de importar exige excluir a prova e importar de novo.

## Privacidade

- A prova e o pacote são **privados**: guarde-os numa pasta que não vá para repositório,
  nuvem pública ou site. Não publique o pacote.
- Esta skill **não chama a API**, não pede login, senha, cookie ou token e não envia nada
  pela rede. A importação é feita pela própria pessoa, logada no app.
- Não inclua dados pessoais da folha de respostas (nome, CPF, inscrição) no pacote.
