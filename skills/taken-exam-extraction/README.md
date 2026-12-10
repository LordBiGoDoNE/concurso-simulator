# Skill `taken-exam-extraction`

Transforma uma prova de concurso já realizada (PDF ou fotos), com as marcações e o
gabarito, num pacote JSON para a área **Minhas provas** do concurso-simulator. O app calcula
o resultado, o diagnóstico por assunto, o caderno de erros e o plano de estudo.

A skill segue o formato aberto de Agent Skills: uma pasta com `SKILL.md` (instruções) e
arquivos de apoio. Não chama a API e não precisa de credenciais.

## Conteúdo

```
taken-exam-extraction/
  SKILL.md                               instruções e fluxo
  references/package-format.md           contrato do JSON
  references/taken-exam-package.v1.schema.json
  references/catalog.md | catalog.json   IDs canônicos de disciplinas, assuntos e cargos
  references/extraction-rules.md         transcrição, marcações, gabarito, fotos das páginas
  references/taken-exam-digest-vectors.json
  references/taken-exam-parity-cases.json  casos de borda aceitos/recusados (script e app)
  scripts/taken_exam_package.py          build e validate (Python 3.10+, só biblioteca padrão)
  examples/                              exemplo sintético (antes e depois do build)
```

## Instalação

### Claude Code

Copie a pasta para `~/.claude/skills/taken-exam-extraction/` (todas as sessões) ou para
`.claude/skills/taken-exam-extraction/` dentro de um projeto. Depois peça, por exemplo:
"Use a skill taken-exam-extraction para transformar estas fotos da prova em pacote".

### Claude.ai (app ou web)

Baixe `taken-exam-extraction.zip` em Minhas provas (a pasta dentro do zip tem o mesmo nome
da skill). Em **Personalizar → Skills** (claude.ai/customize/skills), clique em **+** e em
**Enviar uma skill** (*Upload a skill*) e escolha o zip. Habilite a execução de código para
que o Claude rode o `build`.

### OpenCode

Copie a pasta para `.opencode/skills/taken-exam-extraction/` no projeto ou para
`~/.config/opencode/skills/taken-exam-extraction/`. O OpenCode também lê `.claude/skills/`
e `.agents/skills/`.

### Codex (OpenAI)

Copie a pasta para `.agents/skills/taken-exam-extraction/` no repositório ou para
`~/.agents/skills/taken-exam-extraction/` e peça a extração citando a skill.

### ChatGPT (GPT personalizado ou projeto)

Sem suporte nativo a skills: crie um GPT personalizado (ou um Projeto), cole o conteúdo de
`SKILL.md` nas instruções e anexe os arquivos de `references/` e
`scripts/taken_exam_package.py` como conhecimento. Com o "Interpretador de código"
ligado, o GPT roda o `build`; sem ele, entrega o `exam.json` e você roda os comandos abaixo.

### Qualquer outro assistente

Envie `SKILL.md` como instrução e os arquivos de `references/` como contexto.

## Uso do script

```
python -I scripts/taken_exam_package.py build provas-privadas/minha-prova --out provas-privadas/minha-prova/pacote.json
python -I scripts/taken_exam_package.py validate provas-privadas/minha-prova/pacote.json
```

`build` lê `exam.json` da pasta, embute as fotos das páginas (`images`: `{"page", "path"}`)
e confere tudo. `validate` confere um pacote pronto. Os dois mostram o resumo (questões,
fotos, questões sem foto, resultado e digest). Foto acima de 1 MiB é recusada com a
orientação para reduzir sem editar o conteúdo.

Depois: **Minhas provas → Importar prova**, logado com sua conta.

## Privacidade

A prova é material da banca e o pacote tem suas respostas: guarde-os numa pasta privada e
não publique. Os exemplos desta pasta são sintéticos.
