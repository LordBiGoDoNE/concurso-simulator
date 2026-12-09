package br.com.concursosimulator.examdiagnosis.domain;

import br.com.concursosimulator.questionbank.domain.Discipline;

/** Disciplina do catálogo próprio das provas, com vínculo canônico opcional (D4). */
public record ExamDiscipline(String key, String name, Discipline canonical) {
    public ExamDiscipline {
        key = TextRules.key(key, "Chave da disciplina");
        name = TextRules.required(name, TextRules.NAME_MAX, "Nome da disciplina");
    }
}
